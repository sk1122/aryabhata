import aryabhata_data


def test_package_has_no_trading_surface():
    names = {n.lower() for n in dir(aryabhata_data)}
    for banned in ("order", "sign", "wallet", "trade", "withdraw"):
        assert not any(banned in n for n in names)
