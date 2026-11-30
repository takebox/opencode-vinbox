import { TextAttributes } from "@opentui/core"
import { DialogSelect, type DialogSelectOption } from "../ui/dialog-select"
import { createResource, createMemo, createSignal, Match, Switch } from "solid-js"
import { DIALOG_LIST_INSET, useDialog } from "../ui/dialog"
import { useTheme } from "../context/theme"
import { errorMessage } from "../util/error"
import { useData } from "../context/data"
import type { LocationRef } from "@opencode/client"

export type DialogTrackProps = {
  location?: LocationRef
  onSelect: (track: string) => void
}

export function DialogTrack(props: DialogTrackProps) {
  const dialog = useDialog()
  const data = useData()
  const theme = useTheme()
  dialog.setSize("large")

  const [loadError, setLoadError] = createSignal<unknown>()

  const [tracks] = createResource(() =>
    Promise.resolve()
      .then(async () => {
        const current = data.location.track.list(props.location)
        if (current) return current
        await data.location.track.sync(props.location)
        return data.location.track.list(props.location) ?? []
      })
      // Catch so the rejected resource never reaches the memo below: reading
      // tracks() in an errored state re-throws and tears down the dialog.
      .catch((error) => {
        setLoadError(error)
        return undefined
      }),
  )

  const showError = createMemo(() => Boolean(loadError()))

  const options = createMemo<DialogSelectOption<string>[]>(() => {
    if (showError()) return []
    const list = tracks() ?? []
    const maxWidth = Math.max(0, ...list.map((s) => s.name.length))
    return list.map((track) => ({
      title: track.name.padEnd(maxWidth),
      description: track.description?.replace(/\s+/g, " ").trim(),
      value: track.id,
      onSelect: () => {
        props.onSelect(track.id)
        dialog.clear()
      },
    }))
  })

  return (
    <DialogSelect
      title="Tracks"
      options={options()}
      renderFilter={!showError() && !tracks.loading}
      locked={showError() || tracks.loading}
      emptyView={
        <Switch
          fallback={
            <box paddingLeft={DIALOG_LIST_INSET} paddingRight={DIALOG_LIST_INSET}>
              <text fg={theme.text.muted}>No tracks available</text>
            </box>
          }
        >
          <Match when={showError()}>
            <box paddingLeft={DIALOG_LIST_INSET} paddingRight={DIALOG_LIST_INSET}>
              <text fg={theme.text.feedback.error.base} attributes={TextAttributes.BOLD}>
                Could not load tracks
              </text>
              <text fg={theme.text.muted}>{errorMessage(loadError())}</text>
              <text fg={theme.text.muted}>Close and reopen Tracks to try again.</text>
            </box>
          </Match>
          <Match when={tracks.loading}>
            <box paddingLeft={DIALOG_LIST_INSET} paddingRight={DIALOG_LIST_INSET}>
              <text fg={theme.text.muted}>Loading tracks…</text>
            </box>
          </Match>
        </Switch>
      }
      noMatchView={
        <box paddingLeft={DIALOG_LIST_INSET} paddingRight={DIALOG_LIST_INSET}>
          <text fg={theme.text.muted}>No tracks found</text>
        </box>
      }
    />
  )
}
