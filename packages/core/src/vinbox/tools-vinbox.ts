/**
 * Bridge from OpenCode to Vinbox's own agents. Haijun calls these from code, in process, never
 * from a chat field and never from Agent Canvas. These are not replacements for OpenCode's tools:
 * they only hand a step to HaijunBot or HandPrint and return what Vinbox actually answered.
 */

const DEFAULT_TIMEOUT_MS = 120_000

// Read at call time: the panel may start or change port after this module loads.
function panel() {
  return process.env.VINBOX_PANEL_URL?.replace(/\/+$/, "") ?? "http://127.0.0.1:7340"
}

async function post(pathname: string, body: unknown, timeoutMs: number) {
  const response = await fetch(`${panel()}${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`Vinbox ${pathname} answered ${response.status}`)
  const text = (await response.text()).trim()
  if (!text) return ""
  const parsed = JSON.parse(text) as Record<string, unknown>
  const answer = parsed.result ?? parsed.answer ?? parsed.text ?? parsed.output
  return typeof answer === "string" ? answer.trim() : text
}

/** HaijunBot divides the task across agents. One call, one job. */
export async function callHaijunBot(task: string, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const instruction = task.trim()
  if (!instruction) throw new Error("empty HaijunBot task")
  return post("/task", { instruction, agent: "HaijunBot" }, timeoutMs)
}

/** HandPrint is the eyes and hands: screenshot, detect text, click, type, navigate. */
export async function callHandPrint(step: string, args?: Record<string, unknown>, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const instruction = step.trim()
  if (!instruction) throw new Error("empty HandPrint step")
  try {
    return await post("/handprint", { instruction, args }, timeoutMs)
  } catch (error) {
    if (!/answered 404/.test(String(error))) throw error
    // Older Vinbox panels route every agent through /task.
    return post("/task", { instruction: `HandPrint: ${instruction}`, args, agent: "HandPrint" }, timeoutMs)
  }
}

export interface VinboxTool {
  name: string
  description: string
  input: Record<string, unknown>
  run: (input: Record<string, unknown>) => Promise<string>
}

export const vinboxTools: VinboxTool[] = [
  {
    name: "vinbox_haijunbot",
    description:
      "Hand one job to HaijunBot, Vinbox's multi-agent task divider. Use it when a task needs several agents working together, computer operation, or web browsing inside Vinbox.",
    input: {
      type: "object",
      properties: { task: { type: "string", description: "The job for HaijunBot, in one clear instruction." } },
      required: ["task"],
    },
    run: (input) => callHaijunBot(String(input.task ?? "")),
  },
  {
    name: "vinbox_handprint",
    description:
      "Hand one step to HandPrint, Vinbox's eyes and hands: screenshot, read text, understand the UI, click, type, navigate the Vinbox desktop.",
    input: {
      type: "object",
      properties: {
        step: { type: "string", description: "The screen step for HandPrint." },
        args: { type: "object", description: "Optional step arguments such as a target or text." },
      },
      required: ["step"],
    },
    run: (input) =>
      callHandPrint(
        String(input.step ?? ""),
        typeof input.args === "object" && input.args !== null ? (input.args as Record<string, unknown>) : undefined,
      ),
  },
]
