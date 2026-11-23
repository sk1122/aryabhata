import path from "node:path"
import { Effect } from "effect"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"

// aryabhata: the signer is its own process, outside the CLI's preloads, and holds the key until Ctrl+C.
export default Runtime.handler(
  Commands.commands.signer,
  Effect.fn("cli.signer")(function* (input) {
    const main = Bun.resolveSync("@aryabhata/signer/main", import.meta.dir)
    const child = Bun.spawn([process.execPath, main, ...(input.test ? ["--test"] : [])], {
      cwd: path.dirname(main),
      stdio: ["inherit", "inherit", "inherit"],
    })
    // Ctrl+C reaches the child through the terminal; this process waits for it to finish.
    process.on("SIGINT", () => {})
    const code = yield* Effect.promise(() => child.exited)
    process.exitCode = code
  }),
)
