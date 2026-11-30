# vinbox/

The Vinbox insertion into OpenCode lives in **`packages/core/src/vinbox/`**:

| File | Purpose |
| --- | --- |
| `system-prompt.md` | Static Vinbox world knowledge, embedded into the binary at build time. |
| `context.ts` | `loadVinboxContext()` reads the installed Vinbox: VINBOX ID, identity, HAIJUN.md, AGENTS.md, structure, Haijun state, current screen. |
| `memory.ts` | `loadVinboxMemory()` renders short-term, long-term and episodic memory so a task prompt stays short. |
| `tools-vinbox.ts` | `callHaijunBot()` and `callHandPrint()`: the in-code bridge to Vinbox's own agents. |

The code sits inside the owning package because OpenCode typechecks each package against its own
`rootDir`; a source file outside `packages/core/src` fails `tsc` (TS6059/TS6307). This folder keeps
the documentation so the Vinbox layout stays understandable from the repository root.

## Where it connects

Three additive places, none of them the model router:

- `packages/core/src/instructions/builtins.ts` — adds two instruction sources (`vinbox/world`,
  `vinbox/context`) so every model request already carries Vinbox context and memory.
- `packages/core/src/config/plugin/vinbox.ts` — registers the `vinbox_haijunbot` and
  `vinbox_handprint` tools through the normal tool transform.
- `packages/core/src/plugin/internal.ts` — lists that plugin as an internal built-in.

## Rules this folder keeps

- VINBOX ID is read from the install (`data/vinbox_id.json`), never written here and never
  hardcoded. Two installs answer with two different IDs.
- No password, OTP, token, or client secret is read, stored, or echoed. Memory is written to
  `data/opencode-memory.json` with secret-looking lines dropped.
- HaijunBot and HandPrint are called from code and from behind the screen. Not from a chat field,
  not from Agent Canvas.
- Nothing here changes how OpenCode picks a provider, calls a model, or serves HTTP.
