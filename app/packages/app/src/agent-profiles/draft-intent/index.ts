import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import type { AgentProfile } from "@getpaseo/protocol/messages";
import type { WorkspaceDraftTabSetup } from "@/workspace-tabs/model";
import { draftProfileSetup, makeDraftModelIntent, makeDraftProfileIntent } from "./model";
import { createDraftProfileIntentRepository } from "./repository";

const repository = createDraftProfileIntentRepository(AsyncStorage);

export async function saveAgentModelDraftIntent(
  input: Parameters<typeof makeDraftModelIntent>[0],
): Promise<void> {
  await repository.save(makeDraftModelIntent(input));
}

export async function saveAgentProfileDraftIntent(input: {
  draftId: string;
  serverId: string;
  profile: AgentProfile;
}): Promise<void> {
  await repository.save(makeDraftProfileIntent(input));
}

export const clearAgentProfileDraftIntent = (draftId: string) => repository.clear(draftId);

/** Hydrate before allowing submission; never apply a profile to a different computer. */
export function useAgentProfileDraftIntent(draftId: string | undefined, serverId: string) {
  const key = JSON.stringify([draftId ?? "", serverId]);
  const [attempt, setAttempt] = useState(0);
  const [value, setValue] = useState<{
    key: string;
    ready: boolean;
    setup: WorkspaceDraftTabSetup | null;
    error: string | null;
  }>({ key: "", ready: false, setup: null, error: null });
  useEffect(() => {
    let current = true;
    if (!draftId) {
      setValue({ key, ready: true, setup: null, error: null });
      return;
    }
    void repository.load(draftId).then(
      (intent) => {
        if (!current) return undefined;
        try {
          setValue({
            key,
            ready: true,
            setup: intent ? draftProfileSetup(intent, draftId, serverId) : null,
            error: null,
          });
        } catch {
          setValue({ key, ready: true, setup: null, error: "AGENT_PROFILE_DRAFT_SCOPE_MISMATCH" });
        }
        return undefined;
      },
      () => {
        if (current)
          setValue({ key, ready: true, setup: null, error: "AGENT_PROFILE_DRAFT_UNAVAILABLE" });
      },
    );
    return () => {
      current = false;
    };
  }, [draftId, serverId, key, attempt]);
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  const discard = useCallback(async () => {
    if (draftId) await repository.clear(draftId);
    setAttempt((previous) => previous + 1);
  }, [draftId]);
  return {
    ready: value.key === key && value.ready,
    setup: value.key === key ? value.setup : null,
    error: value.key === key ? value.error : null,
    retry,
    discard,
  };
}
