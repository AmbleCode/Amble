import { randomUUID } from "node:crypto";
import type { RemoteAccess } from "./access.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";

/** Public requests carry no secret. Only the IPC owner drain generates pairing codes. */
export class DirectPairingRequests {
  private pending: { id: string; expiresAt: number }[] = [];
  private attempts = 0;
  private resetAt = 0;
  request() {
    const now = Date.now();
    if (now >= this.resetAt) {
      this.attempts = 0;
      this.resetAt = now + 60000;
    }
    if (++this.attempts > 3) throw new Error("OWNER_PAIRING_RATE_LIMITED");
    this.pending = this.pending.filter((item) => item.expiresAt > now);
    if (this.pending.length >= 3) throw new Error("OWNER_PAIRING_RATE_LIMITED");
    this.pending.push({ id: randomUUID(), expiresAt: now + 60000 });
  }
  takeNotices() {
    const pending = this.pending;
    this.pending = [];
    return pending.filter((item) => item.expiresAt > Date.now());
  }
  take(access: RemoteAccess) {
    return this.takeNotices().map((item) => ({
      id: item.id,
      code: access.approve({ label: "Nearby device", permissions: [...OWNER_PERMISSIONS] }).code,
      expiresAt: Date.now() + 300000,
    }));
  }
}
