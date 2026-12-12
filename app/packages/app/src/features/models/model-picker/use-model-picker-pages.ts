import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AutomaticKeySelection } from "@getpaseo/protocol/automatic-key-selection";
import type { AgentProfile, AgentProfileSeed } from "@/agent-profiles";
import type { SheetHeader } from "@/components/adaptive-modal-sheet";
import type { ModelBrowserState } from "@/components/model-browser";
import {
  automaticKeySource,
  providerConnectionSource,
  useConnectionModelSelect,
} from "@/features/connections/direct-provider-connections";
import type { KeyboardInputEvent } from "@/keyboard";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { connectionUsageLabel } from "@/usage/connection-usage";
import {
  buildPickerEntries,
  findConnectionMatches,
  findEntryId,
  isPageEntryId,
  resolvePageDepth,
  resolveParentPage,
  type PageDestination,
} from "./entries";

const NO_KEY_ORDER: string[] = [];
/** A page holds a connection list or the key order, so a lone one gets the two-pane height. */
const PAGE_HEIGHT = 392;

/** Automatic switching and connection controls, as the composer hands them to a picker. */
export interface ModelPickerSwitching {
  autoKeyFailover?: boolean;
  onAutoKeyFailoverChange?: (enabled: boolean) => void | Promise<void>;
  keyOrder?: string[];
  keySelection?: AutomaticKeySelection | null;
  keyOrderScope?: "conversation" | "device";
  onKeyOrderChange?: (ids: string[]) => void | Promise<void>;
  onKeySelectionChange?: (source: string, ids: string[]) => void | Promise<void>;
  onCreateConnection?: () => void;
}

/** The picker's browser state with the switching controls that go with it. */
export interface ModelPickerSource extends ModelPickerSwitching {
  browser: ModelBrowserState;
}

export interface ModelPickerPageActions {
  /** Applies a resolved pick: the real connection and its model. */
  onSelect: (provider: string, modelId: string) => void;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  onRetryProvider?: (provider: string) => void;
  isRetryingProvider?: boolean;
}

export interface ModelPickerPages {
  source: ModelPickerSource;
  actions: ModelPickerPageActions;
  /** What the rail and accordion list. */
  entries: ProviderSelectorProvider[];
  /** What a search across everything ranks: connections and automatic entries included. */
  searchProviders: ProviderSelectorProvider[];
  /** The provider a flat list marks as selected: the automatic entry while switching. */
  selectedProvider: string;
  selectedEntryId: string | null;
  isPage: (entryId: string) => boolean;
  /** Counts for a group, or the host's own status for a provider that cannot run. */
  detail: (entryId: string) => string | undefined;
  /** A pick from a flat list, which turns switching on or off first. */
  select: (provider: string, modelId: string) => void;
  /** Show an entry's first page. */
  open: (entryId: string) => void;
  /** Show the page holding the current selection. */
  openSelected: () => void;
  openDestination: (destination: PageDestination) => void;
  nested: (entryId: string) => boolean;
  /** Whether the browser shows this entry at all. */
  showing: (entryId: string) => boolean;
  /** One step up inside the entry; false when it already shows the first page. */
  back: (entryId: string) => boolean;
  header: (entryId: string, leave?: () => void) => SheetHeader;
  handleKey: (event: KeyboardInputEvent) => boolean;
  connectionMatches: (entryId: string, query: string) => PageDestination[];
  height: (entries: readonly ProviderSelectorProvider[]) => number | undefined;
}

export function useModelPickerPages(
  source: ModelPickerSource,
  actions: ModelPickerPageActions,
): ModelPickerPages {
  const { t } = useTranslation();
  const { browser } = source;
  const { providers, view, selectedProvider } = browser;
  const autoKeyFailover = source.autoKeyFailover ?? false;
  const keyOrder = source.keyOrder ?? browser.keyOrder ?? NO_KEY_ORDER;
  // A host that switches across API keys and accounts has already resolved the selection.
  const keySelection =
    browser.includeApiKeys || source.keySelection === undefined
      ? browser.keySelection
      : source.keySelection;
  const notCheckedReason = t("providerSelection.notCheckedReason");
  const { entries, details } = useMemo(
    () =>
      buildPickerEntries(providers, notCheckedReason, (usage) =>
        connectionUsageLabel(usage, Date.now(), t),
      ),
    [notCheckedReason, providers, t],
  );
  const effectiveProvider = useMemo(() => {
    if (!autoKeyFailover) return selectedProvider;
    const selected = providers.find((entry) => entry.id === selectedProvider);
    const selectedSource = selected ? providerConnectionSource(selected) : undefined;
    if (!selectedSource) return selectedProvider;
    return (
      providers.find((entry) => automaticKeySource(entry.id) === selectedSource)?.id ??
      selectedProvider
    );
  }, [autoKeyFailover, providers, selectedProvider]);
  const selectedEntryId = useMemo(
    () => findEntryId(entries, providers, selectedProvider),
    [entries, providers, selectedProvider],
  );
  const select = useConnectionModelSelect({
    providers,
    autoKeyFailover,
    keyOrder,
    keySelection,
    keyOrderScope: source.keyOrderScope,
    selectedProvider,
    onAutoKeyFailoverChange: source.onAutoKeyFailoverChange,
    onKeySelectionChange: source.onKeySelectionChange,
    onSelect: actions.onSelect,
  });
  const detail = useCallback(
    (entryId: string) => {
      const entry = details.get(entryId);
      if (!entry) return undefined;
      if (entry.kind === "status") return entry.text;
      if (entry.kind === "keys") {
        return t(entry.count === 1 ? "modelSelector.keyCount" : "modelSelector.keyCountPlural", {
          count: entry.count,
        });
      }
      return t(
        entry.count === 1 ? "modelSelector.connectionCount" : "modelSelector.connectionCountPlural",
        { count: entry.count },
      );
    },
    [details, t],
  );

  const { drillDown, prepareToOpen } = browser;
  const open = useCallback(
    (entryId: string) => {
      const entry = entries.find((item) => item.id === entryId);
      if (entry) drillDown(entry.id, entry.label);
    },
    [drillDown, entries],
  );
  const openDestination = useCallback(
    (destination: PageDestination) => drillDown(destination.id, destination.label),
    [drillDown],
  );
  const nested = useCallback(
    (entryId: string) => resolvePageDepth(entryId, view, providers) === "nested",
    [providers, view],
  );
  const showing = useCallback(
    (entryId: string) => resolvePageDepth(entryId, view, providers) !== "outside",
    [providers, view],
  );
  const back = useCallback(
    (entryId: string) => {
      const entry = entries.find((item) => item.id === entryId);
      if (!entry || resolvePageDepth(entryId, view, providers) !== "nested") return false;
      openDestination(resolveParentPage(entry, view, providers));
      return true;
    },
    [entries, openDestination, providers, view],
  );
  const browserHeader = browser.header;
  const header = useCallback(
    (entryId: string, leave?: () => void): SheetHeader => {
      const up = resolvePageDepth(entryId, view, providers) === "nested";
      const onBack = up ? () => void back(entryId) : leave;
      return { ...browserHeader, back: onBack ? { onPress: onBack } : undefined };
    },
    [back, browserHeader, providers, view],
  );
  const { keyboard } = browser;
  const handleKey = useCallback(
    (event: KeyboardInputEvent) => keyboard.onKeyDown(event),
    [keyboard],
  );
  const connectionMatches = useCallback(
    (entryId: string, query: string) => findConnectionMatches(entryId, providers, query),
    [providers],
  );
  const height = useCallback(
    (list: readonly ProviderSelectorProvider[]) =>
      list.length === 1 && isPageEntryId(list[0].id) ? PAGE_HEIGHT : undefined,
    [],
  );

  return {
    source,
    actions,
    entries,
    searchProviders: providers,
    selectedProvider: effectiveProvider,
    selectedEntryId,
    isPage: isPageEntryId,
    detail,
    select,
    open,
    openSelected: prepareToOpen,
    openDestination,
    nested,
    showing,
    back,
    header,
    handleKey,
    connectionMatches,
    height,
  };
}

/** The compact picker's open page, if any: the sheet shows it in place of the accordion. */
export interface CompactPickerPage {
  pages: ModelPickerPages;
  entryId: string | null;
  open: (entryId: string) => void;
  /** Back to the accordion; absent while a lone group is the whole picker. */
  close?: () => void;
  /** Start on the page holding the selection, as the picker does when it opens on a group. */
  openSelection: () => void;
  /** Forget the open page. */
  reset: () => void;
}

export function useCompactPickerPage(
  pages: ModelPickerPages,
  /** The accordion has more than provider entries, such as a Profiles section. */
  hasOtherSections: boolean,
): CompactPickerPage {
  const [openId, setOpenId] = useState<string | null>(null);
  // A lone group needs no accordion in front of it.
  const soleId =
    !hasOtherSections && pages.entries.length === 1 && pages.isPage(pages.entries[0].id)
      ? pages.entries[0].id
      : null;
  const entryId = openId && pages.entries.some((entry) => entry.id === openId) ? openId : soleId;
  const { open: openEntry, openSelected, selectedEntryId, isPage } = pages;
  const open = useCallback(
    (id: string) => {
      openEntry(id);
      setOpenId(id);
    },
    [openEntry],
  );
  const close = useCallback(() => setOpenId(null), []);
  const openSelection = useCallback(() => {
    if (!selectedEntryId || !isPage(selectedEntryId)) {
      setOpenId(null);
      return;
    }
    openSelected();
    setOpenId(selectedEntryId);
  }, [isPage, openSelected, selectedEntryId]);
  return {
    pages,
    entryId,
    open,
    close: soleId ? undefined : close,
    openSelection,
    reset: close,
  };
}
