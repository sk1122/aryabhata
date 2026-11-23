import os
import subprocess
from pathlib import Path

import pytest

import aryabhata_data as data

HERE = Path(__file__).parent


@pytest.fixture(scope="module", autouse=True)
def world(tmp_path_factory):
    path = tmp_path_factory.mktemp("world") / "world.db"
    script = HERE.parent.parent / "world" / "script" / "sample-world.ts"
    subprocess.run(["bun", str(script), str(path)], check=True)
    os.environ["ARYABHATA_WORLD"] = str(path)
    yield path


def test_resolve_tickers_and_aliases():
    assert data.resolve("RAIN-TMRW-JAN26") == "dummy:RAIN.Y"
    assert data.resolve("rain-tmrw-jan26.n") == "dummy:RAIN.N"
    assert data.resolve("WET") == "dummy:RAIN.Y"
    with pytest.raises(KeyError):
        data.resolve("NOPE")


def test_forecasts_carry_the_market_price():
    frame = data.forecasts()
    assert list(frame["probability"]) == [0.62]
    assert list(frame["market_price"]) == [0.42]
    assert frame["created_at"].dt.tz is not None


def test_local_tables_load_as_frames():
    assert set(data.instruments()["ticker"]) == {"RAIN-TMRW-JAN26"}
    assert list(data.quotes("RAIN-TMRW-JAN26")["mid"]) == [0.42]
    assert list(data.positions()["value_usd"]) == [42]
    assert list(data.theses()["title"]) == ["Wet January"]


def test_the_database_is_opened_read_only():
    with pytest.raises(Exception):
        with data._connect() as db:
            db.execute("insert into alias (alias, target) values ('x', 'y')")


def test_the_map_and_routes_load():
    graph = data.graph()
    assert set(graph) == {"nodes", "links"}
    assert {"weight", "from_node", "to_node"} <= set(graph["links"].columns)
    assert "chance" in data.routes().columns
    assert {"q", "market", "desk"} <= set(data.beliefs().columns)


def test_find_matches_every_word():
    found = data.find("rain")
    assert list(found["ticker"]) == ["RAIN-TMRW-JAN26"]
    assert data.find("rain snow").empty
