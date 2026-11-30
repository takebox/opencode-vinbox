import fs from "fs/promises"
import path from "path"
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Permission } from "@opencode/core/permission"
import { AbsolutePath } from "@opencode/core/schema"
import { Session } from "@opencode/core/session"
import { Track } from "@opencode/core/track"
import { Config } from "@opencode/core/config"
import { Bus } from "@opencode/core/bus"
import { TrackTool } from "@opencode/core/tool/plugin/track"
import { Tool } from "@opencode/core/tool"
import { tmpdirScoped } from "./fixture/tmpdir"
import { Image } from "@opencode/core/image"
import { it } from "./lib/effect"
import { imagePassthrough } from "./lib/image"
import { permissionLayer } from "./lib/permission"
import { makeLocationNode } from "@opencode/util/effect/app-node"
import { FSUtil } from "@opencode/util/fs-util"
import { toolIdentity, executeTool, registerToolPlugin, toolDefinitions, toolNodeReplacements } from "./lib/tool"
import { registerIntegrationPolicy, setOrganizationPolicy } from "./fixture/policy"

const trackToolNode = makeLocationNode({
  name: "test/track-tool-plugin",
  layer: Layer.effectDiscard(registerToolPlugin(TrackTool.Plugin)),
  deps: [Tool.node, FSUtil.node, Track.node, Permission.node],
})

const sessionID = Session.ID.make("ses_track_tool_test")

describe("TrackTool", () => {
  it.effect("refuses a policy-blocked track before authorization or content preparation", () =>
    Effect.gen(function* () {
      const tracks = yield* Track.Service
      const tools = yield* Tool.Service
      // This path does not exist; an attempted content scan would fail the test.
      yield* tracks.transform((editor) =>
        editor.add(
          Track.Info.make({
            id: Track.ID.make("private"),
            name: Track.Name.make("Private"),
            path: AbsolutePath.make("/unavailable/private/TRACK.md"),
            content: "Private instructions",
          }),
        ),
      )
      yield* setOrganizationPolicy([{ action: "integration.use", resource: "track:private", effect: "deny" }])
      yield* registerIntegrationPolicy({ track: tracks })
      expect(
        yield* executeTool(tools, {
          sessionID,
          ...toolIdentity,
          call: { type: "tool-call", id: "call-policy-denied-track", name: "track", input: { id: "private" } },
        }),
      ).toEqual({ status: "error", error: { type: "tool.execution", message: "Unable to load track private" } })
    }).pipe(
      Effect.provide(
        AppNodeBuilder.build(LayerNode.group([Tool.node, trackToolNode, Track.node, Config.node, Bus.node]), [
          Config.node.replace(Config.testLayer()),
          Permission.node.replace(permissionLayer({ assert: () => Effect.die("Blocked track reached authorization") })),
          Image.node.replace(imagePassthrough),
        ]),
      ),
    ),
  )

  it.live("lists available tracks, authorizes the selected ID, and loads model-facing content", () =>
    tmpdirScoped().pipe(
      Effect.flatMap((tmp) =>
        Effect.gen(function* () {
          const directory = path.join(tmp.path, "effect")
          const location = path.join(directory, "TRACK.md")
          const reference = path.join(directory, "reference.md")
          yield* Effect.promise(() => fs.mkdir(directory, { recursive: true }))
          yield* Effect.promise(() =>
            Promise.all([fs.writeFile(location, "unused"), fs.writeFile(reference, "reference")]),
          )

          const info: Track.Info = {
            id: Track.ID.make("effect"),
            name: Track.Name.make("Effect"),
            description: "Use Effect",
            path: AbsolutePath.make(location),
            content: "# Effect\n\nGuidance",
          }
          let current = [info]
          const assertions: Permission.AssertInput[] = []
          let deny = false
          const permission = permissionLayer({
            assert: (input) =>
              Effect.sync(() => assertions.push(input)).pipe(
                Effect.andThen(
                  deny
                    ? Effect.fail(
                        new Permission.BlockedError({
                          rules: [],
                          permission: input.action,
                          resources: input.resources,
                        }),
                      )
                    : Effect.void,
                ),
              ),
          })
          const tracks = Layer.mock(Track.Service, {
            get: (id) => Effect.succeed(current.find((track) => track.id === id)),
            files: () => Effect.undefined,
            list: () => Effect.succeed(current),
          })
          const trackToolLayer = AppNodeBuilder.build(LayerNode.group([Tool.node, trackToolNode]), [
            ...toolNodeReplacements(permission),
            Track.node.replace(tracks),
          ])

          return yield* Effect.gen(function* () {
            const registry = yield* Tool.Service
            expect((yield* toolDefinitions(registry))[0]).toMatchObject({
              name: "track",
              description: TrackTool.description,
            })
            expect(
              yield* executeTool(registry, {
                sessionID,
                ...toolIdentity,
                call: { type: "tool-call", id: "call-track", name: "track", input: { id: "effect" } },
              }),
            ).toMatchObject({
              status: "completed",
              content: [{ type: "text", text: Track.toModelOutput(info, [reference]) }],
            })
            expect(Track.toModelOutput(info, [reference])).toContain(`Base directory for this track: ${directory}`)
            expect(
              yield* executeTool(registry, {
                sessionID,
                ...toolIdentity,
                call: { type: "tool-call", id: "call-track-overflow", name: "track", input: { id: "effect" } },
              }),
            ).toEqual({
              status: "completed",
              output: { directory, content: Track.toModelOutput(info, [reference]) },
              content: [{ type: "text", text: Track.toModelOutput(info, [reference]) }],
              metadata: { name: "Effect", directory },
            })
            expect(assertions).toMatchObject([
              { sessionID, action: "track", resources: ["effect"], save: ["effect"] },
              { sessionID, action: "track", resources: ["effect"], save: ["effect"] },
            ])
            expect(
              yield* executeTool(registry, {
                sessionID,
                ...toolIdentity,
                call: { type: "tool-call", id: "call-missing-track", name: "track", input: { id: "missing" } },
              }),
            ).toEqual({
              status: "error",
              error: { type: "tool.execution", message: "Unable to load track missing" },
            })
            deny = true
            expect(
              yield* executeTool(registry, {
                sessionID,
                ...toolIdentity,
                call: { type: "tool-call", id: "call-denied-track", name: "track", input: { id: "effect" } },
              }),
            ).toEqual({
              status: "error",
              error: { type: "permission.rejected", message: "Permission denied: track" },
            })
            deny = false
            const flat = Track.Info.make({
              id: Track.ID.make("public"),
              name: Track.Name.make("Public"),
              description: "Public guidance",
              path: AbsolutePath.make(path.join(tmp.path, "public.md")),
              content: "Public",
            })
            yield* Effect.promise(() =>
              Promise.all([
                fs.writeFile(flat.path, "public"),
                fs.writeFile(path.join(tmp.path, "secret.md"), "secret"),
              ]),
            )
            current = [flat]
            expect(
              yield* executeTool(registry, {
                sessionID,
                ...toolIdentity,
                call: { type: "tool-call", id: "call-flat-track", name: "track", input: { id: "public" } },
              }),
            ).toMatchObject({
              status: "completed",
              content: [{ type: "text", text: Track.toModelOutput(flat, []) }],
            })
          }).pipe(Effect.provide(trackToolLayer))
        }),
      ),
    ),
  )
})
