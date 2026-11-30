export * as PromptInput from "./prompt-input.js"

import { Schema } from "effect"
import { AgentAttachment, FileSource, PromptMention } from "./prompt.js"
import { optional } from "./schema.js"
import { Track } from "./track.js"

export interface FileAttachment extends Schema.Schema.Type<typeof FileAttachment> {}
export const FileAttachment = Schema.Struct({
  uri: Schema.String,
  // Source metadata does not require reopening the original file.
  source: FileSource.pipe(optional),
  name: Schema.String.pipe(optional),
  description: Schema.String.pipe(optional),
  mention: PromptMention.pipe(optional),
}).annotate({ identifier: "PromptInput.FileAttachment" })

export interface Prompt extends Schema.Schema.Type<typeof Prompt> {}
export interface TrackAttachment extends Schema.Schema.Type<typeof TrackAttachment> {}
export const TrackAttachment = Schema.Struct({
  id: Track.ID,
  mention: PromptMention.pipe(optional),
}).annotate({ identifier: "PromptInput.TrackAttachment" })

export const Prompt = Schema.Struct({
  text: Schema.String,
  files: Schema.Array(FileAttachment).pipe(optional),
  agents: Schema.Array(AgentAttachment).pipe(optional),
  tracks: Schema.Array(TrackAttachment).pipe(optional),
}).annotate({ identifier: "PromptInput" })
