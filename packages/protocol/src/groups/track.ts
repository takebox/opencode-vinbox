import { Track } from "@opencode/schema/track"
import { Location } from "@opencode/schema/location"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"
import { LocationQuery, locationQueryOpenApi } from "./location.js"

export const TrackGroup = HttpApiGroup.make("server.track")
  .add(
    HttpApiEndpoint.get("track.list", "/api/track", {
      query: LocationQuery,
      success: Location.response(Schema.Array(Track.Info)),
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "track.list",
          summary: "List tracks",
          description: "Retrieve currently registered tracks.",
        }),
      ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "track",
      description: "Experimental track routes.",
    }),
  )
