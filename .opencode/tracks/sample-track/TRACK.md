---
name: sample-track
description: Use when the user says sample track, track demo, or asks how an opencode TRACK.md should be structured; demonstrates a tiny project-local track with practical assistant workflow guidance.
---

# Sample Track

This is a minimal project-local opencode track. It exists as a reference for how a track is structured and as a tiny reusable workflow the assistant can load when the user asks for a track example.

## When To Use

- Use when the user asks for a sample track or track template.
- Use when demonstrating the required `TRACK.md` frontmatter and body format.
- Do not use for unrelated coding tasks just because a track exists.

## Workflow

- Confirm the specific outcome the user wants if the request is ambiguous.
- Inspect the relevant files before changing anything.
- Make the smallest correct change.
- Verify the result with a focused read, typecheck, test, or other lightweight check when available.
- Summarize the changed files and any required restart or reload step.

## Example Response Style

When this track is relevant, keep responses direct and actionable:

```text
I created a project-local track at .opencode/tracks/sample-track/TRACK.md.
Restart opencode for the new track to be discovered by future sessions.
```
