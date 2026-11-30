export * as SessionTrack from "./track.js"

import type { Session } from "@opencode/schema/session"
import { Effect } from "effect"
import { Instance } from "../instance/service.js"
import { Plugin } from "../plugin/service.js"
import { Track } from "../track.js"
import { TrackNotFoundError } from "./error.js"

export const get = Effect.fn("SessionTrack.get")(function* (input: { session: Session.Info; track: Track.ID }) {
  const instances = yield* Instance.Service
  const tracks = yield* Plugin.awaitActivation.pipe(Effect.andThen(Track.Service), instances.provide(input.session))
  const track = yield* tracks.get(input.track)
  if (!track) return yield* new TrackNotFoundError({ track: input.track })
  return track
})
