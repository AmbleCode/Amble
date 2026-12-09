import { useCallback, useMemo, useState, type ReactElement } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { describeLaterWhen, laterRunAt, type LaterWhen } from "./later";
import { SendLaterSheet } from "./send-later-sheet";

export interface ComposerSendLaterOptions {
  client: DaemonClient | null;
  agentId: string;
  /** The chat's current connection; the account a usage-reset message waits on. */
  provider: string | null;
  getText: () => string;
  clearDraft: () => void;
  notify: (message: string) => void;
}

/**
 * The composer's "Send later": the draft stays the message, and only its time is chosen. A reset
 * schedule saves the chat's connection and the time known now; the host reconciles that anchor
 * with the live usage window on every tick.
 */
export function useComposerSendLater({
  client,
  agentId,
  provider,
  getText,
  clearDraft,
  notify,
}: ComposerSendLaterOptions) {
  const [visible, setVisible] = useState(false);
  // Opening covers the composer, so the draft is captured here, while it is still mounted.
  const [message, setMessage] = useState("");
  const open = useCallback(() => {
    setMessage(getText());
    setVisible(true);
  }, [getText]);
  const close = useCallback(() => setVisible(false), []);

  const schedule = useCallback(
    async (when: LaterWhen, promptOverride?: string) => {
      const prompt = (promptOverride ?? message).trim();
      if (!prompt) throw new Error("Write a message before scheduling it.");
      if (!client) throw new Error("This computer is disconnected.");
      const now = Date.now();
      let cadence;
      if (when.kind === "reset") {
        if (!provider) throw new Error("This chat has no connection to wait on yet.");
        cadence = {
          type: "atReset" as const,
          connectionId: provider,
          anchorResetsAt: new Date(now).toISOString(),
        };
      } else {
        const at = laterRunAt(when, now);
        if (at === null) throw new Error("Choose a time.");
        cadence = { type: "at" as const, at: new Date(at).toISOString() };
      }
      const payload = await client.scheduleCreate({
        prompt,
        cadence,
        target: { type: "agent", agentId },
        maxRuns: 1,
        name: "Send later",
      });
      if (payload.error) throw new Error(payload.error);
      clearDraft();
      setMessage("");
      setVisible(false);
      notify(`Scheduled ${describeLaterWhen(when, now).toLowerCase()}`);
    },
    [agentId, clearDraft, client, message, notify, provider],
  );

  const sheet = useMemo(
    (): ReactElement => (
      <SendLaterSheet visible={visible} message={message} onClose={close} onSchedule={schedule} />
    ),
    [close, message, schedule, visible],
  );

  return useMemo(() => ({ open, sheet, submit: schedule }), [open, schedule, sheet]);
}
