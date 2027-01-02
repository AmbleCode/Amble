import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { DesktopElevatedInputBridge } from "@/desktop/host";
import { ElevatedInputSettings } from "./elevated-input-settings";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fixture = vi.hoisted(() => ({
  bridge: undefined as DesktopElevatedInputBridge | undefined,
  local: true,
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => (fixture.bridge ? { elevatedInput: fixture.bridge } : null),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => fixture.local,
  useLocalDaemonServerId: () => null,
}));

let root: Root;
let host: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  fixture.bridge = undefined;
  fixture.local = true;
});

const render = async () => {
  await act(async () => root.render(<ElevatedInputSettings serverId="host-1" />));
  await act(async () => undefined);
};
const phone = { id: "phone", name: "My phone", level: "standard" as const };

describe("Windows prompts settings", () => {
  test("renders nothing when the service does not answer", async () => {
    fixture.bridge = {
      available: vi.fn().mockResolvedValue({ available: false }),
      devices: vi.fn().mockResolvedValue([phone]),
      request: vi.fn(),
    };
    await render();
    expect(host.textContent).toBe("");
    expect(fixture.bridge.devices).not.toHaveBeenCalled();
  });

  test("renders nothing when the probe fails or the bridge is missing", async () => {
    fixture.bridge = {
      available: vi.fn().mockRejectedValue(new Error("boom")),
      devices: vi.fn().mockResolvedValue([phone]),
      request: vi.fn(),
    };
    await render();
    expect(host.textContent).toBe("");
    fixture.bridge = undefined;
    await render();
    expect(host.textContent).toBe("");
  });

  test("renders nothing for a computer that is not this one, without probing", async () => {
    fixture.local = false;
    fixture.bridge = {
      available: vi.fn().mockResolvedValue({ available: true }),
      devices: vi.fn().mockResolvedValue([phone]),
      request: vi.fn(),
    };
    await render();
    expect(host.textContent).toBe("");
    expect(fixture.bridge.available).not.toHaveBeenCalled();
  });

  test("a present service without level calls adds no control", async () => {
    fixture.bridge = { available: vi.fn().mockResolvedValue({ available: true }) };
    await render();
    expect(host.textContent).toBe("");
  });

  test("a raise shows the code and leaves the saved level until the service reports it", async () => {
    const devices = vi.fn().mockResolvedValue([phone]);
    const request = vi
      .fn()
      .mockResolvedValue({ status: "approve", code: "ABCD-1234-WXYZ-5678-9ABC-DEFG" });
    fixture.bridge = {
      available: vi.fn().mockResolvedValue({ available: true }),
      devices,
      request,
    };
    await render();
    await expect.element(page.getByText("Windows prompts", { exact: true })).toBeVisible();
    await page.getByTestId("elevated-input-level-phone-security-prompts").click();
    expect(request).toHaveBeenCalledWith("phone", "security-prompts");
    await expect.element(page.getByText("Approve on the computer")).toBeVisible();
    await expect.element(page.getByText("Code ABCD-1234-WXYZ-5678-9ABC-DEFG")).toBeVisible();
    // Still Standard in the control: nothing reported a change.
    const standard = page.getByTestId("elevated-input-level-phone-standard").element();
    expect(standard.getAttribute("aria-selected") ?? standard.getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  test("a failed request says so and shows no code", async () => {
    fixture.bridge = {
      available: vi.fn().mockResolvedValue({ available: true }),
      devices: vi.fn().mockResolvedValue([phone]),
      request: vi.fn().mockResolvedValue({ status: "failed" }),
    };
    await render();
    await page.getByTestId("elevated-input-level-phone-administrator-windows").click();
    await expect.element(page.getByText("Could not change. Try again.")).toBeVisible();
    expect(host.textContent).not.toContain("Approve on the computer");
  });
});
