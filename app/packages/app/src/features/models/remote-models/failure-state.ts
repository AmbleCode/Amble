import { create } from "zustand";
import {
  remoteModelFailureMessage,
  type RemoteModelResult,
  type RemoteModelFailureDetails,
} from "@getpaseo/protocol/remote-models";

type FailureCode = Extract<RemoteModelResult, { error: string }>["error"];
interface RemoteModelFailures {
  bySource: Record<string, FailureCode | { code: FailureCode; failure: RemoteModelFailureDetails }>;
  report(
    sourceServerId: string,
    code: FailureCode | null,
    failure?: RemoteModelFailureDetails,
  ): void;
}

export const useRemoteModelFailures = create<RemoteModelFailures>((set) => ({
  bySource: {},
  report: (sourceServerId, code, failure) =>
    set((state) => {
      const bySource = { ...state.bySource };
      if (code) bySource[sourceServerId] = failure ? { code, failure } : code;
      else delete bySource[sourceServerId];
      return { bySource };
    }),
}));

export function describeBorrowedFailure(
  value: RemoteModelFailures["bySource"][string],
  computer: string,
): string {
  if (typeof value !== "string") return `${computer}: ${value.failure.message}`;
  const code = value;
  switch (code) {
    case "REMOTE_MODEL_LIMIT_REACHED":
      return `Daily limit reached on ${computer}`;
    case "REMOTE_MODEL_BUSY":
      return `${computer} is busy with other requests`;
    case "REMOTE_MODEL_DENIED":
      return `${computer} no longer shares this model`;
    default:
      return `${computer}: ${remoteModelFailureMessage(code)}`;
  }
}

/**
 * A message the host refused because this device lacks host management arrives as a bare code.
 * Say what it means; any other text is shown as it came.
 */
export function describeSendFailure(
  message: string | null | undefined,
  t: (key: string) => string,
): string | null | undefined {
  if (message?.trim() === "REMOTE_MODEL_DENIED")
    return t("composer.errors.remoteAccountNeedsManagement");
  return message;
}
