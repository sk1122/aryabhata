#!/usr/bin/env bun
/**
 * Scaffolds a new venue adapter package with the contract tests already wired.
 *   bun trading/venue-sdk/script/new-venue.ts kalshi
 * Creates trading/venue-<name>/ with a stub adapter. Implement the methods, record
 * fixtures with `RECORD=1 bun test`, then run `bun test` offline.
 */
import path from "path"

const name = process.argv[2]
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) throw new Error("usage: new-venue.ts <name> (lower-case, e.g. kalshi)")

const dir = path.join(import.meta.dir, "..", "..", `venue-${name}`)
if (await Bun.file(path.join(dir, "package.json")).exists()) throw new Error(`${dir} already exists`)
const className = name.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase()) + "Venue"

const files: Record<string, string> = {
  "package.json": JSON.stringify(
    {
      name: `@aryabhata/venue-${name}`,
      version: "0.0.0",
      private: true,
      type: "module",
      license: "MIT",
      exports: { ".": "./src/index.ts" },
      scripts: { test: "bun test", typecheck: "tsc --noEmit" },
      dependencies: { "@aryabhata/venue-sdk": "workspace:*" },
      devDependencies: { "@tsconfig/bun": "1.0.9", "@types/bun": "1.4.3", typescript: "6.0.2" },
    },
    null,
    2,
  ),
  "tsconfig.json": JSON.stringify(
    {
      extends: "@tsconfig/bun/tsconfig.json",
      compilerOptions: { types: ["bun"], noUnusedLocals: true, noEmit: true },
      include: ["src", "test"],
    },
    null,
    2,
  ),
  "src/index.ts": `import { type Capabilities, type Fetch, UnsupportedError, type Venue } from "@aryabhata/venue-sdk"

export class ${className} implements Venue {
  readonly id = "${name}"
  readonly name = "${name}"
  readonly capabilities: Capabilities = {
    search: true,
    events: false,
    book: false,
    history: false,
    positions: false,
    fills: false,
    resolution: false,
    stream: false,
    trade: false,
  }

  constructor(protected readonly fetch: Fetch = globalThis.fetch) {}

  async search(): Promise<never> {
    throw new UnsupportedError(this.id, "search")
  }
  async instrument(): Promise<never> {
    throw new UnsupportedError(this.id, "search")
  }
  async event(): Promise<never> {
    throw new UnsupportedError(this.id, "events")
  }
  async quotes(): Promise<never> {
    throw new UnsupportedError(this.id, "search")
  }
  async book(): Promise<never> {
    throw new UnsupportedError(this.id, "book")
  }
  async history(): Promise<never> {
    throw new UnsupportedError(this.id, "history")
  }
  async positions(): Promise<never> {
    throw new UnsupportedError(this.id, "positions")
  }
  async fills(): Promise<never> {
    throw new UnsupportedError(this.id, "fills")
  }
  async resolution(): Promise<never> {
    throw new UnsupportedError(this.id, "resolution")
  }
}
`,
  "test/contract.test.ts": `import path from "path"
import { recordedFetch } from "@aryabhata/venue-sdk"
import { runVenueContract } from "@aryabhata/venue-sdk/contract"
import { ${className} } from "../src"

runVenueContract(() => new ${className}(recordedFetch(path.join(import.meta.dir, "fixtures/contract.json"))), {
  query: "TODO: a search query that returns results",
})
`,
}

for (const [file, content] of Object.entries(files)) await Bun.write(path.join(dir, file), content + (content.endsWith("\n") ? "" : "\n"))
console.log(`created ${dir}. Run \`bun install\` at the repo root, implement the adapter, then \`RECORD=1 bun test\` in it.`)
