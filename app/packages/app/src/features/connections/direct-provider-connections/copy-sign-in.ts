// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  PoolEntrySummary,
  ProviderPoolInput,
  ProviderPoolResponse,
} from "@getpaseo/protocol/credential-pool";
import { NATIVE_ACCOUNT_LABELS } from "@getpaseo/protocol/native-cli-accounts";
import type { PoolCliAgent } from "@/features/providers/credential-pool";
import { createInstanceId, newInstanceConfig } from "@/provider-settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";

export interface PendingCopy {
  copyId: string;
  agent: PoolCliAgent;
  /** The saved login the copy takes over from once it has signed in. */
  replaces?: PoolEntrySummary;
}

type PoolRequest = (input: ProviderPoolInput) => Promise<ProviderPoolResponse["payload"]>;

const START_FAILED =
  "The account could not be added. Refresh and retry. (PROVIDER_ACCOUNT_SAVE_FAILED)";

/**
 * New Claude and Codex sign-ins are provider copies. "Sign in again" makes one too, and the saved
 * login gives up its place only after the copy has signed in.
 */
export function useCopySignIn({
  serverId,
  onChanged,
  onFailure,
}: {
  serverId: string;
  onChanged(): void;
  onFailure(message: string): void;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const hasCopies = useHostFeature(serverId, "providerInstances");
  const { entries, refresh } = useProvidersSnapshot(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const [pending, setPending] = useState<PendingCopy | null>(null);
  // An older computer would sign a copy in to the default account, so the list must say it does not.
  const [replaces, noteSupport] = useState(false);
  const starting = useRef(false);
  const current = useRef(serverId);
  current.current = serverId;
  useEffect(() => {
    setPending(null);
    noteSupport(false);
  }, [serverId]);

  const request = useCallback<PoolRequest>(
    (input) => {
      const pool = client as unknown as { providerPool?: PoolRequest } | null;
      if (!pool?.providerPool) return Promise.reject(new Error("offline"));
      return pool.providerPool(input);
    },
    [client],
  );

  const start = useCallback(
    async (agent: PoolCliAgent, replaced?: PoolEntrySummary) => {
      if (starting.current || !config) return;
      starting.current = true;
      onFailure("");
      const taken = new Set([
        ...(entries ?? []).map((entry) => entry.provider),
        ...Object.keys(config.providers),
      ]);
      const name = replaced?.label ?? `${NATIVE_ACCOUNT_LABELS[agent]} account`;
      const copyId = createInstanceId(agent, name, taken);
      try {
        await patchConfig({
          providers: {
            [copyId]: newInstanceConfig({ baseId: agent, name, instanceDir: true }),
          },
        });
        await refresh([copyId]);
        if (current.current === serverId)
          setPending({ copyId, agent, ...(replaced ? { replaces: replaced } : {}) });
      } catch {
        if (current.current === serverId) onFailure(START_FAILED);
      } finally {
        starting.current = false;
      }
    },
    [config, entries, onFailure, patchConfig, refresh, serverId],
  );

  const authenticated = useCallback(async () => {
    if (!pending) return;
    const { copyId, replaces: replaced } = pending;
    const result = await request(
      replaced
        ? {
            operation: "replace",
            provider: replaced.provider,
            id: replaced.id,
            connectionId: copyId,
          }
        : { operation: "list" },
    );
    if (current.current !== serverId) return;
    if (result.diagnostic) onFailure(result.diagnostic);
    await refresh([copyId]);
    onChanged();
    if (!result.entries.some((entry) => entry.connection?.id === copyId))
      throw new Error("PROVIDER_ACCOUNT_SAVE_FAILED");
  }, [onChanged, onFailure, pending, refresh, request, serverId]);

  /** The setup sheet closed. A copy that never signed in is offered for deletion. */
  const finish = useCallback(async () => {
    if (!pending) return;
    const { copyId } = pending;
    setPending(null);
    try {
      const result = await request({ operation: "list" });
      if (!result.entries.some((entry) => entry.connection?.id === copyId)) {
        const confirmed = await confirmDialog({
          title: t("credentialPool.unfinished.title"),
          message: t("credentialPool.unfinished.message"),
          confirmLabel: t("credentialPool.unfinished.confirm"),
          cancelLabel: t("credentialPool.unfinished.keep"),
          destructive: true,
        });
        if (confirmed) await patchConfig({ removeProviders: [copyId] });
      }
    } catch {
      // Without an answer nothing is deleted; the copy stays listed under provider copies.
    }
    if (current.current === serverId) onChanged();
  }, [onChanged, patchConfig, pending, request, serverId, t]);

  return {
    supported: hasCopies && replaces,
    noteSupport,
    start,
    pending,
    authenticated,
    finish,
  };
}
