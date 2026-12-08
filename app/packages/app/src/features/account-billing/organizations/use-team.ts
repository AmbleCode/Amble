import { useCallback, useEffect, useRef, useState } from "react";
import type {
  OrganizationCommand,
  OrganizationResponse,
} from "@getpaseo/protocol/account-organizations";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { failureMessage } from "./policy";
import { exchangeOrganization } from "./transport";

export type OrganizationExchange = typeof exchangeOrganization;

/**
 * One account's view of its teams. The caller remounts it per account. `reply` stays null
 * until the service has answered once, so the screen stays hidden where teams are not
 * available.
 */
export function useTeam(userId: string, exchange: OrganizationExchange) {
  const active = useRetainedPanelActive();
  const [reply, setReply] = useState<OrganizationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = useRef<string | null>(null);
  const lifetime = useRef(new AbortController());
  const running = useRef(false);

  /** Shows the wanted team, or the first one left when it is gone or none was chosen. */
  const load = useCallback(
    async (wanted: string | null) => {
      const { signal } = lifetime.current;
      let next: OrganizationResponse;
      try {
        next = await exchange(userId, { kind: "list", orgId: wanted }, signal);
      } catch (failure) {
        if (!wanted || !(failure instanceof Error) || failure.message !== "ORG_DENIED")
          throw failure;
        next = await exchange(userId, { kind: "list", orgId: null }, signal);
      }
      const first = next.organizations[0];
      if (!next.organization && first)
        next = await exchange(userId, { kind: "list", orgId: first.id }, signal);
      if (signal.aborted) return;
      selected.current = next.organization?.id ?? null;
      setReply(next);
    },
    [exchange, userId],
  );

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!active) return;
    void load(selected.current).catch(() => {
      // Not available yet, or offline: keep what is on screen.
    });
  }, [active, load]);

  /** Runs one change and shows the result. Resolves true only when the service confirmed it. */
  const run = useCallback(
    async (command: OrganizationCommand): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      setError(null);
      const { signal } = lifetime.current;
      try {
        const next = await exchange(userId, command, signal);
        if (next.organization) {
          selected.current = next.organization.id;
          setReply(next);
        } else {
          await load(null);
        }
        return true;
      } catch (failure) {
        if (!signal.aborted) {
          setError(failureMessage(failure));
          await load(selected.current).catch(() => {});
        }
        return false;
      } finally {
        running.current = false;
        if (!signal.aborted) setBusy(false);
      }
    },
    [exchange, load, userId],
  );

  const select = useCallback(
    (orgId: string) => {
      setError(null);
      void load(orgId).catch((failure: unknown) => setError(failureMessage(failure)));
    },
    [load],
  );

  const refresh = useCallback(() => {
    setError(null);
    void load(selected.current).catch((failure: unknown) => setError(failureMessage(failure)));
  }, [load]);

  return { reply, error, busy, run, select, refresh };
}
