// The Plan limits Home Screen widget is an iOS extension; desktop, web and Android keep the
// snapshot writer inactive.
import type { UsageWidgetSnapshot } from "./snapshot";

export async function writeUsageWidgetSnapshot(_snapshot: UsageWidgetSnapshot): Promise<boolean> {
  return false;
}
