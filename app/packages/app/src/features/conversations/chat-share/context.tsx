import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { ChatShareSheet } from "./chat-share-sheet";

const ChatShareActionContext = createContext<(() => void) | null>(null);

/** Null where sharing is not offered: a host that lacks it, or a read-only or Bot pane. */
export function useChatShareAction(): (() => void) | null {
  return useContext(ChatShareActionContext);
}

/**
 * Owns one sheet for the whole conversation so a footer that re-mounts when a turn
 * finishes cannot close it. Switching chat or host closes it and drops any shown code.
 */
export function ChatShareProvider({
  serverId,
  agentId,
  enabled,
  children,
}: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const supported = useHostFeature(serverId, "chatShare");
  const offered = enabled && supported;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [serverId, agentId, offered]);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  const action = useMemo(() => (offered ? show : null), [offered, show]);
  return (
    <ChatShareActionContext.Provider value={action}>
      {children}
      {offered && open ? (
        <ChatShareSheet
          key={`${serverId}:${agentId}`}
          serverId={serverId}
          agentId={agentId}
          onClose={hide}
        />
      ) : null}
    </ChatShareActionContext.Provider>
  );
}
