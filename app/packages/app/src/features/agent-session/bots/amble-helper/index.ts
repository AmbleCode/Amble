// Opening Amble Helper from the UI. Creation is separate from navigation so tests can exercise
// the device store without a route; both entry points call this one action.
import type { TFunction } from "i18next";
import { router } from "expo-router";
import { dotsRepository } from "../device-store";
import { ensureAmbleHelper } from "./model";

export * from "./model";

export async function openAmbleHelper(
  translate: TFunction,
  beforeNavigate?: () => void,
): Promise<{ id: string; created: boolean }> {
  const result = await ensureAmbleHelper({ repository: dotsRepository, translate });
  beforeNavigate?.();
  router.push({ pathname: "/dots", params: { specialist: result.id } });
  return result;
}
