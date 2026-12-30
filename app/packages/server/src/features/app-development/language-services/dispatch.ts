import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { LanguageServiceContext, LanguageServices } from "./service.js";

export interface LanguageServiceDispatch extends LanguageServiceContext {
  /** The request names the daemon's own state, which no file feature may read. */
  reachesDaemonState(cwd: string, path: string): boolean;
  emit(message: SessionOutboundMessage): void;
}

export function dispatchLanguageServiceMessage(
  services: LanguageServices | undefined,
  message: SessionInboundMessage,
  session: LanguageServiceDispatch,
): Promise<void> | undefined {
  if (message.type !== "workspace.language.request") return undefined;
  const { requestId } = message;
  const reply = async () => {
    const result =
      !services || session.reachesDaemonState(message.cwd, message.path)
        ? { state: "error" }
        : await services.handle(message, session).catch(() => ({ state: "error" }));
    session.emit({ type: "workspace.language.response", payload: { requestId, result } });
  };
  return reply();
}
