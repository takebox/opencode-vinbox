export * as TrackTool from "./track.js"

import type { Context } from "@opencode/plugin/effect/plugin"
import { ToolFailure } from "@opencode/ai/effect"
import { Effect, Schema } from "effect"
import { FSUtil } from "@opencode/util/fs-util"
import { Track } from "../../track.js"
import { Permission } from "../../permission.js"

export const name = "track"

export const Input = Schema.Struct({
  id: Track.ID.annotate({ description: "The ID of an available track or a track explicitly referenced by the user" }),
})

export const Output = Schema.Struct({
  directory: Schema.String,
  content: Schema.String,
})
export const description = [
  "Load a Vinbox track's instructions and resources into the current conversation when the task at hand matches its description.",
  "",
  "The track ID must match an available track or a track explicitly referenced by the user.",
].join("\n")

export const toModelOutput = Track.toModelOutput

const unableToLoad = (name: string, error?: unknown) =>
  new ToolFailure({ message: `Unable to load track ${name}`, error })

export const Plugin = {
  id: "opencode.tool.track",
  effect: Effect.fn("TrackTool.Plugin")(function* (ctx: Context) {
    const fs = yield* FSUtil.Service
    const tracks = yield* Track.Service
    const permission = yield* Permission.Service
    yield* ctx.tool
      .transform((editor) =>
        editor.add({
          name,
          options: { codemode: false },
          description,
          input: Input,
          output: Output,
          execute: (input, context) =>
            Effect.gen(function* () {
              const track = yield* tracks.get(input.id)
              if (!track) return yield* unableToLoad(input.id)
              return yield* Effect.gen(function* () {
                yield* permission.assert({
                  action: name,
                  resources: [track.id],
                  save: [track.id],
                  ...Permission.invocation(context),
                })
                const files = yield* tracks.files(track.id)
                const { directory, output: content } = yield* Track.prepare(fs, track, files)
                return {
                  output: { directory, content },
                  content,
                  metadata: { name: track.name, directory },
                }
              }).pipe(Effect.mapError((error) => unableToLoad(input.id, error)))
            }),
        }),
      )
      .pipe(Effect.orDie)
  }),
}
