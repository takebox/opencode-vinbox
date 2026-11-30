export * as ConfigTracksV1 from "./tracks"

import { Schema } from "effect"

export const Info = Schema.Struct({
  paths: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Additional paths to track folders",
  }),
  urls: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "URLs to fetch tracks from (e.g., https://example.com/.well-known/tracks/)",
  }),
})
export type Info = Schema.Schema.Type<typeof Info>
