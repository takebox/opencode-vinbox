import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

// The Vinbox panel is not running in this test, so the screen probe must degrade honestly.
process.env.VINBOX_PANEL_URL = "http://127.0.0.1:9"

const { loadVinboxContext, vinboxId, world } = await import("../src/vinbox/context")
const { loadVinboxMemory, readVinboxMemory, setShortTerm, addEpisodic, seedLongTerm } = await import(
  "../src/vinbox/memory"
)
const { callHaijunBot, callHandPrint, vinboxTools } = await import("../src/vinbox/tools-vinbox")

const roots: string[] = []

/** A throwaway Vinbox install: markers, identity, and a state file. */
async function install(id: string, fullName: string) {
  const root = await mkdtemp(path.join(tmpdir(), "vinbox-"))
  roots.push(root)
  await mkdir(path.join(root, "app"), { recursive: true })
  await mkdir(path.join(root, "data"), { recursive: true })
  await mkdir(path.join(root, "haijun-consciousness", "core"), { recursive: true })
  await writeFile(path.join(root, "HAIJUN.md"), `# HAIJUN\nHaijun consciousness notes for ${fullName}.\n`)
  await writeFile(path.join(root, "AGENTS.md"), "# AGENTS\nAll tests live in test/.\n")
  await writeFile(path.join(root, "data", "vinbox_id.json"), JSON.stringify({ id, created: "2026-01-01" }))
  await writeFile(path.join(root, "data", "IDENTITY.md"), `FULL NAME: ${fullName}\nDATE OF BIRTH: 1990-01-01\n`)
  await writeFile(path.join(root, "haijun-consciousness", "core", "state.py"), 'STATE = "PLANNING"\n')
  return root
}

afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true })
})

describe("world prompt", () => {
  test("names the agents Vinbox uses and never the other name", () => {
    expect(world).toContain("HaijunBot")
    expect(world).toContain("HandPrint")
    expect(world).toContain("Haijun")
    expect(world.toLowerCase()).not.toContain("viczin")
    expect(world).not.toContain("VICZIN")
  })

  test("says Vinbox is a machine world, not a chatbot", () => {
    expect(world).toContain("virtual machine world")
    expect(world).toContain("not a chatbot")
  })
})

describe("context", () => {
  test("reads the ID and identity from the install, not from code", async () => {
    const first = await install("VXB-AAAAAAAABBBBBBBB1", "Alpha User")
    const second = await install("VXB-CCCCCCCCDDDDDDDD2", "Beta User")
    expect(await vinboxId(first)).toBe("VXB-AAAAAAAABBBBBBBB1")
    expect(await vinboxId(second)).toBe("VXB-CCCCCCCCDDDDDDDD2")
  })

  test("two installs answer two different contexts", async () => {
    const first = await install("VXB-1111111122222222A", "Alpha User")
    const second = await install("VXB-3333333344444444B", "Beta User")
    process.env.VINBOX_HOME = first
    const alpha = await loadVinboxContext()
    process.env.VINBOX_HOME = second
    const beta = await (async () => {
      const fresh = await import(`../src/vinbox/context?beta=${Date.now()}`)
      return fresh.loadVinboxContext()
    })()
    expect(alpha).toContain("VXB-1111111122222222A")
    expect(alpha).toContain("Alpha User")
    expect(beta).toContain("VXB-3333333344444444B")
    expect(beta).toContain("Beta User")
    expect(beta).not.toContain("VXB-1111111122222222A")
  })

  test("carries HAIJUN.md, AGENTS.md, state and no secrets", async () => {
    const root = await install("VXB-5555555566666666C", "Gamma User")
    await writeFile(path.join(root, "data", "IDENTITY.md"), "FULL NAME: Gamma\npassword: hunter2\nOTP: 123456\n")
    process.env.VINBOX_HOME = root
    const context = await (await import(`../src/vinbox/context?c=${Date.now()}`)).loadVinboxContext()
    expect(context).toContain("Haijun consciousness notes for Gamma User")
    expect(context).toContain("All tests live in test/")
    expect(context).toContain("PLANNING")
    expect(context).not.toContain("hunter2")
    expect(context).not.toContain("123456")
  })
})

describe("memory", () => {
  test("seeds long-term identity from the install", async () => {
    const root = await install("VXB-7777777788888888D", "Delta User")
    await seedLongTerm(root)
    const memory = await readVinboxMemory(root)
    expect(memory.long_term.vinbox_id).toBe("VXB-7777777788888888D")
    expect(memory.long_term.vinbox_root).toBe(root)
  })

  test("keeps the prompt block short instead of restating Vinbox", async () => {
    const root = await install("VXB-99999999AAAAAAAA9", "Epsilon User")
    await seedLongTerm(root)
    await setShortTerm({ task: "find the OTP in Gmail", step: 2 }, root)
    await addEpisodic("Gmail button moved; the second path worked.", root)
    const block = await loadVinboxMemory(root)
    expect(block).toContain("find the OTP in Gmail")
    expect(block).toContain("the second path worked")
    expect(block.length).toBeLessThan(1200)
  })

  test("drops secret-looking lines before writing", async () => {
    const root = await install("VXB-BBBBBBBBCCCCCCCC0", "Zeta User")
    await seedLongTerm(root)
    await setShortTerm({ task: "login", plan: "use password: supersecret\nthen open Gmail" }, root)
    await addEpisodic("token=abcdef123456 should never be stored", root)
    const memory = await readVinboxMemory(root)
    const stored = JSON.stringify(memory)
    expect(stored).not.toContain("supersecret")
    expect(stored).not.toContain("abcdef123456")
    expect(stored).toContain("then open Gmail")
  })
})

describe("tools bridge", () => {
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      const body = (await request.json()) as { instruction?: string }
      if (url.pathname === "/task") return Response.json({ result: `haijunbot ran: ${body.instruction}` })
      if (url.pathname === "/handprint") return Response.json({ result: `handprint ran: ${body.instruction}` })
      return new Response("nope", { status: 404 })
    },
  })

  beforeAll(() => {
    process.env.VINBOX_PANEL_URL = `http://127.0.0.1:${server.port}`
  })

  afterAll(() => {
    server.stop(true)
  })

  test("calls HaijunBot in code and returns what Vinbox answered", async () => {
    expect(await callHaijunBot("split this job")).toBe("haijunbot ran: split this job")
  })

  test("calls HandPrint in code", async () => {
    expect(await callHandPrint("click Gmail")).toBe("handprint ran: click Gmail")
  })

  test("exposes exactly the two Vinbox bridge tools", () => {
    expect(vinboxTools.map((tool) => tool.name).sort()).toEqual(["vinbox_haijunbot", "vinbox_handprint"])
  })

  test("an empty step is refused instead of pretending to work", async () => {
    expect(callHandPrint("   ")).rejects.toThrow("empty HandPrint step")
  })
})
