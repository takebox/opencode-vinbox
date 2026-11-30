export * as ConfigVinboxPlugin from "./vinbox.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Tool } from "@opencode/schema/tool"
import { Effect } from "effect"
import { vinboxTools } from "../../vinbox/tools-vinbox.js"

// Vinbox insertion: HaijunBot and HandPrint are handed work from code, exactly like the rest of
// Vinbox's tools. Nothing here replaces or alters an upstream tool.
export const Plugin = define({
  id: "vinbox.tools",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.tool.transform((editor) => {
      for (const tool of vinboxTools) {
        editor.add({
          name: tool.name,
          description: tool.description,
          input: tool.input,
          execute: (input: unknown) =>
            Effect.tryPromise({
              try: () => tool.run(typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {}),
              catch: (error) => new Tool.Error({ message: error instanceof Error ? error.message : String(error) }),
            }).pipe(Effect.map((content) => ({ content }))),
        })
      }
    })
  }),
})
