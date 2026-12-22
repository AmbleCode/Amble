import { useCallback, useLayoutEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import {
  ModelBrowser,
  ModelBrowserNoProviders,
  ModelBrowserRow,
  ModelProviderGlyph,
} from "@/components/model-browser";
import { Button } from "@/components/ui/button";
import { resolveModelBrowserScrolling } from "@/components/model-browser-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative } from "@/constants/platform";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { hasNoUsableEntry, type PageDestination } from "./entries";
import type { ModelPickerPages } from "./use-model-picker-pages";

const ThemedChevronRight = withUnistyles(ChevronRight);
const foregroundMutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/**
 * One entry's own pages: the connection list, automatic switching, a connection's models or Amble
 * Routing. Back from the first page is the frame's, through `leave`.
 */
export function ModelPickerPageBody({
  pages,
  entryId,
  leave,
  showProfiles = false,
}: {
  pages: ModelPickerPages;
  entryId: string;
  leave?: () => void;
  /** Profiles have their own place in the frames; a picker without one lists them here. */
  showProfiles?: boolean;
}) {
  const isCompact = useIsCompactFormFactor();
  const { source, actions, open, showing, back } = pages;
  const shown = showing(entryId);
  useLayoutEffect(() => {
    if (!shown) open(entryId);
  }, [entryId, open, shown]);
  const showAll = useCallback(() => {
    if (!back(entryId)) leave?.();
  }, [back, entryId, leave]);
  const state = useMemo(() => ({ ...source.browser, showAll }), [showAll, source.browser]);
  if (!shown) return null;
  // With every agent off, the unusable Routing entry is all there is and the empty state never
  // shows, so its page offers Add connection too.
  const onlyUnusableRouting =
    entryId === LYRE_ROUTING_PROVIDER_ID && hasNoUsableEntry(pages.entries);
  return (
    <View style={styles.page} testID="model-picker-page">
      <ModelBrowser
        state={state}
        onSelect={actions.onSelect}
        autoKeyFailover={source.autoKeyFailover}
        onAutoKeyFailoverChange={source.onAutoKeyFailoverChange}
        keyOrder={source.keyOrder}
        keySelection={source.keySelection}
        keyOrderScope={source.keyOrderScope}
        onKeyOrderChange={source.onKeyOrderChange}
        onKeySelectionChange={source.onKeySelectionChange}
        onCreateConnection={source.onCreateConnection}
        onApplyProfile={actions.onApplyProfile}
        onEditProfiles={actions.onEditProfiles}
        onCreateProfile={actions.onCreateProfile}
        onEditProfile={actions.onEditProfile}
        onRetryProvider={actions.onRetryProvider}
        isRetryingProvider={actions.isRetryingProvider}
        showProfilesSection={showProfiles}
        scrolling={resolveModelBrowserScrolling({ isNative, isCompact })}
      />
      {onlyUnusableRouting && source.onCreateConnection ? (
        <View style={styles.footer}>
          <AddConnectionButton onPress={source.onCreateConnection} />
        </View>
      ) : null}
    </View>
  );
}

function AddConnectionButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="outline"
      size="sm"
      leftIcon={Plus}
      onPress={onPress}
      testID="model-picker-add-connection"
    >
      {t("modelSelector.addConnection")}
    </Button>
  );
}

/**
 * No providers to pick from: the empty message, with Add connection when this person may add one.
 * It opens the same add-connection flow as the picker's own entry.
 */
export function ModelPickerNoProviders({ onAddConnection }: { onAddConnection?: () => void }) {
  return (
    <View style={styles.empty} testID="model-picker-no-providers">
      <ModelBrowserNoProviders />
      {onAddConnection ? <AddConnectionButton onPress={onAddConnection} /> : null}
    </View>
  );
}

/** The picker's content, or the empty state with Add connection while there are no providers. */
export function ModelPickerProvidersOr({
  pages,
  hidden,
  count,
  children,
}: {
  pages?: ModelPickerPages;
  /** A search shows its own results instead. */
  hidden: boolean;
  count: number;
  children: ReactNode;
}) {
  if (!pages || hidden || count > 0) return children;
  return <ModelPickerNoProviders onAddConnection={pages.source.onCreateConnection} />;
}

export function ModelPickerEntryDetail({ text }: { text: string }) {
  return (
    <Text style={styles.detail} numberOfLines={1}>
      {text}
    </Text>
  );
}

/** A group's row in the compact accordion: it opens a page instead of unfolding. */
export function ModelPickerEntryRow({
  entryId,
  label,
  pages,
  serverId,
  onOpen,
}: {
  entryId: string;
  label: string;
  pages: ModelPickerPages;
  serverId: string | null;
  onOpen: (entryId: string) => void;
}) {
  const provider = pages.entries.find((item) => item.id === entryId);
  const handlePress = useCallback(() => onOpen(entryId), [entryId, onOpen]);
  const detail = pages.detail(entryId);
  const leadingSlot = useMemo(
    () => (
      <ModelProviderGlyph
        provider={provider?.iconProvider ?? entryId}
        serverId={provider?.iconServerId ?? serverId}
        sourceServerId={provider?.iconSourceServerId}
        size={ICON_SIZE.sm}
      />
    ),
    [entryId, provider, serverId],
  );
  const trailingSlot = useMemo(
    () => (
      <View style={styles.trailing}>
        {detail ? <ModelPickerEntryDetail text={detail} /> : null}
        <ThemedChevronRight size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
      </View>
    ),
    [detail],
  );
  return (
    <ModelBrowserRow
      label={label}
      leadingSlot={leadingSlot}
      trailingSlot={trailingSlot}
      tone="drillDown"
      spacing="provider"
      onPress={handlePress}
      testID={`model-provider-${entryId}`}
    />
  );
}

function MatchRow({
  match,
  pages,
  serverId,
  onOpen,
}: {
  match: PageDestination;
  pages: ModelPickerPages;
  serverId: string | null;
  onOpen: (destination: PageDestination) => void;
}) {
  const provider = pages.searchProviders.find((item) => item.id === match.id);
  const handlePress = useCallback(() => onOpen(match), [match, onOpen]);
  const leadingSlot = useMemo(
    () => (
      <ModelProviderGlyph
        provider={provider?.iconProvider ?? match.id.replace(/^direct-key-source:/, "")}
        serverId={provider?.iconServerId ?? serverId}
        sourceServerId={provider?.iconSourceServerId}
        size={ICON_SIZE.sm}
      />
    ),
    [match.id, provider, serverId],
  );
  return (
    <ModelBrowserRow
      label={match.label}
      leadingSlot={leadingSlot}
      spacing="provider"
      onPress={handlePress}
      testID={`model-connection-match-${match.id}`}
    />
  );
}

/**
 * A search typed on a group's first page ranks every model, with the group's matching connections
 * listed above the results.
 */
export function ModelPickerSearchColumn({
  pages,
  entryId,
  query,
  serverId,
  onOpen,
  children,
}: {
  pages: ModelPickerPages;
  entryId: string;
  query: string;
  serverId: string | null;
  onOpen: (destination: PageDestination) => void;
  children: ReactNode;
}) {
  const matches = pages.connectionMatches(entryId, query);
  return (
    <View style={styles.page}>
      {matches.length > 0 ? (
        <View style={styles.matches} testID="model-connection-matches">
          {matches.map((match) => (
            <MatchRow
              key={match.id}
              match={match}
              pages={pages}
              serverId={serverId}
              onOpen={onOpen}
            />
          ))}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: { flex: 1, minWidth: 0, minHeight: 0 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    paddingBottom: theme.spacing[4],
  },
  footer: { flexShrink: 0, alignItems: "center", paddingVertical: theme.spacing[3] },
  trailing: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  detail: { flexShrink: 1, fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  matches: { flexShrink: 0, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
}));
