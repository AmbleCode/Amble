import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { OwnerLanSettingsPanel } from "./owner-lan-settings";
import { PreviewLanSettingsPanel } from "./lan-settings";

const fixture = vi.hoisted(() => ({
  owner: { lanState: vi.fn(), saveLan: vi.fn(), lanPin: vi.fn() },
  preview: { lanState: vi.fn(), saveLan: vi.fn() },
  restart: vi.fn(),
  copy: vi.fn(),
}));
// A finger is the primary pointer, as on a phone, so controls take their touch size. Control
// sizes are read when modules load, so this has to run before the imports.
vi.hoisted(() => {
  const original = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    const list = original(query);
    if (query !== "(pointer: coarse)") return list;
    return new Proxy(list, {
      get: (target, key) => {
        if (key === "matches") return true;
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
});
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => true,
  isElectronRuntimeMac: () => false,
  getDesktopHost: () => ({ remoteOwner: fixture.owner, clientPreview: fixture.preview }),
}));
vi.mock("@/desktop/daemon/desktop-daemon", () => ({ restartDesktopDaemon: fixture.restart }));
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.copy }));
// Exercise the shared host-verification panel with the shipped QR renderer.
vi.mock("react-native-svg", () =>
  vi.importActual<typeof import("react-native-svg")>(
    "react-native-svg/lib/module/ReactNativeSVG.web.js",
  ),
);

const network = { interfaceName: "Ethernet", address: "192.168.1.3" };
const initial = {
  saved: { enabled: false },
  effective: null,
  active: false,
  locked: false,
  restartRequired: false,
  choices: [network],
};

function button(container: HTMLElement, text: string) {
  const found = [...container.querySelectorAll<HTMLElement>('[role="button"],button')].find(
    (element) => element.textContent?.trim() === text,
  );
  expect(found, text).toBeDefined();
  return found!;
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

test.each([390, 1100])(
  "LAN controls preserve access boundaries and refresh at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    fixture.owner.lanState.mockResolvedValue(initial);
    fixture.preview.lanState.mockResolvedValue(initial);
    fixture.owner.saveLan.mockResolvedValue({
      ...initial,
      saved: { enabled: true, ...network, port: 6792 },
      restartRequired: true,
    });
    fixture.owner.lanPin.mockResolvedValue({
      kind: "amble-owner-lan-v1",
      serverId: "fixture-host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: network.address, port: 6822 },
    });
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    container.style.width = `${width - 32}px`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <>
            <section data-panel="owner">
              <OwnerLanSettingsPanel />
            </section>
            <section data-panel="preview">
              <PreviewLanSettingsPanel />
            </section>
          </>,
        ),
      );
      const owner = container.querySelector<HTMLElement>('[data-panel="owner"]')!;
      const preview = container.querySelector<HTMLElement>('[data-panel="preview"]')!;
      expect(owner.textContent).toContain("Nearby full host access");
      expect(preview.textContent).toContain("Nearby app viewing on this computer");
      expect(owner.textContent).not.toContain("Show host verification QR");
      expect(owner.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
      await click(owner.querySelector<HTMLElement>('[role="switch"]')!);
      expect(owner.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
      expect(preview.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("false");
      expect(owner.querySelector('[role="switch"]')?.textContent).toContain("Enabled");
      expect(preview.querySelector('[role="switch"]')?.textContent).toContain("Disabled");
      expect(owner.querySelector('[role="radio"]')?.getAttribute("aria-checked")).toBe("false");
      await click(owner.querySelector<HTMLElement>('[role="radio"]')!);
      expect(owner.querySelector('[role="radio"]')?.getAttribute("aria-checked")).toBe("true");
      await click(button(owner, "Save LAN settings"));
      expect(fixture.owner.saveLan).toHaveBeenCalledWith({ enabled: true, ...network, port: 6792 });
      expect(fixture.preview.saveLan).not.toHaveBeenCalled();
      expect(owner.textContent).toContain("Restarting the host interrupts active connections");
      expect(fixture.restart).not.toHaveBeenCalled();
      fixture.owner.lanState.mockResolvedValue({
        ...initial,
        saved: { enabled: true, ...network, port: 6822 },
        effective: { ...network, port: 6822 },
        active: true,
      });
      await click(button(owner, "Refresh LAN settings"));
      expect(
        owner.querySelector<HTMLInputElement>('[aria-label="Full Access LAN port"]')?.value,
      ).toBe("6822");
      expect(owner.textContent).toContain("Full Access LAN active");
      expect(owner.textContent).not.toContain(
        "scan this verification QR on the device before entering a pairing",
      );
      const collapsedVerification = button(owner, "Show host verification QR");
      expect(collapsedVerification.getAttribute("aria-expanded")).toBe("false");
      expect(collapsedVerification.getBoundingClientRect().width).toBeLessThan(
        owner.getBoundingClientRect().width,
      );
      await click(button(owner, "Show host verification QR"));
      expect(collapsedVerification.getAttribute("aria-expanded")).toBe("true");
      expect(owner.textContent).toContain(
        "scan this verification QR on the device before entering a pairing",
      );
      expect(owner.textContent).toContain(
        "The regular pairing QR already includes host verification.",
      );
      expect(owner.textContent).not.toContain("It grants full host access");
      await expect
        .poll(() => owner.querySelector('[aria-label="Host verification QR code"]'))
        .not.toBeNull();
      const verificationQr = owner.querySelector<HTMLElement>(
        '[aria-label="Host verification QR code"]',
      )!;
      const qrRect = verificationQr.getBoundingClientRect();
      const qrContainerRect = verificationQr.parentElement!.getBoundingClientRect();
      // Symmetric gaps prove the code sits in the middle of its card instead of
      // hugging the start edge.
      expect(
        Math.abs(qrRect.left - qrContainerRect.left - (qrContainerRect.right - qrRect.right)),
      ).toBeLessThanOrEqual(1);
      expect(container.scrollWidth).toBeLessThanOrEqual(width - 32);
      for (const control of owner.querySelectorAll<HTMLElement>(
        '[role="button"],[role="switch"],[role="radio"]',
      )) {
        expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      }
      await click(button(owner, "Copy host verification link"));
      expect(fixture.copy).toHaveBeenCalledWith(expect.stringContaining("amble://owner-lan#pin="));
      fixture.owner.lanPin.mockRejectedValue(new Error("fixture unavailable"));
      await click(button(owner, "Show host verification QR"));
      expect(owner.textContent).toContain("OWNER_LAN_UNAVAILABLE");
      expect(owner.textContent).not.toContain("Copy host verification link");
      fixture.preview.lanState.mockResolvedValue({
        ...initial,
        saved: { enabled: true, ...network, port: 6811 },
        effective: { ...network, port: 6811 },
        locked: true,
      });
      await click(button(preview, "Refresh LAN settings"));
      expect(
        preview.querySelector<HTMLInputElement>('[aria-label="LAN preview port"]')?.value,
      ).toBe("6811");
      expect(preview.textContent).toContain("Controlled by host launch settings");
      expect(preview.querySelector('[role="switch"]')?.getAttribute("aria-disabled")).toBe("true");
      expect(container.scrollWidth).toBeLessThanOrEqual(width - 32);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
