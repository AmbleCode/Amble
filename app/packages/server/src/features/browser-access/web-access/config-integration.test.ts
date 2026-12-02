import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";
import { WebAccessService } from "./service.js";

test.each([true, false])(
  "explicit local enable persists and reloads relay configuration (mutable=%s)",
  (mutable) => {
    const home = mkdtempSync(path.join(tmpdir(), "amble-web-enable-"));
    try {
      const persisted = loadPersistedConfig(home, undefined, { desktopManaged: true });
      expect(persisted.daemon?.relay?.enabled).toBe(false);
      const initial = MutableDaemonConfigSchema.parse({
        mcp: { injectIntoAgents: true },
        relay: { enabled: false },
      });
      const store = new DaemonConfigStore(home, initial, undefined, {
        relayEnabledMutable: mutable,
      });
      const transport = vi.fn();
      const service = new WebAccessService({
        readEnabled: () => store.getWebAccess(),
        readRelayConfigEnabled: () => store.get().relay?.enabled === true,
        enableRelay: () => {
          store.patchSync({ relay: { enabled: true } });
        },
        saveEnabled: (enabled) => store.saveWebAccess(enabled),
        setRelayEnabled: transport,
      });
      store.onFieldChange("relay.enabled", () => service.apply());
      expect(service.localState()).toEqual({ enabled: true, relayConfigured: false });
      service.apply();
      expect(transport).toHaveBeenLastCalledWith(false);
      if (!mutable) {
        expect(() => service.setEnabled(true)).toThrow("launch override");
        expect(loadPersistedConfig(home).daemon?.relay?.enabled).toBe(false);
        expect(transport).toHaveBeenCalledOnce();
        return;
      }
      service.setEnabled(true);
      expect(transport).toHaveBeenLastCalledWith(true);
      const saved = loadPersistedConfig(home);
      expect(saved.daemon?.relay?.enabled).toBe(true);
      expect(saved.daemon?.webAccess?.enabled).toBe(true);
      const restarted = new DaemonConfigStore(home, { ...initial, relay: saved.daemon?.relay });
      expect(restarted.getWebAccess()).toBe(true);
      expect(restarted.get().relay?.enabled).toBe(true);
      service.setEnabled(false);
      expect(transport).toHaveBeenLastCalledWith(false);
      // A paired client's mutable relay edit cannot bypass the host-owned block.
      store.patchSync({ relay: { enabled: false } });
      store.patchSync({ relay: { enabled: true } });
      expect(service.state()).toEqual({ enabled: false });
      expect(transport).toHaveBeenLastCalledWith(false);
      expect(() => service.requireInvitationRelay()).toThrow("WEB_ACCESS_UNAVAILABLE");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
);
