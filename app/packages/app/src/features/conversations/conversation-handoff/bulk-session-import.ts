import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FetchRecentProviderSessionEntry } from "@getpaseo/client/internal/daemon-client";
import {
  addEntriesToSelection,
  type BulkImportFailure,
  type BulkImportRun,
  entrySelectionKey,
  indexBulkFailures,
  removeEntriesFromSelection,
  type SelectedSessionEntries,
  toggleEntrySelection,
} from "@/components/import-session-sheet-view-model";

export interface BulkSessionImportOptions {
  /** Resets selection and progress whenever the sheet closes. */
  visible: boolean;
  scopeGeneration: number;
  /** Imports one session. Rejecting records a failure without stopping the batch. */
  importEntry: (entry: FetchRecentProviderSessionEntry) => Promise<unknown>;
  /** Called once the queue drains so the listing can drop the rows that landed. */
  onBatchFinished: () => void;
}

export interface BulkSessionImportState {
  isSelectionMode: boolean;
  run: BulkImportRun | null;
  selectedCount: number;
  selectedKeys: ReadonlySet<string>;
  failureByKey: ReadonlyMap<string, string>;
  toggleSelectionMode: () => void;
  toggleEntry: (entry: FetchRecentProviderSessionEntry) => void;
  selectAll: (entries: ReadonlyArray<FetchRecentProviderSessionEntry>) => void;
  clearSelection: () => void;
  importSelected: () => void;
  retryFailed: () => void;
  stop: () => void;
  reset: () => void;
}

/**
 * A client-side queue over the single-session import RPC. The daemon already
 * serializes and dedupes by provider handle, so a stopped or partially failed
 * batch can be re-run without double-importing.
 */
export function useBulkSessionImport({
  visible,
  scopeGeneration,
  importEntry,
  onBatchFinished,
}: BulkSessionImportOptions): BulkSessionImportState {
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedEntries, setSelectedEntries] = useState<SelectedSessionEntries>(() => new Map());
  const [run, setRun] = useState<BulkImportRun | null>(null);
  const stopRequestRef = useRef(false);
  const runGenerationRef = useRef(0);

  const reset = useCallback(() => {
    runGenerationRef.current++;
    setIsSelectionMode(false);
    setSelectedEntries(new Map());
    setRun(null);
    stopRequestRef.current = false;
  }, []);
  useEffect(() => reset(), [reset, scopeGeneration]);

  useEffect(() => {
    if (visible) return;
    reset();
  }, [visible, reset]);

  const toggleSelectionMode = useCallback(() => {
    if (isSelectionMode) {
      reset();
      return;
    }
    setRun(null);
    setIsSelectionMode(true);
  }, [isSelectionMode, reset]);

  const toggleEntry = useCallback(
    (entry: FetchRecentProviderSessionEntry) => {
      if (run?.status === "running") return;
      setRun((current) => (current?.status === "finished" ? null : current));
      setSelectedEntries((previous) => toggleEntrySelection(previous, entry));
    },
    [run?.status],
  );

  const selectAll = useCallback(
    (entries: ReadonlyArray<FetchRecentProviderSessionEntry>) => {
      if (run?.status === "running") return;
      setRun((current) => (current?.status === "finished" ? null : current));
      setSelectedEntries((previous) => addEntriesToSelection(previous, entries));
    },
    [run?.status],
  );

  const clearSelection = useCallback(() => {
    if (run?.status === "running") return;
    setRun((current) => (current?.status === "finished" ? null : current));
    setSelectedEntries(new Map());
  }, [run?.status]);

  const runBatch = useCallback(
    async (entries: ReadonlyArray<FetchRecentProviderSessionEntry>) => {
      if (entries.length === 0) return;
      const runGeneration = ++runGenerationRef.current;
      stopRequestRef.current = false;
      const failures: BulkImportFailure[] = [];
      const importedKeys = new Set<string>();
      let completed = 0;
      setRun({
        status: "running",
        total: entries.length,
        completed: 0,
        activeKey: null,
        failures: [],
      });
      for (const entry of entries) {
        if (runGeneration !== runGenerationRef.current) return;
        if (stopRequestRef.current) break;
        const key = entrySelectionKey(entry);
        setRun({
          status: "running",
          total: entries.length,
          completed,
          activeKey: key,
          failures: [...failures],
        });
        try {
          await importEntry(entry);
          importedKeys.add(key);
        } catch (error) {
          failures.push({
            entry,
            message: error instanceof Error ? error.message : String(error),
          });
        }
        if (runGeneration !== runGenerationRef.current) return;
        completed += 1;
        if (stopRequestRef.current) break;
        setRun({
          status: "running",
          total: entries.length,
          completed,
          activeKey: null,
          failures: [...failures],
        });
      }
      setSelectedEntries((previous) => removeEntriesFromSelection(previous, importedKeys));
      setRun({
        status: "finished",
        total: entries.length,
        imported: importedKeys.size,
        failures: [...failures],
        stopped: stopRequestRef.current,
      });
      onBatchFinished();
    },
    [importEntry, onBatchFinished],
  );

  const importSelected = useCallback(() => {
    void runBatch([...selectedEntries.values()]);
  }, [runBatch, selectedEntries]);

  const retryFailed = useCallback(() => {
    if (run?.status !== "finished") return;
    void runBatch(run.failures.map((failure) => failure.entry));
  }, [run, runBatch]);

  const stop = useCallback(() => {
    stopRequestRef.current = true;
  }, []);

  const selectedKeys = useMemo(() => new Set(selectedEntries.keys()), [selectedEntries]);
  const failureByKey = useMemo(() => indexBulkFailures(run), [run]);

  return {
    isSelectionMode,
    run,
    selectedCount: selectedEntries.size,
    selectedKeys,
    failureByKey,
    toggleSelectionMode,
    toggleEntry,
    selectAll,
    clearSelection,
    importSelected,
    retryFailed,
    stop,
    reset,
  };
}
