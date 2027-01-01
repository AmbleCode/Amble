import { useEffect, useMemo, useRef } from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import type { DotsData } from "./model";
import {
  createBotsRuntimeModel,
  BotsRuntimeControls,
  type BotsRuntimeHost,
  createBotsRuntimeRequest,
} from "./runtime/index";
import {
  requestBotsOwnerApprovals,
  requestBotsRuntime,
  supportsBotsOwnerApprovals,
} from "./host-capabilities";
import { generateDraftId } from "@/stores/draft-keys";

const STORAGE_KEY = "amble-bot-runtime-v1";
// ADR-0108: the owner approves agent-prepared changes here, per computer.
const approvalPorts = { supported: supportsBotsOwnerApprovals, request: requestBotsOwnerApprovals };
/** Device intent survives reconnect; only host acknowledgements describe enforced pause. */
export function BotsRuntimeSettings({
  data,
  hosts,
}: {
  data: DotsData;
  hosts: readonly BotsRuntimeHost[];
}) {
  const current = useRef(data);
  current.current = data;
  const model = useMemo(
    () =>
      createBotsRuntimeModel({
        newId: generateDraftId,
        storage: {
          load: async () => {
            const raw = await AsyncStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
          },
          save: (value) => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value)),
        },
        request: createBotsRuntimeRequest(() => current.current, requestBotsRuntime),
      }),
    [],
  );
  useEffect(() => {
    void model.load().then(() => model.refresh());
    return () => model.dispose();
  }, [model]);
  useEffect(() => {
    model.setHosts([...hosts]);
  }, [model, hosts]);
  return <BotsRuntimeControls model={model} approvalPorts={approvalPorts} />;
}
