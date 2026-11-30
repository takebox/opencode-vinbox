import { describe, expect } from "bun:test"
import { Deferred, Effect, Fiber, Layer, Stream } from "effect"
import { Agent } from "@opencode/core/agent"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { FSUtil } from "@opencode/util/fs-util"
import { Bus } from "@opencode/core/bus"
import { Config } from "@opencode/core/config"
import { Document, Event } from "@opencode/schema/config"
import { AbsolutePath } from "@opencode/core/schema"
import { Track } from "@opencode/core/track"
import { TrackInstructions } from "@opencode/core/track/instructions"
import { waitUntil } from "./lib/eventually"
import { testEffect } from "./lib/effect"
import { readInitial } from "./lib/instructions"
import { registerIntegrationPolicy, setOrganizationPolicy } from "./fixture/policy"

const configLayer = Config.testLayer()
const it = testEffect(
  AppNodeBuilder.build(LayerNode.group([Track.node, TrackInstructions.node, Agent.node, Bus.node, FSUtil.node]), [
    Config.node.replace(configLayer),
  ]).pipe(Layer.provideMerge(configLayer)),
)

const info = (id: string, description: string) =>
  Track.Info.make({
    id: Track.ID.make(id),
    name: Track.Name.make(id),
    description,
    path: AbsolutePath.make(`/tracks/${id}/TRACK.md`),
    content: `# ${id}`,
  })

describe("Track", () => {
  it.live("hides and refuses denied tracks while organization policy overrides local allows", () =>
    Effect.gen(function* () {
      const tracks = yield* Track.Service
      const config = yield* Config.Test
      const bus = yield* Bus.Service
      yield* tracks.transform((editor) => {
        editor.add(info("team:review", "Review"))
        editor.add(info("deploy", "Deploy"))
      })
      yield* config.setEntries([
        new Document({
          type: "document",
          info: {
            policies: [{ action: "track.use", resource: "*", effect: "allow" }],
          },
        }),
      ])
      yield* setOrganizationPolicy([
        { action: "track.use", resource: "*", effect: "deny" },
        { action: "track.use", resource: "team:review", effect: "allow" },
      ])
      yield* registerIntegrationPolicy({ track: tracks, events: bus.subscribe() })
      expect(yield* tracks.list()).toEqual([info("team:review", "Review")])
      expect(yield* tracks.get(Track.ID.make("deploy"))).toBeUndefined()
      expect(yield* tracks.get(Track.ID.make("team:review"))).toEqual(info("team:review", "Review"))
      const instructions = yield* TrackInstructions.Service
      const guidance = yield* instructions.load([]).pipe(Effect.flatMap(readInitial))
      expect(guidance.text).toContain("<id>team:review</id>")
      expect(guidance.text).not.toContain("deploy")

      yield* setOrganizationPolicy([{ action: "track.use", resource: "team:review", effect: "deny" }])
      yield* bus.publish(Event.Updated, {})
      yield* waitUntil(tracks.get(Track.ID.make("team:review")).pipe(Effect.map((track) => track === undefined)))
      expect(yield* tracks.get(Track.ID.make("team:review"))).toBeUndefined()
      expect(yield* tracks.list()).toEqual([info("deploy", "Deploy")])
      yield* setOrganizationPolicy(undefined)
      yield* bus.publish(Event.Updated, {})
      yield* waitUntil(tracks.list().pipe(Effect.map((tracks) => tracks.length === 2)))
      expect(yield* tracks.list()).toHaveLength(2)
    }),
  )

  it.live("applies configuration precedence to tracks without changing their registered values", () =>
    Effect.gen(function* () {
      const tracks = yield* Track.Service
      const config = yield* Config.Test
      yield* tracks.transform((editor) => editor.add(info("review", "Review")))
      yield* config.setEntries([
        new Document({
          type: "document",
          info: { policies: [{ action: "track.use", resource: "*", effect: "deny" }] },
        }),
        new Document({
          type: "document",
          info: {
            policies: [{ action: "track.use", resource: "review", effect: "allow" }],
          },
        }),
      ])
      const bus = yield* Bus.Service
      yield* registerIntegrationPolicy({ track: tracks, events: bus.subscribe() })
      expect(yield* tracks.list()).toEqual([])
      expect(yield* tracks.get(Track.ID.make("review"))).toBeUndefined()
      yield* config.setEntries([])
      yield* bus.publish(Event.Updated, {})
      yield* waitUntil(tracks.get(Track.ID.make("review")).pipe(Effect.map((track) => track !== undefined)))
      expect(yield* tracks.get(Track.ID.make("review"))).toEqual(info("review", "Review"))
    }),
  )

  it.live("publishes catalog updates when organization policy changes", () =>
    Effect.gen(function* () {
      const tracks = yield* Track.Service
      const bus = yield* Bus.Service
      yield* tracks.transform((editor) => editor.add(info("review", "Review")))
      yield* registerIntegrationPolicy({ track: tracks, events: bus.subscribe() })
      const updated = yield* Deferred.make<Track.Info[]>()
      yield* bus.subscribe(Track.Event.Updated).pipe(
        Stream.runForEach(() => tracks.list().pipe(Effect.flatMap((values) => Deferred.succeed(updated, values)))),
        Effect.forkScoped({ startImmediately: true }),
      )
      yield* setOrganizationPolicy([{ action: "track.use", resource: "review", effect: "deny" }])
      yield* bus.publish(Event.Updated, {})
      expect(yield* Deferred.await(updated).pipe(Effect.timeout("1 second"))).toEqual([])
    }),
  )

  it.effect("reads the current editor entry by ID", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      yield* track.transform((editor) => editor.add(info("review", "Initial")))
      yield* track.transform((editor) => {
        expect(editor.get("review")).toBe(editor.list()[0])
        expect(editor.get("missing")).toBeUndefined()
        editor.update("review", (value) => {
          value.description = "Updated"
        })
        expect(editor.get("review")?.description).toBe("Updated")
        editor.remove("review")
        expect(editor.get("review")).toBeUndefined()
      })

      expect(yield* track.list()).toEqual([])
    }),
  )

  it.effect("registers values with last-write-wins precedence", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      yield* track.transform((editor) => {
        editor.add(info("review", "First"))
        editor.add(info("deploy", "Deploy"))
        editor.add(info("review", "Second"))
        expect(editor.list().map((item) => item.id)).toEqual([Track.ID.make("review"), Track.ID.make("deploy")])
      })

      expect(yield* track.list()).toEqual([info("review", "Second"), info("deploy", "Deploy")])
      expect(yield* track.get(Track.ID.make("review"))).toEqual(info("review", "Second"))
      expect(yield* track.get(Track.ID.make("missing"))).toBeUndefined()
    }),
  )

  it.effect("updates and removes registered values", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      yield* track.transform((editor) => {
        editor.add(info("review", "Initial"))
        editor.update("review", (value) => {
          value.description = "Updated"
          value.id = Track.ID.make("ignored")
        })
        editor.update("missing", () => {
          throw new Error("unreachable")
        })
        editor.add(info("deploy", "Deploy"))
        editor.remove("deploy")
      })

      expect(yield* track.list()).toEqual([info("review", "Updated")])
    }),
  )

  it.effect("restores earlier values when an updating transform is disposed", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      const original = info("review", "Initial")
      yield* track.transform((editor) => editor.add(original))
      const updated = yield* track.transform((editor) =>
        editor.update("review", (value) => {
          value.description = "Updated"
        }),
      )

      expect((yield* track.list())[0]?.description).toBe("Updated")
      yield* updated.dispose
      expect((yield* track.list())[0]?.description).toBe("Initial")
      expect(original.description).toBe("Initial")
    }),
  )

  it.live("publishes updates after committed values are visible", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      const bus = yield* Bus.Service
      const updated = yield* Deferred.make<Track.Info[]>()
      const fiber = yield* bus.subscribe(Track.Event.Updated).pipe(
        Stream.runForEach(() => track.list().pipe(Effect.flatMap((values) => Deferred.succeed(updated, values)))),
        Effect.forkScoped,
      )
      yield* Effect.yieldNow

      yield* track.transform((editor) => editor.add(info("review", "Visible")))
      expect(yield* Deferred.await(updated).pipe(Effect.timeout("1 second"))).toEqual([info("review", "Visible")])
      yield* Fiber.interrupt(fiber)
    }),
  )

  it.effect("filters values by agent permissions", () =>
    Effect.gen(function* () {
      const agents = yield* Agent.Service
      yield* agents.transform((editor) =>
        editor.update(Agent.ID.make("reviewer"), (agent) => {
          agent.permissions.push({ action: "track", resource: "deploy", effect: "deny" })
        }),
      )
      const agent = yield* agents.get(Agent.ID.make("reviewer"))
      expect(Track.available([info("deploy", "Deploy")], agent!.permissions)).toEqual([])
    }),
  )

  it.effect(
    "stores virtual track files, notifies when they change, and prepares track:// output without disk scans",
    () =>
      Effect.gen(function* () {
        const track = yield* Track.Service
        const bus = yield* Bus.Service
        const virtual = Track.Info.make({
          ...info("review", "Review"),
          path: AbsolutePath.make(Track.uri("review", "TRACK.md")),
        })
        let extra: Record<string, string> = { "TRACK.md": "ignored", "references/b.md": "B", "references/a.md": "A" }
        yield* track.transform((editor) => {
          editor.add(virtual, extra)
          editor.update("review", (draft) => {
            draft.description = "Updated"
          })
        })

        const files = yield* track.files(Track.ID.make("review"))
        expect(Array.from(files ?? [])).toEqual([
          ["references/a.md", "A"],
          ["references/b.md", "B"],
        ])
        const fs = yield* FSUtil.Service
        const prepared = yield* Track.prepare(
          { ...fs, scan: () => Effect.die(new Error("unexpected disk scan")) },
          virtual,
          files,
        )
        expect(prepared).toEqual({
          directory: "track://review",
          output: Track.toModelOutput(virtual, ["track://review/references/a.md", "track://review/references/b.md"]),
        })

        let updates = 0
        yield* bus.listen((event) =>
          Effect.sync(() => {
            if (event.type === Track.Event.Updated.type) updates++
          }),
        )
        extra = { "references/a.md": "Changed" }
        yield* track.reload()
        expect(updates).toBe(1)

        yield* track.transform((editor) => editor.remove("review"))
        expect(yield* track.files(Track.ID.make("review"))).toBeUndefined()
      }),
  )
})
