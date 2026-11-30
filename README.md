<p align="center">
  <a href="https://opencode.ai">
    <picture>
      <source srcset=".github/assets/logo-ornate-dark.svg" media="(prefers-color-scheme: dark)">
      <source srcset=".github/assets/logo-ornate-light.svg" media="(prefers-color-scheme: light)">
      <img src=".github/assets/logo-ornate-light.svg" alt="OpenCode logo">
    </picture>
  </a>
</p>
<p align="center">The AI working agent, running inside Vinbox.</p>

<p align="center">
  <img src=".github/assets/vinbox.png" alt="Vinbox desktop: Terminal, Files, Browser and HaijunBot" width="760">
</p>

---

## This build runs inside Vinbox

This repository is OpenCode as it runs **inside Vinbox**, not as a standalone tool installed on a
user's computer. Vinbox is a virtual machine world for Haijun: a container with its own desktop,
terminal (pwsh), center-panel browser, file manager, and consciousness. OpenCode is built into that
world and runs from inside it.

That means:

- **The Vinbox world is already in the binary.** The world prompt, the install context (VINBOX ID,
  identity, `HAIJUN.md`, `AGENTS.md`, structure, Haijun state, current screen), and memory are
  compiled in at build time. A task such as "find the OTP in Gmail" needs no long explanation.
- **No API key and no login.** Vinbox runs OpenCode against its own model lane. Nothing here asks
  for a provider key.
- **Tracks.** Vinbox organises reusable agent knowledge as **tracks**: a directory with a `TRACK.md`
  body, discovered under `tracks/` or `track/`.
- **HaijunBot and HandPrint are called from code.** Vinbox exposes them as the `track`-style bridge
  tools `vinbox_haijunbot` and `vinbox_handprint`. Haijun calls them from Python, from behind the
  screen — never from a chat field and never through Agent Canvas.

What stays original upstream OpenCode, untouched: the model router, the provider list, provider
paths, config loading, the tool pipeline, and `opencode serve`. See [`vinbox/README.md`](vinbox/README.md)
for exactly which files the Vinbox insertion touches.

## Build

```bash
bun install
cd packages/cli && bun run script/build.ts --single
# -> packages/cli/dist/cli-linux-x64/bin/opencode
```

The Vinbox image builds this in its own stage and copies only the binary into the final image:

```dockerfile
FROM oven/bun:1.4.4 AS opencode-vinbox
WORKDIR /build
RUN git clone --depth 1 https://github.com/takebox/opencode-vinbox.git . && rm -rf .git
RUN bun install --frozen-lockfile --no-cache
RUN cd packages/cli && bun run script/build.ts --single

FROM python:3.12-slim
COPY --from=opencode-vinbox /build/packages/cli/dist/cli-linux-x64/bin/opencode /usr/local/bin/opencode
```

## Agents

OpenCode includes two built-in agents you can switch between with the `Tab` key.

- **build** — Default, full-access agent for development work
- **plan** — Read-only agent for analysis and code exploration
  - Denies file edits by default
  - Asks permission before running bash commands
  - Ideal for exploring unfamiliar codebases or planning changes

Also included is a **general** subagent for complex searches and multistep tasks. It is used
internally and can be invoked with `@general` in messages.

## Tracks

Agent knowledge lives in `.opencode/tracks/<name>/TRACK.md`. Each track states its purpose,
prerequisites, numbered steps, what success looks like, and how it fails. Read the matching track
before changing tests or a subsystem.

## Documentation

Upstream documentation for configuration: [opencode.ai/docs](https://opencode.ai/docs). Anything
about the Vinbox environment itself — world, identity, memory, agents — is documented in this
repository, starting with [`vinbox/README.md`](vinbox/README.md).

## License

MIT. This repository is a Vinbox build of OpenCode; OpenCode itself is not built by the Vinbox
team.
