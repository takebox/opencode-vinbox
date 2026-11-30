export * as Track from "./track.js"

import { makeLocationNode } from "@opencode/util/effect/app-node"
import { FSUtil } from "@opencode/util/fs-util"
import path from "path"
import { Context, Effect, Layer, Types } from "effect"
import { Track } from "@opencode/schema/track"
import { Bus } from "./bus.js"
import { Permission } from "./permission.js"
import { State } from "./state.js"

export const DirectorySource = Track.DirectorySource
export type DirectorySource = Track.DirectorySource

export const UrlSource = Track.UrlSource
export type UrlSource = Track.UrlSource

export const EmbeddedSource = Track.EmbeddedSource
export type EmbeddedSource = Track.EmbeddedSource

export const Source = Track.Source
export type Source = Track.Source

export const Info = Track.Info
export type Info = Track.Info
export const ID = Track.ID
export type ID = Track.ID
export const Name = Track.Name
export type Name = Track.Name

export { Event } from "@opencode/schema/track"

export const available = (tracks: ReadonlyArray<Info>, permissions: Permission.Ruleset) =>
  tracks.filter((track) => Permission.evaluate("track", track.id, permissions).effect !== "deny")

export const uri = (id: string, file?: string) => (file ? `track://${id}/${file}` : `track://${id}`)

export const isUri = (value: string) => value.startsWith("track://")

export const toModelOutput = (track: Info, files: ReadonlyArray<string>) => {
  const directory = isUri(track.path) ? uri(track.id) : path.dirname(track.path)
  return [
    `<track_content name="${track.name}">`,
    `# Track: ${track.name}`,
    "",
    track.content.trim(),
    "",
    `Base directory for this track: ${directory}`,
    "Relative paths in this track (e.g., scripts/, reference/) are relative to this base directory.",
    "Note: file list is sampled.",
    "",
    "<track_files>",
    ...files.map((file) => `<file>${file}</file>`),
    "</track_files>",
    "</track_content>",
  ].join("\n")
}

export const prepare = Effect.fn("Track.prepare")(function* (
  fs: FSUtil.Interface,
  track: Info,
  virtualFiles?: ReadonlyMap<string, string>,
) {
  if (isUri(track.path)) {
    const directory = uri(track.id)
    const files = Array.from(virtualFiles?.keys() ?? [])
      .filter((file) => file !== "TRACK.md")
      .toSorted()
      .slice(0, 10)
      .map((file) => uri(track.id, file))
    return {
      directory,
      output: toModelOutput(track, files),
    }
  }
  const directory = path.dirname(track.path)
  const files =
    path.basename(track.path) === "TRACK.md"
      ? (yield* fs.scan("**/*", {
          cwd: directory,
          absolute: true,
          include: "file",
          dot: true,
          ignore: FSUtil.ignoreGlobs,
        }))
          .filter((file) => path.basename(file) !== "TRACK.md")
          .toSorted()
          .slice(0, 10)
      : []
  return {
    directory,
    output: toModelOutput(track, files),
  }
})

export type Data = {
  tracks: Map<ID, Types.DeepMutable<Info>>
  files: Map<ID, ReadonlyMap<string, string>>
}

export type Editor = {
  list: () => readonly Types.DeepMutable<Info>[]
  get: (id: string) => Types.DeepMutable<Info> | undefined
  add: (track: Info, files?: Readonly<Record<string, string>>) => void
  update: (id: string, update: (track: Types.DeepMutable<Info>) => void) => void
  remove: (id: string) => void
}

export interface Interface extends State.Transformable<Editor> {
  readonly get: (id: ID) => Effect.Effect<Info | undefined>
  readonly files: (id: ID) => Effect.Effect<ReadonlyMap<string, string> | undefined>
  readonly list: () => Effect.Effect<Info[]>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/Track") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service

    const state = State.create<Data, Editor>({
      name: "track",
      initial: () => ({ tracks: new Map(), files: new Map() }),
      editor: (editor) => ({
        list: () => Array.from(editor.tracks.values()),
        get: (id) => editor.tracks.get(ID.make(id)),
        add: (track, files) => {
          editor.tracks.set(track.id, { ...track })
          const entries = files
            ? Object.entries(files)
                .filter(([file]) => file !== "TRACK.md")
                .toSorted(([a], [b]) => a.localeCompare(b))
            : []
          if (entries.length === 0) {
            editor.files.delete(track.id)
            return
          }
          editor.files.set(track.id, new Map(entries))
        },
        update: (id, update) => {
          const key = ID.make(id)
          const current = editor.tracks.get(key)
          if (!current) return
          update(current)
          current.id = key
        },
        remove: (id) => {
          const key = ID.make(id)
          editor.tracks.delete(key)
          editor.files.delete(key)
        },
      }),
      notify: State.changes(
        (data) => [
          Array.from(data.tracks.values()),
          Array.from(data.files, ([id, entries]) => [id, Array.from(entries)]),
        ],
        () => bus.publish(Track.Event.Updated, {}).pipe(Effect.asVoid),
      ),
    })

    return Service.of({
      transform: state.transform,
      reload: state.reload,
      get: Effect.fn("Track.get")(function* (id) {
        return state.get().tracks.get(id)
      }),
      files: Effect.fn("Track.files")(function* (id) {
        const current = state.get()
        return current.tracks.has(id) ? current.files.get(id) : undefined
      }),
      list: Effect.fn("Track.list")(function* () {
        return Array.from(state.get().tracks.values())
      }),
    })
  }),
)

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [Bus.node],
})
