import { useState, useSyncExternalStore } from "react";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import { openCloudAccountLifetime } from "./account-lifetime";

/** Callers key this owner when its client/source changes. */
export function useCloudAccountModel<Model extends { retire(): void; refresh(): Promise<unknown> }>(
  create: () => Model,
) {
  const [lifetime] = useState(() =>
    openCloudAccountLifetime({
      getGeneration: getAccountSessionGeneration,
      subscribeAccount: subscribeAccountSession,
      create,
    }),
  );
  return useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getSnapshot);
}
