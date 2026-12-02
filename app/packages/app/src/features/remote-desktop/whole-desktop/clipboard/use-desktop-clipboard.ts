import { useCallback, useEffect, useRef, useState } from "react";
import {
  createDesktopClipboardActions,
  type DesktopClipboardAdapter,
  type DesktopClipboardContext,
} from "./actions";

/** The viewer owns this hook so dismissing its menu cannot cancel an explicit action. */
export function useDesktopClipboard(
  context: DesktopClipboardContext | null,
  adapter: DesktopClipboardAdapter,
) {
  const current = useRef({ context, adapter, mounted: true });
  current.current.context = context;
  current.current.adapter = adapter;
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    owner: DesktopClipboardContext;
    message: string;
  } | null>(null);
  const [actions] = useState(() =>
    createDesktopClipboardActions({
      context: () => (current.current.mounted ? current.current.context : null),
      adapter: {
        readText: () => current.current.adapter.readText(),
        writeText: (text) => current.current.adapter.writeText(text),
      },
      feedback: (message) => {
        const owner = current.current.context;
        if (current.current.mounted && owner) setFeedback({ owner, message });
      },
      pending: (value) => {
        if (current.current.mounted) setPending(value);
      },
    }),
  );
  useEffect(() => {
    const owner = current.current;
    owner.mounted = true;
    return () => {
      owner.mounted = false;
      actions.cancel();
    };
  }, [actions]);
  useEffect(() => {
    actions.cancel();
    setPending(false);
  }, [
    actions,
    context?.scope,
    context?.sessionId,
    context?.client,
    context?.allowed,
    context?.control,
  ]);
  const send = useCallback(() => {
    void actions.send();
  }, [actions]);
  const copy = useCallback(() => {
    void actions.copy();
  }, [actions]);
  const sameFeedback = Boolean(
    context &&
    feedback &&
    context.allowed &&
    feedback.owner.scope === context.scope &&
    feedback.owner.client === context.client &&
    feedback.owner.sessionId === context.sessionId &&
    feedback.owner.control === context.control,
  );
  return { pending, send, copy, message: sameFeedback ? (feedback?.message ?? "") : "" };
}
