import { useRpc, type PluginWorkspacePanelProps } from "@amble/plugin/client";
import { ScrollView, Modal, copyText } from "@amble/plugin/client/react-native";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import {
  discardReview,
  previewLink,
  readShelf,
  removeExcerpt,
  saveReview,
  type Excerpt,
} from "../shared/actions";
import { readTime } from "../shared/presentation";
import { retainedModel } from "./model";
import { ReadView } from "./read-view";
import { SavedView } from "./saved-view";
import { Action, useStyles } from "./ui";

// This extension renders the workspace panel inline inside its screen, so the host's
// panel params, tab revision and tab handle are absent; the panel uses none of them.
type InlineContextPanelProps = Omit<PluginWorkspacePanelProps, "params" | "revision" | "tab">;

export function ContextPanel(props: InlineContextPanelProps) {
  return <ContextView key={JSON.stringify([props.host.id, props.workspaceId])} {...props} />;
}

function ContextView({ theme, layout, host, workspaceId }: InlineContextPanelProps) {
  const s = useStyles(theme, layout.compact);
  const chipStyle = useMemo(() => [s.muted, s.badge], [s]);
  const [model] = useState(() => retainedModel(host.id, workspaceId));
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const list = useRpc(readShelf);
  const preview = useRpc(previewLink);
  const save = useRpc(saveReview);
  const remove = useRpc(removeExcerpt);
  const discard = useRpc(discardReview);
  const port = useMemo(
    () => ({
      list: () => list({ workspaceId }),
      preview: (url: string) => preview({ workspaceId, url }),
      save: (id: string) => save({ workspaceId, id }),
      remove: (id: string) => remove({ workspaceId, id }),
      discard: (id: string) => discard({ workspaceId, id }),
    }),
    [list, preview, save, remove, discard, workspaceId],
  );
  useEffect(() => model.connect(port), [model, port]);
  const [width, setWidth] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<Excerpt | null>(null);
  const busy = Boolean(state.busy);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const showSaved = useCallback(() => model.tab("saved"), [model]);
  const showRead = useCallback(() => model.tab("read"), [model]);
  const keepExcerpt = useCallback(() => setDeleteTarget(null), []);
  const modalChange = useCallback((open: boolean) => {
    if (!open) setDeleteTarget(null);
  }, []);
  const deleteExcerpt = useCallback(() => {
    if (deleteTarget) void model.remove(deleteTarget.id);
    setDeleteTarget(null);
  }, [model, deleteTarget]);
  const copy = useCallback(
    async (text: string, label: string) => {
      try {
        await copyText(text);
        model.notice(`${label} copied.`);
      } catch {
        model.notice(
          "CONTEXT_COPY_FAILED: Copy is unavailable. Select the text to copy it on this device.",
        );
      }
    },
    [model],
  );
  return (
    <View style={s.root} onLayout={onLayout}>
      <ScrollView style={s.root} contentContainerStyle={s.content}>
        <View style={s.row}>
          <View style={s.fill}>
            <Text accessibilityRole="header" style={s.title}>
              Context
            </Text>
            <View style={s.row}>
              <Text style={chipStyle}>{host.label}</Text>
              <Text style={chipStyle}>{state.shelf?.workspaceName ?? "Selected workspace"}</Text>
            </View>
          </View>
          <Action s={s} disabled={state.loading || busy} onPress={model.refresh}>
            Refresh
          </Action>
        </View>
        <View style={s.tabs}>
          <Action s={s} quiet selected={state.tab === "saved"} onPress={showSaved}>
            Saved{state.shelf ? ` (${state.shelf.items.length})` : ""}
          </Action>
          <Action s={s} quiet selected={state.tab === "read"} onPress={showRead}>
            Read a link
          </Action>
        </View>
        {state.loading ? (
          <Text accessibilityLiveRegion="polite" style={s.muted}>
            Loading context from {host.label}…
          </Text>
        ) : null}
        {state.error ? (
          <View accessibilityRole="alert" style={s.card}>
            <Text style={s.error}>{state.error}</Text>
            {state.shelf && state.loadedAt ? (
              <Text style={s.muted}>
                Showing the last collection loaded from {host.label} at {readTime(state.loadedAt)}.
              </Text>
            ) : null}
          </View>
        ) : null}
        {state.notice ? (
          <Text accessibilityLiveRegion="polite" style={s.muted}>
            {state.notice}
          </Text>
        ) : null}
        {state.tab === "read" ? (
          <ReadView
            state={state}
            model={model}
            s={s}
            theme={theme}
            hostLabel={host.label}
            onCopy={copy}
          />
        ) : (
          <SavedView
            state={state}
            model={model}
            s={s}
            theme={theme}
            hostLabel={host.label}
            compact={layout.compact}
            width={width}
            onCopy={copy}
            onDelete={setDeleteTarget}
          />
        )}
        <Text style={s.muted}>
          Attach a saved excerpt from the conversation&apos;s attachment menu → Saved context.
          Selecting it adds an attachment; sending stays with the composer.
        </Text>
      </ScrollView>
      {state.tab === "read" && state.review ? (
        <View style={s.footer}>
          <Action s={s} primary disabled={busy} onPress={model.save}>
            {state.busy === "save" ? "Saving…" : "Save to workspace"}
          </Action>
          <Action s={s} disabled={busy} onPress={model.discard}>
            Discard review
          </Action>
        </View>
      ) : null}
      <Modal title="Delete saved context?" open={Boolean(deleteTarget)} onOpenChange={modalChange}>
        <Modal.Content>
          <Text style={s.text}>{deleteTarget?.document.title}</Text>
          <Text style={s.muted}>
            Conversations that already include this excerpt keep their copy. The original source is
            unchanged.
          </Text>
          <View style={s.row}>
            <Action s={s} onPress={keepExcerpt}>
              Keep excerpt
            </Action>
            <Action s={s} disabled={busy} onPress={deleteExcerpt}>
              Delete saved excerpt
            </Action>
          </View>
        </Modal.Content>
      </Modal>
    </View>
  );
}
