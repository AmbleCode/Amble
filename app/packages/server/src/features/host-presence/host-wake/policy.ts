/**
 * Per-device wake permission. Default off, isolated per device id, revoked by setting
 * the flag false, and never widened by pairing. Legacy `DeviceWakePolicy` used a
 * WeakSet keyed on the live connection object; the foundation owner keys on the stable
 * paired-device id so the permission survives reconnects while the host stays online.
 */
export class HostWakePolicy {
  private readonly permissions = new Set<string>();

  allowed(deviceId: string): boolean {
    return this.permissions.has(deviceId);
  }

  set(deviceId: string, allowed: boolean): void {
    if (allowed) this.permissions.add(deviceId);
    else this.permissions.delete(deviceId);
  }

  forget(deviceId: string): void {
    this.permissions.delete(deviceId);
  }

  clear(): void {
    this.permissions.clear();
  }
}
