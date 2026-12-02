// Key order and switching membership for a chat that is already running. They live on the chat
// as labels, written through the ordinary agent label update; the host reads them at each switch.
import { useCallback, useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { AUTOMATIC_KEY_ORDER_LABEL } from "@getpaseo/protocol/agent-labels";
import {
  AUTOMATIC_KEY_SELECTION_LABEL,
  type AutomaticKeySelection,
} from "@getpaseo/protocol/automatic-key-selection";
import { withConnectionSwitchingSelection } from "@getpaseo/protocol/connection-switching";
import { AGENT_KEY_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { hostSupportsFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";

export interface HostKeyEditing {
  /** `null` until the computer has reported what it supports. */
  order: boolean | null;
  selection: boolean | null;
}

/** Whether this computer saves a key order and switching membership (older hosts do neither). */
export function useHostKeyEditing(serverId: string | null | undefined): HostKeyEditing {
  const [order, selection] = useSessionStore(
    useShallow((state) => {
      const info = serverId ? state.sessions[serverId]?.serverInfo : null;
      return info
        ? [
            hostSupportsFeature(info, "providerKeyOrder"),
            hostSupportsFeature(info, "providerKeySelection"),
          ]
        : [null, null];
    }),
  );
  return useMemo(() => ({ order, selection }), [order, selection]);
}

interface ChatLabelWriter {
  updateAgent(agentId: string, updates: { labels?: Record<string, string> }): Promise<void>;
}

export interface RunningChatKeyEdits {
  onKeyOrderChange?: (ids: string[]) => Promise<void>;
  onKeySelectionChange?: (source: string, ids: string[]) => Promise<void>;
}

/**
 * Edits for a running chat's key order and membership. Each is offered only when the computer
 * supports it, so the picker's "update Amble" note stays true. A failed save rejects and the
 * key-order editor reports it.
 */
export function useRunningChatKeyEdits({
  serverId,
  agentId,
  client,
  selection,
  enabled,
}: {
  serverId: string;
  agentId: string;
  client: ChatLabelWriter | null;
  selection: AutomaticKeySelection | null | undefined;
  /** False for a routed chat: Amble Routing replaces automatic switching. */
  enabled: boolean;
}): RunningChatKeyEdits {
  const host = useHostKeyEditing(serverId);
  const writeLabel = useCallback(
    async (label: string, value: unknown, code: string) => {
      if (!client) throw new Error(code);
      await client.updateAgent(agentId, { labels: { [label]: JSON.stringify(value) } });
    },
    [agentId, client],
  );
  const onKeyOrderChange = useCallback(
    (ids: string[]) =>
      writeLabel(AUTOMATIC_KEY_ORDER_LABEL, ids, AGENT_KEY_DIAGNOSTIC_CODES.ORDER_SAVE_FAILED),
    [writeLabel],
  );
  const onKeySelectionChange = useCallback(
    (source: string, ids: string[]) =>
      writeLabel(
        AUTOMATIC_KEY_SELECTION_LABEL,
        withConnectionSwitchingSelection(selection, source, ids),
        AGENT_KEY_DIAGNOSTIC_CODES.SELECTION_SAVE_FAILED,
      ),
    [selection, writeLabel],
  );
  return useMemo(
    () => ({
      onKeyOrderChange: enabled && host.order ? onKeyOrderChange : undefined,
      onKeySelectionChange: enabled && host.selection ? onKeySelectionChange : undefined,
    }),
    [enabled, host.order, host.selection, onKeyOrderChange, onKeySelectionChange],
  );
}
