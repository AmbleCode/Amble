import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AgUiProviderViewWire,
  AgUiProvidersRequest,
  AgUiProvidersResult,
} from "@getpaseo/protocol/ag-ui-providers";
import { classifyAgUiFailure, type AgUiFailure } from "./model";

export interface AgUiProvidersClient {
  agUiProviders(request: AgUiProvidersRequest): Promise<AgUiProvidersResult>;
}

export type AgUiPhase = "loading" | "ready" | "unavailable" | "denied" | "error";

export interface AgUiProvidersModel {
  phase: AgUiPhase;
  providers: AgUiProviderViewWire[];
  /** The endpoint an action is running for. One action runs at a time. */
  pending: string | null;
  failure: AgUiFailure | null;
  /** The last connection test, until another action starts. */
  tested: { id: string; outcome: string } | null;
  refresh(): void;
  /** Saves the endpoint, then the key when one was typed. `complete` is false if only the key failed. */
  save(
    request: Extract<AgUiProvidersRequest, { action: "save" }>,
    key: string,
  ): Promise<{ complete: boolean } | null>;
  setKey(id: string, key: string): Promise<boolean>;
  clearKey(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  test(id: string): Promise<void>;
}

export function useAgUiProviders(client: AgUiProvidersClient): AgUiProvidersModel {
  const [phase, setPhase] = useState<AgUiPhase>("loading");
  const [providers, setProviders] = useState<AgUiProviderViewWire[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<AgUiFailure | null>(null);
  const [tested, setTested] = useState<AgUiProvidersModel["tested"]>(null);
  const generation = useRef(0);
  const busy = useRef(false);

  const refresh = useCallback(() => {
    const mine = ++generation.current;
    setPhase("loading");
    void (async () => {
      try {
        const result = await client.agUiProviders({ action: "list" });
        if (mine !== generation.current) return;
        setProviders(result.providers);
        setPhase("ready");
      } catch (error) {
        if (mine !== generation.current) return;
        setPhase(classifyAgUiFailure(error).kind);
      }
    })();
  }, [client]);

  useEffect(() => {
    refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh]);

  const run = useCallback(
    async (target: string, request: AgUiProvidersRequest): Promise<AgUiProvidersResult | null> => {
      if (busy.current) return null;
      busy.current = true;
      setPending(target);
      setFailure(null);
      setTested(null);
      try {
        const result = await client.agUiProviders(request);
        setProviders(result.providers);
        if (result.tested) setTested(result.tested);
        return result;
      } catch (error) {
        setFailure(classifyAgUiFailure(error));
        return null;
      } finally {
        busy.current = false;
        setPending(null);
      }
    },
    [client],
  );

  return useMemo<AgUiProvidersModel>(
    () => ({
      phase,
      providers,
      pending,
      failure,
      tested,
      refresh,
      save: async (request, key) => {
        if (!(await run(request.id, request))) return null;
        if (!key) return { complete: true };
        const keyed = await run(request.id, { action: "set_key", id: request.id, key });
        return { complete: keyed !== null };
      },
      setKey: async (id, key) => (await run(id, { action: "set_key", id, key })) !== null,
      clearKey: async (id) => void (await run(id, { action: "clear_key", id })),
      remove: async (id) => void (await run(id, { action: "remove", id })),
      test: async (id) => void (await run(id, { action: "test", id })),
    }),
    [phase, providers, pending, failure, tested, refresh, run],
  );
}
