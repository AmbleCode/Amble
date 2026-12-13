import type { HealthCategory } from "./settings";
import { PhoneDataError, type PhoneDataSources } from "./sources";

export async function requestHealthAccess(
  _categories: readonly HealthCategory[],
): Promise<boolean> {
  return false;
}

export const healthSource: PhoneDataSources["health"] = {
  summary: () =>
    Promise.reject(new PhoneDataError("unsupported", "Apple Health is only on iPhone.")),
};
