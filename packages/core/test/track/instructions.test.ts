import path from "path"
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { Agent } from "@opencode/core/agent"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { AbsolutePath } from "@opencode/core/schema"
import { Track } from "@opencode/core/track"
import { TrackInstructions } from "@opencode/core/track/instructions"
import { it } from "../lib/effect"
import { readInitial, readUpdate } from "../lib/instructions"

const build = Agent.ID.make("build")
const effect = Track.Info.make({
  id: Track.ID.make("effect"),
  name: Track.Name.make("Effect"),
  description: "Build applications with Effect",
  path: AbsolutePath.make(path.resolve("/tracks/effect/TRACK.md")),
  content: "Effect guidance",
})
const hidden = Track.Info.make({
  id: Track.ID.make("hidden"),
  name: Track.Name.make("Hidden"),
  path: AbsolutePath.make(path.resolve("/tracks/hidden/TRACK.md")),
  content: "Undescribed guidance",
})
const denied = Track.Info.make({
  id: Track.ID.make("denied"),
  name: Track.Name.make("Denied"),
  description: "Must not be advertised",
  path: AbsolutePath.make(path.resolve("/tracks/denied/TRACK.md")),
  content: "Denied guidance",
})
const manual = Track.Info.make({
  id: Track.ID.make("manual"),
  name: Track.Name.make("Manual"),
  description: "Load only when explicitly selected",
  autoinvoke: false,
  path: AbsolutePath.make(path.resolve("/tracks/manual/TRACK.md")),
  content: "Manual guidance",
})

const layer = (list: () => Track.Info[]) =>
  AppNodeBuilder.build(TrackInstructions.node, [
    Track.node.replace(Layer.mock(Track.Service, { list: () => Effect.succeed(list()) })),
  ])

describe("TrackInstructions", () => {
  it.effect("renders described agent tracks and updates the complete available list", () => {
    const agent = Agent.Info.make({
      ...Agent.Info.default(build),
      permissions: [{ action: "track", resource: "denied", effect: "deny" }],
    })
    let tracks = [hidden, denied, manual, effect]
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      const initialized = yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))

      expect(initialized.text).toBe(
        [
          "Tracks provide specialized instructions and workflows for specific tasks.",
          "Use the track tool to load a track when a task matches its description.",
          "The user may also invoke a track directly. When that happens, its instructions appear in the conversation as a <track_content> block, the same shape the track tool returns. A track that is already present this way does not need to be invoked again.",
          "<available_tracks>",
          "  <track>",
          "    <id>effect</id>",
          "    <name>Effect</name>",
          "    <description>Build applications with Effect</description>",
          "  </track>",
          "</available_tracks>",
        ].join("\n"),
      )
      expect(initialized.text).not.toContain("manual")

      tracks = []
      expect(
        yield* instructions
          .load(agent.permissions)
          .pipe(Effect.flatMap((context) => readUpdate(context, initialized))),
      ).toMatchObject({ text: "Track guidance is no longer available. Do not use any previously listed track." })
    }).pipe(Effect.provide(layer(() => tracks)))
  })

  it.effect("announces added and removed tracks as deltas without restating the list", () => {
    const agent = Agent.Info.make(Agent.Info.default(build))
    const debugging = Track.Info.make({
      id: Track.ID.make("debugging"),
      name: Track.Name.make("Debugging"),
      description: "Diagnose hard bugs",
      path: AbsolutePath.make(path.resolve("/tracks/debugging/TRACK.md")),
      content: "Debugging guidance",
    })
    let tracks = [effect]
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      const initialized = yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))

      tracks = [effect, debugging]
      const added = yield* instructions
        .load(agent.permissions)
        .pipe(Effect.flatMap((context) => readUpdate(context, initialized)))
      expect(added.text).toBe(
        [
          "New tracks are available in addition to those previously listed:",
          "  <track>",
          "    <id>debugging</id>",
          "    <name>Debugging</name>",
          "    <description>Diagnose hard bugs</description>",
          "  </track>",
        ].join("\n"),
      )

      tracks = [debugging]
      const removed = yield* instructions
        .load(agent.permissions)
        .pipe(Effect.flatMap((context) => readUpdate(context, added)))
      expect(removed.text).toBe("The following track IDs are no longer available and must not be used: effect.")
    }).pipe(Effect.provide(layer(() => tracks)))
  })

  it.effect("renders only the changed track when a description changes", () => {
    const agent = Agent.Info.make(Agent.Info.default(build))
    let tracks = [effect]
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      const initialized = yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))

      tracks = [Track.Info.make({ ...effect, description: "Build applications with Effect v4" })]
      const changed = yield* instructions
        .load(agent.permissions)
        .pipe(Effect.flatMap((context) => readUpdate(context, initialized)))
      expect(changed.text).toBe(
        [
          "The following tracks have changed. Each entry replaces the previously listed track with the same ID:",
          "  <track>",
          "    <id>effect</id>",
          "    <name>Effect</name>",
          "    <description>Build applications with Effect v4</description>",
          "  </track>",
        ].join("\n"),
      )
    }).pipe(Effect.provide(layer(() => tracks)))
  })

  it.effect("omits instructions when the selected agent denies all tracks", () => {
    const agent = Agent.Info.make({
      ...Agent.Info.default(build),
      permissions: [{ action: "track", resource: "*", effect: "deny" }],
    })
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      expect((yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))).text).toBe("")
    }).pipe(Effect.provide(layer(() => [effect])))
  })

  it.effect("omits instructions when a resource-specific denial follows the global denial", () => {
    const agent = Agent.Info.make({
      ...Agent.Info.default(build),
      permissions: [
        { action: "track", resource: "*", effect: "deny" },
        { action: "track", resource: "hidden", effect: "deny" },
      ],
    })
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      expect((yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))).text).toBe("")
    }).pipe(Effect.provide(layer(() => [effect])))
  })

  it.effect("retains specifically allowed tracks after a global denial", () => {
    const agent = Agent.Info.make({
      ...Agent.Info.default(build),
      permissions: [
        { action: "track", resource: "*", effect: "deny" },
        { action: "track", resource: "effect", effect: "allow" },
      ],
    })
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      expect(
        (yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))).text,
      ).toContain("<name>Effect</name>")
    }).pipe(Effect.provide(layer(() => [effect])))
  })

  it.effect("omits instructions when a specifically allowed track is denied again", () => {
    const agent = Agent.Info.make({
      ...Agent.Info.default(build),
      permissions: [
        { action: "track", resource: "*", effect: "deny" },
        { action: "track", resource: "effect", effect: "allow" },
        { action: "track", resource: "effect", effect: "deny" },
      ],
    })
    return Effect.gen(function* () {
      const instructions = yield* TrackInstructions.Service
      expect((yield* instructions.load(agent.permissions).pipe(Effect.flatMap(readInitial))).text).toBe("")
    }).pipe(Effect.provide(layer(() => [effect])))
  })
})
