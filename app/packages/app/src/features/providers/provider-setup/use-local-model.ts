import { useCallback, useRef, useState } from "react";
import type {
  LocalModelInstallRecipe,
  LocalModelPrerequisite,
  LocalModelRunner,
} from "@getpaseo/protocol/local-model";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

export type LocalModelPhase = "idle" | "checking" | "ready" | "blocked" | "failed";
export type LocalModelRecipeId = LocalModelInstallRecipe["recipeId"];

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "The host could not be reached. Reconnect and try again.";
}

export interface LocalModelController {
  connected: boolean;
  phase: LocalModelPhase;
  prerequisites: LocalModelPrerequisite[];
  installing: boolean;
  message: string;
  check: (runner: LocalModelRunner) => Promise<void>;
  install: (runner: LocalModelRunner, recipeId: LocalModelRecipeId) => Promise<void>;
  reset: () => void;
}

/**
 * Host facts for the local-model guide, kept out of the view. Only probes the host
 * when it advertises the capability; otherwise the guide stays static. An install
 * only ever runs a recipe the host advertised.
 */
export function useLocalModelSetup({
  serverId,
  enabled,
}: {
  serverId?: string;
  enabled: boolean;
}): LocalModelController {
  const client = useHostRuntimeClient(serverId ?? "");
  const [phase, setPhase] = useState<LocalModelPhase>("idle");
  const [prerequisites, setPrerequisites] = useState<LocalModelPrerequisite[]>([]);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState("");
  const attempt = useRef(0);

  const check = useCallback(
    async (runner: LocalModelRunner) => {
      if (!enabled || !client) return;
      const current = ++attempt.current;
      setPhase("checking");
      setMessage("");
      try {
        const result = await client.inspectLocalModel({ runner });
        if (current !== attempt.current) return;
        setPrerequisites(result.prerequisites);
        setPhase(result.status === "ready" ? "ready" : "blocked");
      } catch (error) {
        if (current !== attempt.current) return;
        setMessage(errorMessage(error));
        setPhase("failed");
      }
    },
    [client, enabled],
  );

  const install = useCallback(
    async (runner: LocalModelRunner, recipeId: LocalModelRecipeId) => {
      if (!enabled || !client) return;
      setInstalling(true);
      setMessage("");
      try {
        const result = await client.installLocalModelTool({ runner, recipeId });
        setMessage(result.message);
        if (result.status === "completed") await check(runner);
      } catch (error) {
        setMessage(errorMessage(error));
      } finally {
        setInstalling(false);
      }
    },
    [client, enabled, check],
  );

  const reset = useCallback(() => {
    attempt.current++;
    setPhase("idle");
    setPrerequisites([]);
    setMessage("");
    setInstalling(false);
  }, []);

  return {
    connected: Boolean(client),
    phase,
    prerequisites,
    installing,
    message,
    check,
    install,
    reset,
  };
}
