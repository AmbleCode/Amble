import type { TFunction } from "i18next";
import { otherDeviceName } from "./device-name";

/** "From Study Mac · Edited by Phone, 14:05": only what is worth telling this device. */
export function deviceLabel(
  item: { deviceName?: string; editedBy?: string; editedAt?: string },
  t: TFunction,
): string | null {
  const parts: string[] = [];
  const from = otherDeviceName(item.deviceName);
  if (from) parts.push(t("heldQueue.fromDevice", { device: from }));
  if (item.editedBy) {
    const at = item.editedAt ? new Date(item.editedAt) : null;
    const time = at?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) ?? "";
    parts.push(t("heldQueue.editedBy", { device: item.editedBy, time }));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
