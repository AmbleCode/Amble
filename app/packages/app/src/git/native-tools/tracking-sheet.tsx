import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import type { GitToolsOperation, GitToolsRefsDetails } from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import type { GitToolsGuard } from "./model";
import {
  isGitTrackingTarget,
  type GitRefSelection,
  type GitTrackingProblem,
} from "./refs-selection";
import { openGitTrackingForm } from "./tracking-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export interface GitTrackingRequest {
  page: GitToolsRefsDetails;
  branch: GitRefSelection;
  snapshot: GitToolsGuard;
}
export function GitTrackingSheet({
  request,
  page,
  visible,
  enabled,
  check,
  execute,
  notice,
  onClose,
  previous,
  next,
  canPrevious,
  canNext,
}: {
  request: GitTrackingRequest;
  page: GitToolsRefsDetails;
  visible: boolean;
  enabled: boolean;
  check: () => boolean;
  execute: (operation: GitToolsOperation, snapshot: GitToolsGuard) => Promise<boolean>;
  notice?: string | null;
  onClose: () => void;
  previous: () => void;
  next: () => void;
  canPrevious: boolean;
  canNext: boolean;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [form] = useState(() =>
    openGitTrackingForm(request.branch.sourceKey, request.page, request.branch),
  );
  useEffect(() => () => form.close(), [form]);
  useEffect(() => form.applyPage(page), [form, page]);
  const state = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const sent = useRef(false);
  const options = useMemo(
    () =>
      page.rows
        .filter((row) => isGitTrackingTarget(row) && row.ref !== request.branch.ref)
        .map((row) => ({ id: row.ref, value: row.ref, label: row.ref })),
    [page.rows, request.branch.ref],
  );
  const display = useMemo(
    () => (state.selectedRef ? { label: state.selectedRef } : null),
    [state.selectedRef],
  );
  const select = useCallback((id: string) => form.selectUpstream(id), [form]);
  const clear = useCallback((value: boolean) => form.setClear(value), [form]);
  const dismiss = useCallback(() => {
    if (!pending) onClose();
  }, [pending, onClose]);
  const submit = useCallback(async () => {
    const current = form.getState();
    if (sent.current || pending || attempted || !enabled || !check() || !current.operation) return;
    sent.current = true;
    setAttempted(true);
    setPending(true);
    try {
      if (await execute(current.operation, request.snapshot)) onClose();
    } finally {
      setPending(false);
    }
  }, [form, pending, attempted, enabled, check, execute, request.snapshot, onClose]);
  const unavailable = !enabled || !check();
  const reason = state.problem ? copy(trackingProblemLabel(state.problem)) : null;
  const failure = trackingNotice(notice, copy);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {failure ? (
          <Text style={styles.muted} accessibilityRole="alert">
            {failure}
          </Text>
        ) : null}
        {reason ? (
          <Text style={styles.muted} accessibilityRole="alert">
            {reason}
          </Text>
        ) : null}
        {unavailable && !pending ? (
          <Text style={styles.muted}>
            {copy("Connect and refresh the repository before continuing.")}
          </Text>
        ) : null}
        {attempted && !pending ? (
          <Text style={styles.muted}>
            {copy("Inspect fresh reference details before trying this tracking change again.")}
          </Text>
        ) : null}
        <Button variant="ghost" size={size} onPress={dismiss} disabled={pending}>
          {copy("Cancel")}
        </Button>
        <Button
          size={size}
          onPress={submit}
          loading={pending}
          disabled={unavailable || pending || attempted || !state.operation}
          testID="git-tracking-submit"
        >
          {copy(state.clear ? "Remove upstream" : "Set upstream")}
        </Button>
      </View>
    ),
    [
      reason,
      failure,
      unavailable,
      attempted,
      pending,
      copy,
      size,
      dismiss,
      submit,
      state.operation,
      state.clear,
    ],
  );
  const header = useMemo(() => ({ title: copy("Configure upstream") }), [copy]);
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={dismiss}
      header={header}
      footer={footer}
      testID="git-tracking-sheet"
    >
      <View style={styles.stack}>
        <Text style={styles.name}>{request.branch.ref}</Text>
        <Text style={styles.mono}>{request.branch.oid.slice(0, 7)}</Text>
        <Text style={styles.muted}>
          {copy(
            "Change this local branch's upstream configuration. This does not fetch, push, or change working files.",
          )}
        </Text>
        <View style={styles.header}>
          <Switch
            value={state.clear}
            onValueChange={clear}
            disabled={pending || attempted}
            accessibilityLabel={copy("Remove upstream")}
          />
          <Text style={styles.text}>{copy("Remove upstream")}</Text>
        </View>
        {!state.clear ? (
          <>
            <SelectField
              label={copy("Upstream branch")}
              title={copy("Upstream branch")}
              compactMode={isWeb ? "popover" : "sheet"}
              value={state.selectedRef}
              selectedDisplay={display}
              options={options}
              onChange={select}
              placeholder={copy("Select an upstream from this page")}
              emptyText={copy("No eligible upstreams on this page.")}
              size={size}
              disabled={pending || attempted}
            />
            <Text style={styles.muted}>
              {copy(
                "Choose from the current reference page. Paging preserves your selected upstream.",
              )}
            </Text>
            <View style={styles.header}>
              <Button
                variant="ghost"
                size={size}
                onPress={previous}
                disabled={!canPrevious || pending}
              >
                {copy("Previous page")}
              </Button>
              <Button variant="outline" size={size} onPress={next} disabled={!canNext || pending}>
                {copy("Next page")}
              </Button>
            </View>
          </>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function trackingNotice(
  notice: string | null | undefined,
  copy: ReturnType<typeof useGitToolsCopy>,
) {
  if (!notice) return null;
  if (notice.startsWith("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED:"))
    return `GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED: ${copy("Inspect fresh reference details before trying this tracking change again.")}`;
  return copy(notice);
}

function trackingProblemLabel(problem: GitTrackingProblem) {
  const labels = {
    "stale-selection": "Reference details changed. Refresh and review this tracking change again.",
    "local-branch-required": "Choose a local branch to configure tracking.",
    "upstream-required": "Choose an upstream branch from the reference list.",
    "invalid-upstream": "Choose a different commit-valued local or remote branch.",
    "no-upstream": "This branch has no upstream to remove.",
  };
  return labels[problem];
}
