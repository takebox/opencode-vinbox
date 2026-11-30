#!/usr/bin/env bun

import { $ } from "bun"
import { cp, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import source from "../tracks-source.json"

if (Bun.argv.includes("--help")) {
  console.log("Usage: bun run sync:tracks [branch, tag, or commit]\nDefaults to main. Syncs all official Figma tracks.")
  process.exit(0)
}

const root = fileURLToPath(new URL("..", import.meta.url))
const ref = Bun.argv[2] ?? "main"
const directory = await mkdtemp(path.join(tmpdir(), "opencode-figma-sync-"))
const checkout = path.join(directory, "upstream")

try {
  await $`git clone --quiet --depth 1 --no-checkout ${source.repository} ${checkout}`
  await $`git -C ${checkout} fetch --quiet --depth 1 origin ${ref}`
  await $`git -C ${checkout} checkout --quiet --detach FETCH_HEAD`
  const revision = (await $`git -C ${checkout} rev-parse HEAD`.text()).trim()
  const tracks = (
    await Promise.all(
      (await readdir(path.join(checkout, "tracks"), { withFileTypes: true })).map(async (entry) => {
        if (!entry.isDirectory()) return []
        if (!(await Bun.file(path.join(checkout, "tracks", entry.name, "TRACK.md")).exists())) return []
        return [entry.name]
      }),
    )
  )
    .flat()
    .toSorted()

  // Download every track directory before replacing any checked-in files.
  await Promise.all(
    tracks.map((name) =>
      cp(path.join(checkout, "tracks", name), path.join(directory, "tracks", name), { recursive: true }),
    ),
  )
  await Promise.all(
    tracks.map(async (name) => {
      await rm(path.join(root, "tracks", name), { recursive: true, force: true })
      await cp(path.join(directory, "tracks", name), path.join(root, "tracks", name), { recursive: true })
    }),
  )
  await Promise.all(
    source.tracks.flatMap((name) =>
      tracks.includes(name) ? [] : [rm(path.join(root, "tracks", name), { recursive: true, force: true })],
    ),
  )
  await Bun.write(
    path.join(root, "tracks-source.json"),
    `${JSON.stringify({ ...source, revision, tracks }, null, 2)}\n`,
  )
  console.log(`Synced ${tracks.length} Figma tracks at ${revision}. Review the source changes before committing.`)
} finally {
  await rm(directory, { recursive: true, force: true })
}
