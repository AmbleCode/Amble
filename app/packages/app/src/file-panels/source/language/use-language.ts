import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { languageServiceSupports } from "@getpaseo/protocol/language-services";
import { useSessionStore } from "@/stores/session-store";
import { useHostFeature } from "@/runtime/host-features";
import { LanguageSession, type LanguageStatus } from "./session";

const OFF: LanguageStatus = { state: "unsupported" };
const subscribeNothing = () => () => undefined;
const offSnapshot = () => OFF;

/**
 * The language session for an editor, or null when this host or file type has none. A host without
 * `features.languageServices` is never sent a request.
 */
export function useLanguageSession(serverId: string, workspaceId: string, path: string) {
  // COMPAT(languageServices): added in v0.2.10; remove gate after 2027-12-31.
  const supported = useHostFeature(serverId, "languageServices");
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const cwd = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  const session = useMemo(() => {
    if (!supported || !client || !cwd || !languageServiceSupports(path)) return null;
    return new LanguageSession({ send: (input) => client.languageService(input), cwd, path });
  }, [supported, client, cwd, path]);
  const status = useSyncExternalStore(
    session?.subscribe ?? subscribeNothing,
    session?.getSnapshot ?? offSnapshot,
    session?.getSnapshot ?? offSnapshot,
  );
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    void session?.refresh();
  }, [session]);
  return { session, status, dismissed, dismiss: () => setDismissed(true) };
}
