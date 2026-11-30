import { describe, expect } from "bun:test"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { Config } from "@opencode/core/config"
import { Document, Info } from "@opencode/schema/config"
import { Effect, Layer, Stream } from "effect"
import { TrackPlugin } from "@opencode/core/plugin/track"
import { Track } from "@opencode/core/track"
import { testEffect } from "../lib/effect"
import { host } from "./host"

const it = testEffect(AppNodeBuilder.build(Track.node))
const config = (plugins: Info["plugins"] = []) =>
  Layer.succeed(
    Config.Service,
    Config.Service.of({
      entries: () => Effect.succeed([new Document({ type: "document", info: new Info({ plugins }) })]),
      changes: () => Stream.never,
    }),
  )

describe("TrackPlugin.Plugin", () => {
  it.effect("registers built-in tracks", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      yield* TrackPlugin.Plugin.effect(
        host({
          app: { name: "test", version: "1.2.3", channel: "beta" },
          track: {
            list: () => Effect.die("unused track.list"),
            transform: track.transform,
            reload: track.reload,
          },
        }),
      ).pipe(Effect.provide(config()))
      const tracks = yield* track.list()
      const report = tracks.find((item) => item.id === "report")

      expect(tracks).toContainEqual(
        expect.objectContaining({
          id: "opencode",
          name: "OpenCode",
          path: "track://opencode/TRACK.md",
          description: expect.stringContaining("any question about OpenCode itself"),
        }),
      )
      expect(tracks).toContainEqual(
        expect.objectContaining({
          id: "report",
          name: "Report",
          path: "track://report/TRACK.md",
          description: expect.stringContaining("opencode issue"),
        }),
      )
      expect(report?.content).toContain("- opencode version: 1.2.3")
      expect(report?.content).toContain("- install/channel: beta")
    }),
  )

  it.effect("reports canonical configured plugin sources with existing labels and ordering", () =>
    Effect.gen(function* () {
      const track = yield* Track.Service
      yield* TrackPlugin.Plugin.effect(
        host({
          track: {
            list: () => Effect.die("unused track.list"),
            transform: track.transform,
            reload: track.reload,
          },
        }),
      )
      const report = (yield* track.list()).find((item) => item.id === "report")
      expect(report?.content).toContain("- Active plugins: -disabled, local.ts, package-plugin, package-plugin")
    }).pipe(
      Effect.provide(
        config([
          "package-plugin",
          "-disabled",
          "local.ts",
          { package: "package-plugin", options: { enabled: true } },
        ]),
      ),
    ),
  )
})
