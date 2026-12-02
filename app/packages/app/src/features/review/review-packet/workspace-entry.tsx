import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useStableEvent } from "@/hooks/use-stable-event";

export interface ReviewConversationTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
}

interface WorkspaceReviewEntry {
  target: ReviewConversationTarget;
  open(target: ReviewConversationTarget): void;
}

const WorkspaceReviewContext = createContext<WorkspaceReviewEntry | null>(null);

export function sameReviewConversation(
  current: ReviewConversationTarget | null,
  requested: ReviewConversationTarget,
): boolean {
  return Boolean(
    current &&
    current.serverId === requested.serverId &&
    current.workspaceId === requested.workspaceId &&
    current.agentId === requested.agentId,
  );
}

/** Composition supplies the existing sheet opener; a retained pane cannot retarget it. */
export function WorkspaceReviewProvider({
  target,
  active,
  onOpen,
  children,
}: {
  target: ReviewConversationTarget | null;
  active: boolean;
  onOpen(): void;
  children: ReactNode;
}) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const open = useStableEvent((requested: ReviewConversationTarget) => {
    if (mounted.current && active && sameReviewConversation(target, requested)) onOpen();
  });
  const value = useMemo(() => (active && target ? { target, open } : null), [active, target, open]);
  return <WorkspaceReviewContext value={value}>{children}</WorkspaceReviewContext>;
}

export function useWorkspaceReviewEntry() {
  return useContext(WorkspaceReviewContext);
}
