import { Plugin, Track } from "@opencode/plugin"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import matter from "gray-matter"
import source from "./tracks-source.json" with { type: "json" }

export default Plugin.define({
  id: "opencode.figma",
  async setup(ctx) {
    await ctx.mcp.transform((editor) => {
      if (editor.get("figma")) return
      editor.set("figma", {
        type: "remote",
        url: "https://mcp.figma.com/mcp",
      })
    })

    const directory = new URL("./tracks/", import.meta.url)
    const tracks = await Promise.all(
      source.tracks.map(async (name) => {
        const file = new URL(`${name}/TRACK.md`, directory)
        const markdown = matter(await readFile(file, "utf8"))
        return Track.Info.make({
          id: Track.ID.make(name),
          name: Track.Name.make(markdown.data.name),
          description: markdown.data.description,
          autoinvoke: markdown.data["disable-model-invocation"] !== true,
          path: Track.Info.fields.path.make(fileURLToPath(file)),
          content: markdown.content,
        })
      }),
    )
    await ctx.track.transform((editor) => {
      tracks.forEach((track) => {
        if (!editor.get(track.id)) editor.add(track)
      })
    })
  },
})
