import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxItem,
  type ComboboxOption,
  type ComboboxProps,
} from "@/components/ui/combobox";
import { ToolbarLabelSelectTrigger } from "@/components/ui/toolbar-label-trigger";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useFetchInfiniteQuery } from "@/data/query";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { reviewBaseLabel, reviewBaseRows } from "./model";
import { REVIEW_BASE_COPY, type ReviewBaseCopyKey } from "./text";

const DEFAULT_OPTION = "workspace-base";

export interface ReviewBaseSelectorProps {
  serverId: string;
  workspaceId?: string;
  selected: string | null;
  defaultBaseRef?: string;
  supported: boolean;
  hydrated: boolean;
  storageError: boolean;
  enabled: boolean;
  onSelect: (ref: string | null) => void;
}

export function ReviewBaseSelector(props: ReviewBaseSelectorProps) {
  const { t } = useTranslation();
  const copy = useCallback(
    (key: ReviewBaseCopyKey, values?: Record<string, string>) =>
      t(`workspaceChrome.workspace.git.reviewBase.${key}`, {
        defaultValue: REVIEW_BASE_COPY[key],
        ...values,
      }),
    [t],
  );
  const active = useRetainedPanelActive();
  const client = useHostRuntimeClient(props.serverId);
  const connected = useHostRuntimeIsConnected(props.serverId);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const refsSupported = useSessionStore((state) => {
    const features = state.sessions[props.serverId]?.serverInfo?.features;
    return features?.gitTools === true && features.gitToolsRefsDetails === true;
  });
  const authorityKey = useSessionStore((state) =>
    JSON.stringify(state.sessions[props.serverId]?.serverInfo?.permissions?.slice().sort() ?? null),
  );
  const workspaceSource = useSessionStore((state) => {
    const session = state.sessions[props.serverId];
    const workspace = props.workspaceId ? session?.workspaces.get(props.workspaceId) : undefined;
    const permissions = session?.serverInfo?.permissions;
    if (
      !workspace?.workspaceDirectory ||
      workspace.archivingAt ||
      (workspace.projectId && !session?.projects.has(workspace.projectId)) ||
      (permissions &&
        (!permissions.includes("workspace.read") || !permissions.includes("workspace.write")))
    )
      return null;
    return JSON.stringify([
      workspace.projectId,
      workspace.workspaceDirectory,
      workspace.projectRootPath,
    ]);
  });
  const supported = props.supported && refsSupported && Boolean(props.workspaceId);
  const visible = open && active && props.enabled;
  const readable = visible && connected && supported && Boolean(workspaceSource) && Boolean(client);
  const queryKey = useMemo(
    () =>
      ["reviewBaseRefs", props.serverId, props.workspaceId, workspaceSource, authorityKey] as const,
    [props.serverId, props.workspaceId, workspaceSource, authorityKey],
  );
  const query = useFetchInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      if (!client || !props.workspaceId || !readable) throw new Error("REVIEW_BASE_UNAVAILABLE");
      const result = await client.workspaceGitToolsRefsDetails(props.workspaceId, {
        limit: 100,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
      signal.throwIfAborted();
      if (result.workspaceId !== props.workspaceId) throw new Error("REVIEW_BASE_SCOPE_CHANGED");
      return result;
    },
    getNextPageParam: (page) => page.nextCursor,
    enabled: readable,
    retry: false,
    staleTimeMs: 15_000,
  });
  useEffect(() => {
    if (!active || !props.enabled || !connected) setOpen(false);
  }, [active, props.enabled, connected]);
  useEffect(() => {
    if (!readable) void queryClient.cancelQueries({ queryKey, exact: true });
    return () => {
      // The SDK request can finish, but its retired response cannot populate this query.
      if (readable) void queryClient.cancelQueries({ queryKey, exact: true });
    };
  }, [queryClient, queryKey, readable]);
  const pages = readable ? (query.data?.pages ?? []) : [];
  const rows = reviewBaseRows(pages);
  const mixedObservation = pages.some((page) => page.refsToken !== pages[0]!.refsToken);
  const options = useMemo<ComboboxOption[]>(
    () => [
      { id: DEFAULT_OPTION, label: copy("workspace"), description: props.defaultBaseRef },
      ...rows.map((row) => ({
        id: row.ref,
        label: reviewBaseLabel(row.ref),
        description: `${copy(row.kind === "local" ? "local" : "remote")} · ${row.ref}`,
      })),
    ],
    [copy, props.defaultBaseRef, rows],
  );
  const onSelect = props.onSelect;
  const select = useCallback(
    (ref: string) => {
      if (ref === DEFAULT_OPTION) onSelect(null);
      else if (
        readable &&
        !query.isFetching &&
        !query.isError &&
        rows.some((row) => row.ref === ref)
      ) {
        onSelect(ref);
      }
    },
    [onSelect, readable, query.isFetching, query.isError, rows],
  );
  // The host can report the workspace base as a full ref; the toolbar names the branch.
  const defaultLabel = props.defaultBaseRef
    ? reviewBaseLabel(props.defaultBaseRef)
    : copy("workspace");
  const label = props.selected ? reviewBaseLabel(props.selected) : defaultLabel;
  const unavailable = !connected
    ? "offline"
    : !supported
      ? "unsupported"
      : !workspaceSource
        ? "denied"
        : null;
  const renderOption = useCallback<NonNullable<ComboboxProps["renderOption"]>>(
    ({ option, selected, active: optionActive, onPress }) => (
      <ComboboxItem
        label={option.label}
        description={option.description}
        selected={selected}
        active={optionActive}
        onPress={onPress}
        disabled={option.id !== DEFAULT_OPTION && (!readable || query.isFetching || query.isError)}
        accessibilityLabel={option.id === DEFAULT_OPTION ? copy("workspace") : option.id}
        testID={`review-base-option-${option.id}`}
      />
    ),
    [copy, readable, query.isFetching, query.isError],
  );
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Text style={styles.muted}>
          {unavailable
            ? copy(unavailable)
            : query.isError || mixedObservation
              ? copy("failed")
              : query.isFetching
                ? copy("loading")
                : copy("coverage")}
        </Text>
        {readable && (query.isError || mixedObservation) ? (
          <Button
            size="sm"
            variant="outline"
            onPress={() => {
              void query.refetch();
            }}
          >
            {copy("retry")}
          </Button>
        ) : null}
        {readable && query.hasNextPage && !query.isError && !mixedObservation ? (
          <Button
            size="sm"
            variant="outline"
            disabled={query.isFetching}
            onPress={() => {
              void query.fetchNextPage();
            }}
          >
            {copy("loadMore")}
          </Button>
        ) : null}
      </View>
    ),
    [unavailable, copy, query, mixedObservation, readable],
  );
  return (
    <View style={styles.root} testID="review-base-control">
      <View ref={anchorRef} collapsable={false} style={styles.anchor}>
        <ToolbarLabelSelectTrigger
          label={copy("trigger", { base: label })}
          accessibilityLabel={copy("trigger", {
            base: props.selected ?? defaultLabel,
          })}
          accessibilityRole="button"
          testID="review-base-trigger"
          open={visible}
          disabled={!props.enabled || !active || !props.hydrated}
          onPress={() => setOpen(true)}
        />
        <Combobox
          anchorRef={anchorRef}
          options={unavailable || query.isError || mixedObservation ? options.slice(0, 1) : options}
          value={props.selected ?? DEFAULT_OPTION}
          onSelect={select}
          renderOption={renderOption}
          open={visible}
          onOpenChange={setOpen}
          searchable
          allowCustomValue={false}
          title={copy("title")}
          searchPlaceholder={copy("search")}
          emptyText={copy("empty")}
          desktopMinWidth={280}
          desktopPlacement="bottom-start"
          desktopPreventInitialFlash
          footer={footer}
        />
      </View>
      {props.storageError ? (
        <Text style={styles.muted} accessibilityRole="alert">
          {copy("storage")}
        </Text>
      ) : null}
      {props.selected && !props.supported ? (
        <View style={styles.footer}>
          <Text style={styles.muted}>{copy("unavailable")}</Text>
          <Button size="sm" variant="outline" onPress={() => props.onSelect(null)}>
            {copy("reset")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { minWidth: 0, flexShrink: 1 },
  anchor: { minWidth: 0, flexShrink: 1 },
  footer: { padding: theme.spacing[2], gap: theme.spacing[2] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
