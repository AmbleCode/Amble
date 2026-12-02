import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatShareSummary } from "@getpaseo/protocol/messages";
import { useSessionStore } from "@/stores/session-store";
import { chatShareErrorKey, type ChatShareErrorKey } from "./model";

export interface ChatShareState {
  /** Shown once; the host keeps only a digest. Cleared when the sheet closes. */
  code: string | null;
  /** The share the visible code belongs to, so revoking another share keeps the code. */
  codeShareId: string | null;
  shares: ChatShareSummary[];
  pending: "create" | "revoke" | null;
  error: ChatShareErrorKey | null;
}

const INITIAL: ChatShareState = {
  code: null,
  codeShareId: null,
  shares: [],
  pending: null,
  error: null,
};

/**
 * Create, list and revoke shares for one chat. Replies that arrive after the chat or
 * host changed, or after the sheet closed, are dropped so they cannot touch another
 * chat's state.
 */
export function useChatShare(input: { serverId: string; agentId: string }) {
  const { serverId, agentId } = input;
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const [state, setState] = useState<ChatShareState>(INITIAL);
  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    const mine = generation.current;
    setState(INITIAL);
    if (!client) return;
    void (async () => {
      try {
        const payload = await client.listChatShares(agentId);
        if (generation.current === mine) setState((prev) => ({ ...prev, shares: payload.shares }));
      } catch (error) {
        if (generation.current === mine)
          setState((prev) => ({ ...prev, error: chatShareErrorKey(error) }));
      }
    })();
    return () => {
      generation.current += 1;
    };
  }, [client, agentId, serverId]);

  const run = useCallback(
    async (
      pending: "create" | "revoke",
      work: () => Promise<(prev: ChatShareState) => Partial<ChatShareState>>,
    ) => {
      if (!client) return;
      const mine = generation.current;
      setState((prev) => ({ ...prev, pending, error: null }));
      try {
        const patch = await work();
        if (generation.current === mine)
          setState((prev) => ({ ...prev, ...patch(prev), pending: null }));
      } catch (error) {
        if (generation.current === mine)
          setState((prev) => ({ ...prev, pending: null, error: chatShareErrorKey(error) }));
      }
    },
    [client],
  );

  const create = useCallback(
    (ttlMinutes: number, hosted = false) =>
      run("create", async () => {
        const created = await client!.createChatShare(agentId, { ttlMinutes, hosted });
        const listed = await client!.listChatShares(agentId);
        return () => ({
          code: created.code,
          codeShareId: created.share?.id ?? null,
          shares: listed.shares,
        });
      }),
    [agentId, client, run],
  );

  const revoke = useCallback(
    (shareId: string) =>
      run("revoke", async () => {
        await client!.revokeChatShare(agentId, shareId);
        const listed = await client!.listChatShares(agentId);
        return (prev) =>
          prev.codeShareId === shareId
            ? { shares: listed.shares, code: null, codeShareId: null }
            : { shares: listed.shares };
      }),
    [agentId, client, run],
  );

  return { state, create, revoke, ready: client !== null };
}
