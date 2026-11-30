import { Track } from "@opencode/core/track"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { response } from "../location"

export const TrackHandler = HttpApiBuilder.group(Api, "server.track", (handlers) =>
  handlers.handle("track.list", () => response(Track.Service.use((track) => track.list()))),
)
