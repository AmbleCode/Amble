import { describe, expect, test, vi } from "vitest";

import { WebAccessService } from "./service.js";

function createService(input: { enabled: boolean; relayConfigEnabled: boolean }) {
  let enabled = input.enabled;
  let relayConfigEnabled = input.relayConfigEnabled;
  const enableRelay = vi.fn(() => {
    relayConfigEnabled = true;
  });
  const setRelayEnabled = vi.fn();
  const saveEnabled = vi.fn((value: boolean) => {
    enabled = value;
  });
  const service = new WebAccessService({
    readEnabled: () => enabled,
    readRelayConfigEnabled: () => relayConfigEnabled,
    enableRelay,
    setRelayEnabled,
    saveEnabled,
  });
  return { service, setRelayEnabled, saveEnabled, enableRelay, current: () => enabled };
}

describe("WebAccessService", () => {
  test("relay is allowed only when host web access and the relay config both allow it", () => {
    expect(createService({ enabled: true, relayConfigEnabled: true }).service.relayAllowed()).toBe(
      true,
    );
    expect(createService({ enabled: false, relayConfigEnabled: true }).service.relayAllowed()).toBe(
      false,
    );
    expect(createService({ enabled: true, relayConfigEnabled: false }).service.relayAllowed()).toBe(
      false,
    );
    expect(
      createService({ enabled: false, relayConfigEnabled: false }).service.relayAllowed(),
    ).toBe(false);
  });

  test("turning web access off persists the gate and stops the relay", () => {
    const { service, setRelayEnabled, saveEnabled, current } = createService({
      enabled: true,
      relayConfigEnabled: true,
    });
    expect(service.setEnabled(false)).toEqual({ enabled: false });
    expect(saveEnabled).toHaveBeenCalledWith(false);
    expect(current()).toBe(false);
    expect(setRelayEnabled).toHaveBeenCalledWith(false);
  });

  test("explicit local enable restores the relay config as well as owner permission", () => {
    const blocked = createService({ enabled: false, relayConfigEnabled: false });
    blocked.service.setEnabled(true);
    expect(blocked.enableRelay).toHaveBeenCalledOnce();
    expect(blocked.service.localState()).toEqual({ enabled: true, relayConfigured: true });
    expect(blocked.setRelayEnabled).toHaveBeenCalledWith(true);

    const allowed = createService({ enabled: false, relayConfigEnabled: true });
    allowed.service.setEnabled(true);
    expect(allowed.setRelayEnabled).toHaveBeenCalledWith(true);
    expect(allowed.enableRelay).not.toHaveBeenCalled();
  });

  test("already allowed permission with disabled relay can explicitly enable the connection", () => {
    const { service, enableRelay, setRelayEnabled } = createService({
      enabled: true,
      relayConfigEnabled: false,
    });
    expect(service.localState()).toEqual({ enabled: true, relayConfigured: false });
    expect(enableRelay).not.toHaveBeenCalled();
    expect(() => service.requireInvitationRelay()).toThrow("WEB_ACCESS_UNAVAILABLE");
    service.setEnabled(true);
    expect(enableRelay).toHaveBeenCalledOnce();
    expect(setRelayEnabled).toHaveBeenCalledWith(true);
    expect(() => service.requireInvitationRelay()).not.toThrow();
  });

  test("launch-override refusal does not save permission or start the transport", () => {
    const { service, enableRelay, saveEnabled, setRelayEnabled } = createService({
      enabled: false,
      relayConfigEnabled: false,
    });
    enableRelay.mockImplementation(() => {
      throw new Error("launch override");
    });
    expect(() => service.setEnabled(true)).toThrow("launch override");
    expect(saveEnabled).not.toHaveBeenCalled();
    expect(setRelayEnabled).not.toHaveBeenCalled();
    expect(service.localState()).toEqual({ enabled: false, relayConfigured: false });
  });

  test("an ineffective config enable fails without claiming permission or readiness", () => {
    const { service, enableRelay, saveEnabled, setRelayEnabled } = createService({
      enabled: false,
      relayConfigEnabled: false,
    });
    enableRelay.mockImplementation(() => {});
    expect(() => service.setEnabled(true)).toThrow("WEB_ACCESS_UNAVAILABLE");
    expect(saveEnabled).not.toHaveBeenCalled();
    expect(setRelayEnabled).not.toHaveBeenCalled();
  });

  test("turning permission off never changes an explicitly disabled relay config", () => {
    const { service, enableRelay, setRelayEnabled } = createService({
      enabled: true,
      relayConfigEnabled: false,
    });
    service.setEnabled(false);
    expect(enableRelay).not.toHaveBeenCalled();
    expect(setRelayEnabled).toHaveBeenCalledWith(false);
    expect(() => service.requireInvitationRelay()).toThrow("WEB_ACCESS_UNAVAILABLE");
  });

  test("apply reconciles the live transport with the current gate", () => {
    const { service, setRelayEnabled } = createService({
      enabled: false,
      relayConfigEnabled: true,
    });
    service.apply();
    expect(setRelayEnabled).toHaveBeenCalledWith(false);
  });

  test("state exposes only the host-owned gate", () => {
    const { service } = createService({ enabled: true, relayConfigEnabled: false });
    expect(service.state()).toEqual({ enabled: true });
  });
});
