import { existsSync } from "node:fs"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { vinboxHome, vinboxId, world } from "./context.js"

const MAX_EPISODIC = 50
const SECRET = /pass(word|wd)?|otp|token|secret|api[-_ ]?key|client[-_ ]?secret/i

export interface ShortTerm {
  task?: string
  plan?: string
  step?: number
  updated?: string
}

export interface LongTerm {
  vinbox_id?: string
  account_status?: "ACTIVE" | "NON-ACTIVE"
  connected_at?: string
  vinbox_root?: string
  capabilities?: string[]
}

export interface Episodic {
  at: string
  summary: string
}

export interface VinboxMemory {
  short_term: ShortTerm
  long_term: LongTerm
  episodic: Episodic[]
}

export const empty: VinboxMemory = { short_term: {}, long_term: {}, episodic: [] }

function redact(value: string) {
  return value
    .split(/\r?\n/)
    .filter((line) => !SECRET.test(line))
    .join("\n")
    .trim()
}

export function memoryPath(home = vinboxHome()) {
  return home ? path.join(home, "data", "opencode-memory.json") : undefined
}

export async function readVinboxMemory(home = vinboxHome()): Promise<VinboxMemory> {
  const file = memoryPath(home)
  if (!file || !existsSync(file)) return { ...empty }
  const raw = await readFile(file, "utf8").catch(() => "")
  if (!raw) return { ...empty }
  const parsed = JSON.parse(raw) as Partial<VinboxMemory>
  return {
    short_term: typeof parsed.short_term === "object" && parsed.short_term ? parsed.short_term : {},
    long_term: typeof parsed.long_term === "object" && parsed.long_term ? parsed.long_term : {},
    episodic: Array.isArray(parsed.episodic) ? parsed.episodic.slice(-MAX_EPISODIC) : [],
  }
}

export async function writeVinboxMemory(memory: VinboxMemory, home = vinboxHome()) {
  const file = memoryPath(home)
  if (!file) return
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, `${JSON.stringify(memory, null, 2)}\n`, "utf8")
  await rename(temporary, file)
}

/** Records the current task. Short-term only: it is replaced by the next task. */
export async function setShortTerm(update: ShortTerm, home = vinboxHome()) {
  const memory = await readVinboxMemory(home)
  memory.short_term = { ...update, plan: update.plan && redact(update.plan), updated: new Date().toISOString() }
  await writeVinboxMemory(memory, home)
  return memory
}

/** Records what actually happened, so a failure is never repeated blindly. */
export async function addEpisodic(summary: string, home = vinboxHome()) {
  const memory = await readVinboxMemory(home)
  const clean = redact(summary)
  if (!clean) return memory
  memory.episodic = [...memory.episodic, { at: new Date().toISOString(), summary: clean }].slice(-MAX_EPISODIC)
  await writeVinboxMemory(memory, home)
  return memory
}

/**
 * The prompt block for a request. Static world knowledge and install identity are restated
 * compactly, so a task such as "find the OTP in Gmail" needs no long explanation.
 */
export async function loadVinboxMemory(home = vinboxHome()): Promise<string> {
  const memory = await readVinboxMemory(home)
  const id = memory.long_term.vinbox_id ?? (await vinboxId(home)) ?? "not created yet"
  const longTerm = memory.long_term
  return [
    "<vinbox-memory>",
    `Vinbox: ${world.split("\n")[2]?.replace(/^#+ /, "") ?? "virtual machine world for Haijun"}`,
    `VINBOX ID: ${id}`,
    `Vinbox root: ${longTerm.vinbox_root ?? home ?? "unknown"}`,
    `Account: ${longTerm.account_status ?? "unknown"}`,
    `Connected: ${longTerm.connected_at ?? "unknown"}`,
    longTerm.capabilities?.length ? `Capabilities: ${longTerm.capabilities.join(", ")}` : "",
    memory.short_term.task ? `Current task: ${memory.short_term.task}` : "",
    memory.short_term.plan ? `Plan: ${memory.short_term.plan}` : "",
    memory.short_term.step === undefined ? "" : `Step: ${memory.short_term.step}`,
    memory.episodic.length
      ? `Recent history:\n${memory.episodic
          .slice(-5)
          .map((entry) => `- ${entry.at.slice(0, 10)} ${entry.summary}`)
          .join("\n")}`
      : "",
    "</vinbox-memory>",
  ]
    .filter(Boolean)
    .join("\n")
}

/** Seeds the long-term tier from the install itself on first use. */
export async function seedLongTerm(home = vinboxHome()) {
  const memory = await readVinboxMemory(home)
  if (memory.long_term.vinbox_id) return memory
  memory.long_term = {
    ...memory.long_term,
    vinbox_id: await vinboxId(home),
    vinbox_root: home,
    connected_at: memory.long_term.connected_at ?? new Date().toISOString(),
    capabilities: ["HandPrint", "HaijunBot", "Vinbox browser", "Vinbox terminal"],
  }
  await writeVinboxMemory(memory, home)
  return memory
}
