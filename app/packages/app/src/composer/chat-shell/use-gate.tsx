import { type ReactElement, type RefObject, useCallback, useRef } from "react";
import type { MessagePayload } from "../types";
import { ShellConfirmCard } from "./confirm-card";
import { offerShellCommand, takeShellOffer, useShellOffer } from "./offer";
import { startShellRun } from "./store";
import type { ChatShellRunResult } from "@getpaseo/protocol/chat-shell";

type Send = (payload: MessagePayload) => void;

/**
 * `!text` never runs or sends by itself: it is held, and the card asks which one was meant.
 * The composer sets `senders` to its own Send and Queue handlers for "Send as message".
 */
export function useShellCommandGate(input: {
  serverId: string;
  agentId: string;
  run: ((agentId: string, command: string) => Promise<ChatShellRunResult>) | null;
  readText: () => string;
  hasAttachments: boolean;
  onHeld: () => void;
  onRun: () => void;
  setError: (message: string | null) => void;
}): {
  hold: (payload: MessagePayload, queue: boolean) => boolean;
  senders: RefObject<{ submit: Send; queue: Send } | null>;
  card: ReactElement | null;
} {
  const { serverId, agentId, run, readText, hasAttachments, onHeld, onRun, setError } = input;
  const senders = useRef<{ submit: Send; queue: Send } | null>(null);
  const sendingAsMessage = useRef(false);
  const offer = useShellOffer(serverId, agentId);
  const enabled = run !== null;
  const hold = useCallback(
    (payload: MessagePayload, queue: boolean): boolean => {
      if (sendingAsMessage.current || !enabled) return false;
      if (!offerShellCommand(serverId, agentId, payload, queue)) return false;
      onHeld();
      return true;
    },
    [agentId, enabled, onHeld, serverId],
  );
  const handleRun = useCallback(() => {
    if (!run) return;
    if (hasAttachments) return setError("!command takes text only. Remove the attachments.");
    const taken = takeShellOffer(serverId, agentId, readText());
    if (!taken) return;
    onRun();
    void startShellRun({ serverId, agentId, command: taken.command, run });
  }, [agentId, hasAttachments, onRun, readText, run, serverId, setError]);
  const handleSendAsMessage = useCallback(() => {
    const taken = takeShellOffer(serverId, agentId, readText());
    if (!taken || !senders.current) return;
    sendingAsMessage.current = true;
    try {
      (taken.queue ? senders.current.queue : senders.current.submit)(taken.payload);
    } finally {
      sendingAsMessage.current = false;
    }
  }, [agentId, readText, serverId]);
  return {
    hold,
    senders,
    card: offer ? (
      <ShellConfirmCard
        // A new command starts unread.
        key={offer.command}
        command={offer.command}
        onRun={handleRun}
        onSendAsMessage={handleSendAsMessage}
      />
    ) : null,
  };
}
