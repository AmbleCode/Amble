import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  EventTriggerViewWire,
  EventTriggersRequest,
  EventTriggersResult,
} from "@getpaseo/protocol/event-triggers";
import { classifyFailure, type Failure } from "./model";

export interface EventTriggersClient {
  eventTriggers(request: EventTriggersRequest): Promise<EventTriggersResult>;
}
export type Phase = "loading" | "ready" | "unavailable" | "denied" | "error";
/** Shown once, then gone: the generated credentials and delivery path of a new or rotated trigger. */
export type IssuedCredentials = NonNullable<EventTriggersResult["issued"]> & { name: string };

function phaseForFailure(kind: Failure): Phase {
  if (kind === "denied") return "denied";
  return kind === "failed" ? "unavailable" : "error";
}

export interface EventTriggersModel {
  phase: Phase;
  /** This Bot's triggers only. */
  triggers: EventTriggerViewWire[];
  /** The trigger an action is running for, or "create". One action runs at a time. */
  pending: string | null;
  failure: { kind: Failure; code: string } | null;
  /** Held in memory only, until the Owner dismisses it or the editor goes away. */
  issued: IssuedCredentials | null;
  /** False for a computer that cannot limit who starts a trigger; the form says so. */
  limitsSenders: boolean;
  refresh(): void;
  dismissIssued(): void;
  create(request: Extract<EventTriggersRequest, { action: "create" }>): Promise<boolean>;
  update(request: Extract<EventTriggersRequest, { action: "update" }>): Promise<boolean>;
  setEnabled(id: string, enabled: boolean): Promise<void>;
  rotate(id: string): Promise<void>;
  setSecret(id: string, secret: string): Promise<boolean>;
  remove(id: string): Promise<void>;
}

/**
 * Reads and edits one Bot's event triggers through the Owner-only host request. The host is the
 * authority for everything; this only asks. A late answer never updates another Bot (`agentId`
 * changes bump a generation), and no secret is kept past the action that sent it.
 */
export function useEventTriggers(
  client: EventTriggersClient | null,
  agentId: string,
  /**
   * Run before a trigger is created: the same enrollment of the exact Bot conversation that a
   * check-in does first. If it fails, nothing is sent and its diagnostic code is shown.
   */
  prepare?: () => Promise<void>,
  limitsSenders = true,
): EventTriggersModel {
  const [phase, setPhase] = useState<Phase>("loading");
  const [all, setAll] = useState<EventTriggerViewWire[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<EventTriggersModel["failure"]>(null);
  const [issued, setIssued] = useState<IssuedCredentials | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);

  const refresh = useCallback(() => {
    const mine = ++generation.current;
    if (!client) {
      setPhase("unavailable");
      return;
    }
    setPhase("loading");
    void (async () => {
      try {
        const result = await client.eventTriggers({ action: "list" });
        if (mine !== generation.current) return;
        setAll(result.triggers);
        setPhase("ready");
      } catch (error) {
        if (mine !== generation.current) return;
        setPhase(phaseForFailure(classifyFailure(error).kind));
      }
    })();
  }, [client]);

  useEffect(() => {
    setIssued(null);
    refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh, agentId]);

  const run = useCallback(
    async (
      target: string,
      request: EventTriggersRequest,
      before?: () => Promise<void>,
    ): Promise<EventTriggersResult | null> => {
      if (busy.current || !client) return null;
      busy.current = true;
      const mine = generation.current;
      setPending(target);
      setFailure(null);
      try {
        await before?.();
        const result = await client.eventTriggers(request);
        if (mine !== generation.current) return null;
        setAll(result.triggers);
        return result;
      } catch (error) {
        if (mine === generation.current) setFailure(classifyFailure(error));
        return null;
      } finally {
        busy.current = false;
        if (mine === generation.current) setPending(null);
      }
    },
    [client],
  );

  const reveal = useCallback((result: EventTriggersResult | null) => {
    if (!result?.issued) return;
    const view = result.triggers.find((entry) => entry.id === result.issued?.id);
    setIssued({ ...result.issued, name: view?.name ?? "" });
  }, []);

  const triggers = useMemo(() => all.filter((entry) => entry.agentId === agentId), [all, agentId]);

  return useMemo<EventTriggersModel>(
    () => ({
      phase,
      triggers,
      pending,
      failure,
      issued,
      limitsSenders,
      refresh,
      dismissIssued: () => setIssued(null),
      create: async (request) => {
        setIssued(null);
        const result = await run("create", request, prepare);
        reveal(result);
        return result !== null;
      },
      update: async (request) => (await run(request.id, request)) !== null,
      setEnabled: async (id, enabled) =>
        void (await run(id, { action: "set_enabled", id, enabled })),
      rotate: async (id) => {
        setIssued(null);
        reveal(await run(id, { action: "rotate", id }));
      },
      setSecret: async (id, secret) =>
        (await run(id, { action: "set_secret", id, secret })) !== null,
      remove: async (id) => void (await run(id, { action: "delete", id })),
    }),
    [phase, triggers, pending, failure, issued, limitsSenders, refresh, run, reveal, prepare],
  );
}
