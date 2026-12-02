import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ModelLendingActiveEntry,
  ModelLendingHistoryEntry,
} from "@getpaseo/protocol/model-lending";
import { usePanelVisible } from "@/components/settings/panel-visibility";

export interface LendingActivityClient {
  activity(input?: { historyCursor?: string; historyLimit?: number }): Promise<{
    active: ModelLendingActiveEntry[];
    history: ModelLendingHistoryEntry[];
    nextCursor?: string;
  }>;
}

function mergeHistory(current: ModelLendingHistoryEntry[], latest: ModelLendingHistoryEntry[]) {
  if (current.length === 0) return latest;
  const seen = new Set(latest.map((entry) => `${entry.requestId}\u0000${entry.endedAt}`));
  return [
    ...latest,
    ...current.filter((entry) => !seen.has(`${entry.requestId}\u0000${entry.endedAt}`)),
  ].slice(0, 5000);
}

export function useLendingActivity(client: LendingActivityClient | null, enabled: boolean) {
  const panelVisible = usePanelVisible();
  const [focused, setFocused] = useState(true);
  const [active, setActive] = useState<ModelLendingActiveEntry[]>([]);
  const [history, setHistory] = useState<ModelLendingHistoryEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const usedPaging = useRef(false);
  const shouldPoll = enabled && panelVisible && focused && !!client;

  useEffect(() => {
    if (typeof document === "undefined") return;
    const update = () => setFocused(document.visibilityState !== "hidden" && document.hasFocus());
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    const blur = () => setFocused(false);
    window.addEventListener("blur", blur);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!client || !shouldPoll) return;
    try {
      const page = await client.activity();
      setActive(page.active);
      setHistory((current) => mergeHistory(current, page.history));
      setNextCursor((current) => (usedPaging.current ? current : page.nextCursor));
      setError(false);
    } catch {
      setError(true);
    }
  }, [client, shouldPoll]);

  useEffect(() => {
    if (!shouldPoll) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => clearInterval(timer);
  }, [refresh, shouldPoll]);

  const loadMore = useCallback(async () => {
    if (!client || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await client.activity({ historyCursor: nextCursor });
      usedPaging.current = true;
      setActive(page.active);
      setHistory((current) => [...current, ...page.history]);
      setNextCursor(page.nextCursor);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  }, [client, loadingMore, nextCursor]);

  return { active, history, nextCursor, error, loadingMore, refresh, loadMore };
}
