import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { sendClientErrorToAgent, type ClientErrorHandoffResult } from "./handoff";
import { redactClientErrorReport } from "./redact";

export function useClientErrorHandoff(): {
  pending: boolean;
  send: (
    report: string,
    input?: { serverId?: string | null; workspaceId?: string | null },
  ) => Promise<ClientErrorHandoffResult | null>;
} {
  const { t } = useTranslation();
  const toast = useToast();
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);

  const send = useCallback(
    async (report: string, input?: { serverId?: string | null; workspaceId?: string | null }) => {
      if (pendingRef.current) return null;
      pendingRef.current = true;
      setPending(true);
      try {
        const result = await sendClientErrorToAgent({
          report: redactClientErrorReport(report),
          serverId: input?.serverId,
          workspaceId: input?.workspaceId,
        });
        if (result.outcome === "sent") {
          toast.show(t("clientErrors.sent"));
        } else if (result.outcome === "draft") {
          toast.show(t("clientErrors.draftOpened"));
        } else {
          toast.error(t("clientErrors.unavailable"));
        }
        return result;
      } catch {
        toast.error(t("clientErrors.unavailable"));
        return { outcome: "unavailable", reason: "no-target" } as ClientErrorHandoffResult;
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [t, toast],
  );

  return { pending, send };
}
