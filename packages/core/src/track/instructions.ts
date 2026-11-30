export * as TrackInstructions from "./instructions.js"

import { makeLocationNode } from "@opencode/util/effect/app-node"
import { Context, Effect, Layer, Schema } from "effect"
import { Permission } from "../permission.js"
import { Track } from "../track.js"
import { Instructions } from "../instructions/index.js"

const Summary = Schema.Struct({
  id: Track.ID,
  name: Track.Name,
  description: Schema.String,
})
type Summary = typeof Summary.Type

const entries = (tracks: ReadonlyArray<Summary>) =>
  tracks.flatMap((track) => [
    "  <track>",
    `    <id>${track.id}</id>`,
    `    <name>${track.name}</name>`,
    `    <description>${track.description}</description>`,
    "  </track>",
  ])

const render = (tracks: ReadonlyArray<Summary>) =>
  [
    "Tracks provide specialized instructions and workflows for specific tasks.",
    "Use the track tool to load a track when a task matches its description.",
    "The user may also invoke a track directly. When that happens, its instructions appear in the conversation as a <track_content> block, the same shape the track tool returns. A track that is already present this way does not need to be invoked again.",
    ...(tracks.length === 0
      ? ["No tracks are currently available."]
      : ["<available_tracks>", ...entries(tracks), "</available_tracks>"]),
  ].join("\n")

const update = Instructions.listUpdate<Summary>({
  key: (track) => track.id,
  changed: (before, after) => before.name !== after.name || before.description !== after.description,
  entries,
  render,
  text: {
    replaced: "The available tracks have changed. This list supersedes the previous available tracks list.",
    added: "New tracks are available in addition to those previously listed:",
    changed: "The following tracks have changed. Each entry replaces the previously listed track with the same ID:",
    removed: (ids) => `The following track IDs are no longer available and must not be used: ${ids}.`,
  },
})

export interface Interface {
  /** Lists tracks the given ruleset does not deny; callers pass the merged agent and Session permissions. */
  readonly load: (permissions: Permission.Ruleset) => Effect.Effect<Instructions.List>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/TrackInstructions") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const tracks = yield* Track.Service

    return Service.of({
      load: Effect.fn("TrackInstructions.load")(function* (permissions) {
        const available = Track.available(yield* tracks.list(), permissions)
          .flatMap((track) =>
            track.description === undefined || track.autoinvoke === false
              ? []
              : [{ id: track.id, name: track.name, description: track.description }],
          )
          .toSorted((a, b) => a.id.localeCompare(b.id))
        return Instructions.make<ReadonlyArray<Summary>>({
          key: Instructions.Key.make("core/track-guidance"),
          codec: Schema.toCodecJson(Schema.Array(Summary)),
          read: Effect.succeed(available.length === 0 ? Instructions.removed : available),
          render: {
            initial: render,
            changed: update,
            removed: () => "Track guidance is no longer available. Do not use any previously listed track.",
          },
        })
      }),
    })
  }),
)

export const node = makeLocationNode({ service: Service, layer, deps: [Track.node] })
