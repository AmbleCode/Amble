import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { GitToolsQuerySchema } from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export interface GitReplayPreviewQuery {
  upstream: string;
  onto?: string;
  limit?: number;
}
export function GitReplayPreviewSheet({
  visible,
  pending,
  available,
  notice,
  onClose,
  onPreview,
}: {
  visible: boolean;
  pending: boolean;
  available: boolean;
  notice: string | null;
  onClose: () => void;
  onPreview: (query: GitReplayPreviewQuery) => void;
}) {
  const copy = useGitToolsCopy();
  const [upstream, setUpstream] = useState("");
  const [onto, setOnto] = useState("");
  const [error, setError] = useState<string | null>(
    "Choose the upstream boundary before reviewing commits.",
  );
  const upstreamInput = useRef<EditingTextInputHandle>(null);
  const ontoInput = useRef<EditingTextInputHandle>(null);
  const editUpstream = useCallback((value: string) => {
    setUpstream(value);
    setError(value ? null : "Choose the upstream boundary before reviewing commits.");
  }, []);
  const preview = useCallback(() => {
    const exactUpstream = upstreamInput.current?.getText() ?? upstream;
    const exactOnto = ontoInput.current?.getText() ?? onto;
    setUpstream(exactUpstream);
    setOnto(exactOnto);
    const query = {
      upstream: exactUpstream,
      ...(exactOnto ? { onto: exactOnto } : {}),
      limit: 200,
    };
    if (!GitToolsQuerySchema.safeParse({ kind: "replayPreview", ...query }).success) {
      setError("Enter valid Git references before reviewing commits.");
      return;
    }
    setError(null);
    if (available && !pending) onPreview(query);
  }, [upstream, onto, onPreview, available, pending]);
  const header = useMemo(() => ({ title: copy("Rewrite commits onto…") }), [copy]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {error || notice ? (
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {copy(error ?? notice ?? "")}
          </Text>
        ) : null}
        {!available ? (
          <Text style={styles.muted}>
            {copy("Connect and refresh the repository before continuing.")}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button variant="ghost" onPress={onClose} disabled={pending}>
            {copy("Cancel")}
          </Button>
          <Button onPress={preview} disabled={!available || pending || !upstream} loading={pending}>
            {copy("Review commits")}
          </Button>
        </View>
      </View>
    ),
    [copy, error, notice, available, onClose, pending, preview, upstream],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="git-replay-preview-sheet"
    >
      <View style={styles.stack}>
        <Field label={copy("Upstream boundary")}>
          <FormTextInput
            ref={upstreamInput}
            initialValue={upstream}
            onChangeText={editUpstream}
            editable={!pending}
            accessibilityLabel={copy("Upstream boundary")}
          />
        </Field>
        <Field label={copy("Onto reference (optional)")}>
          <FormTextInput
            ref={ontoInput}
            initialValue={onto}
            onChangeText={setOnto}
            editable={!pending}
            accessibilityLabel={copy("Onto reference (optional)")}
          />
        </Field>
        <Text style={styles.muted}>
          {copy("Review a complete linear range. Preview does not rewrite commits or files.")}
        </Text>
      </View>
    </AdaptiveModalSheet>
  );
}
