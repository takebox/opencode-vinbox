import { existsSync } from "node:fs"
import { readFile, readdir } from "node:fs/promises"
import path from "node:path"
import worldPrompt from "./system-prompt.md" with { type: "text" }

// Static world knowledge is embedded into the binary at build time, so a task never has to
// describe Vinbox again and the prompt stays short.
export const world = worldPrompt

const CACHE_MS = 15_000
const LIMITS = { haijun: 6000, agents: 4000, identity: 1500, state: 800, screen: 800 }
const SECRET = /pass(word|wd)?|otp|token|secret|api[-_ ]?key/i

function redact(text: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => !SECRET.test(line))
    .join("\n")
}

function clip(text: string, limit: number) {
  const value = text.trim()
  return value.length <= limit ? value : `${value.slice(0, limit)}\n[...truncated ${value.length - limit} chars]`
}

function looksLikeVinbox(directory: string) {
  return (
    existsSync(path.join(directory, "HAIJUN.md")) &&
    existsSync(path.join(directory, "AGENTS.md")) &&
    existsSync(path.join(directory, "app"))
  )
}

/** The Vinbox install this process belongs to. Never a fixed path and never a fixed ID. */
export function vinboxHome(): string | undefined {
  const configured = process.env.VINBOX_HOME?.trim()
  if (configured && looksLikeVinbox(configured)) return configured
  if (looksLikeVinbox("/app/vinbox")) return "/app/vinbox"
  const start = process.cwd()
  const parts = start.split(path.sep)
  for (let index = parts.length; index > 0; index--) {
    const candidate = parts.slice(0, index).join(path.sep) || path.sep
    if (looksLikeVinbox(candidate)) return candidate
  }
  return undefined
}

async function text(file: string) {
  return readFile(file, "utf8").catch(() => "")
}

async function json(file: string): Promise<Record<string, unknown> | undefined> {
  const raw = await text(file)
  if (!raw) return undefined
  const parsed = JSON.parse(raw) as unknown
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined
  return parsed as Record<string, unknown>
}

/** Vinbox ID as the install created it. Each install differs; nothing is hardcoded here. */
export async function vinboxId(home?: string) {
  const root = home ?? vinboxHome()
  if (!root) return undefined
  const record = await json(path.join(root, "data", "vinbox_id.json"))
  const value = record?.id ?? record?.vinbox_id ?? record?.value
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

async function identity(root: string) {
  const [id, identityFile, accounts] = await Promise.all([
    vinboxId(root),
    text(path.join(root, "data", "IDENTITY.md")),
    json(path.join(root, "data", "accounts.json")),
  ])
  const list = accounts?.accounts
  const accountLines = Array.isArray(list)
    ? list.flatMap((entry) => {
        if (typeof entry !== "object" || entry === null) return []
        const record = entry as Record<string, unknown>
        const label = record.label ?? record.provider ?? record.email ?? record.type
        const status = record.status ?? record.state ?? record.active
        return typeof label === "string" ? [`- ${label}: ${String(status ?? "unknown")}`] : []
      })
    : []
  return [
    `VINBOX ID: ${id ?? "not created yet"}`,
    identityFile ? `Identity file:\n${clip(redact(identityFile), LIMITS.identity)}` : "Identity file: missing",
    accountLines.length ? `Accounts:\n${accountLines.join("\n")}` : "Accounts: none recorded",
  ].join("\n")
}

async function structure(root: string) {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  const tracks = await readdir(path.join(root, ".haijun", "rag-tracks")).catch(() => [] as string[])
  const markers = ["HAIJUN.md", "AGENTS.md", "docker-compose.yml", "entrypoint.sh"].filter((name) =>
    existsSync(path.join(root, name)),
  )
  return [
    `Root: ${root}`,
    `Files: ${markers.join(", ") || "none"}`,
    `Directories: ${directories.slice(0, 40).join(", ") || "none"}`,
    `RAG tracks: ${tracks.slice(0, 20).join(", ") || "none"}`,
  ].join("\n")
}

/** Haijun's own state, as the consciousness writes it. */
async function state(root: string) {
  const file = path.join(root, "haijun-consciousness", "core", "state.py")
  const source = await text(file)
  const match = /STATE\s*[:=]\s*["']([A-Z_]+)["']/.exec(source)
  if (match?.[1]) return match[1]
  const known = ["IDLE", "THINKING", "PLANNING", "WORKING", "WAITING", "ERROR"]
  const found = known.find((name) => new RegExp(`\\b${name}\\b`).test(source))
  return found ?? "UNKNOWN (haijun-consciousness/core/state.py not found)"
}

/** Best-effort screen description. HandPrint is the only source of truth for the screen. */
async function screen() {
  const { callHandPrint } = await import("./tools-vinbox.js")
  const result = await callHandPrint("describe screen", undefined, 800).catch(() => "")
  return result ? clip(result, LIMITS.screen) : "unavailable (HandPrint did not answer)"
}

let cached: { at: number; value: string } | undefined

/**
 * Everything the model needs to already know about this Vinbox install, read from the install
 * itself: identity, HAIJUN.md, AGENTS.md, structure, Haijun state, and the current screen.
 */
export async function loadVinboxContext(): Promise<string> {
  const now = Date.now()
  if (cached && now - cached.at < CACHE_MS) return cached.value
  const root = vinboxHome()
  if (!root) return "<vinbox>No Vinbox install found. Set VINBOX_HOME to the Vinbox directory.</vinbox>"
  const [identityText, haijun, agents, structureText, stateText, screenText] = await Promise.all([
    identity(root),
    text(path.join(root, "HAIJUN.md")),
    text(path.join(root, "AGENTS.md")),
    structure(root),
    state(root),
    screen(),
  ])
  const value = [
    "<vinbox>",
    identityText,
    `Haijun state: ${stateText}`,
    `Screen: ${screenText}`,
    `Structure:\n${structureText}`,
    `HAIJUN.md:\n${clip(redact(haijun), LIMITS.haijun) || "missing"}`,
    `AGENTS.md:\n${clip(redact(agents), LIMITS.agents) || "missing"}`,
    "</vinbox>",
  ].join("\n\n")
  cached = { at: now, value }
  return value
}
