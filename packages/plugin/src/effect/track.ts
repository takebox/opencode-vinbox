import type { TrackApi } from "@opencode/client/effect/api"
import { Track } from "@opencode/schema/track"
import type { Effect, Types } from "effect"
import type { Transform } from "./registration.js"

export interface TrackEditor {
  list(): readonly Types.DeepMutable<Track.Info>[]
  get(id: string): Types.DeepMutable<Track.Info> | undefined
  add(track: Track.Info): void
  update(id: string, update: (track: Types.DeepMutable<Track.Info>) => void): void
  remove(id: string): void
}

export interface TrackDomain extends TrackApi<unknown> {
  readonly transform: Transform<TrackEditor>
  readonly reload: () => Effect.Effect<void>
}
