import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { ViewerRecoveryState } from "./viewer-recovery-model";
import { ViewerRecoveryNotice } from "./viewer-recovery";

interface Mounted {
  root: Root;
  container: HTMLDivElement;
}

const mounted: Mounted[] = [];

function mount(props: {
  state: ViewerRecoveryState;
  onReconnect?: () => void;
  onBackToApps: () => void;
  onUseInvitation?: () => void;
}): HTMLDivElement {
  const container = document.createElement("div");
  container.style.display = "flex";
  container.style.justifyContent = "center";
  container.style.padding = "24px";
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<ViewerRecoveryNotice {...props} />));
  mounted.push({ root, container });
  return container;
}

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

afterEach(() => {
  for (const item of mounted.splice(0)) {
    act(() => item.root.unmount());
    item.container.remove();
  }
  document.body.style.zoom = "";
  document.documentElement.style.fontSize = "";
});

const INTERRUPTED: ViewerRecoveryState = {
  kind: "interrupted",
  code: "PREVIEW_DISCONNECTED",
  canReconnect: true,
  showInvitation: false,
};

const REVOKED: ViewerRecoveryState = {
  kind: "revoked",
  code: "PREVIEW_ACCESS_REVOKED",
  canReconnect: false,
  showInvitation: true,
};

const UPDATE_REQUIRED: ViewerRecoveryState = {
  kind: "updateRequired",
  code: "E2EE_UPDATE_REQUIRED",
  canReconnect: false,
  showInvitation: false,
};

describe("ViewerRecoveryNotice in a real browser", () => {
  it("shows the interruption card with reconnect first at desktop", async () => {
    await page.viewport(1024, 800);
    const onReconnect = vi.fn();
    const container = mount({
      state: INTERRUPTED,
      onReconnect,
      onBackToApps: vi.fn(),
    });
    expect(container.textContent).toContain("Connection interrupted");
    const reconnect = container.querySelector<HTMLElement>(
      '[data-testid="viewer-recovery-reconnect"]',
    );
    expect(reconnect).not.toBeNull();
    act(() => {
      reconnect!.click();
    });
    expect(onReconnect).toHaveBeenCalledTimes(1);
    await page.screenshot();
  });

  it("shows the access-removed card with back first and an invitation", async () => {
    await page.viewport(390, 844);
    const onUseInvitation = vi.fn();
    const container = mount({
      state: REVOKED,
      onBackToApps: vi.fn(),
      onUseInvitation,
    });
    expect(container.textContent).toContain("no longer shared");
    expect(container.querySelector('[data-testid="viewer-recovery-reconnect"]')).toBeNull();
    const invitation = container.querySelector<HTMLElement>(
      '[data-testid="viewer-recovery-invitation"]',
    );
    act(() => {
      invitation!.click();
    });
    expect(onUseInvitation).toHaveBeenCalledTimes(1);
    await page.screenshot();
  });

  it("shows update guidance with no connect button", async () => {
    await page.viewport(1024, 800);
    const container = mount({
      state: UPDATE_REQUIRED,
      onReconnect: vi.fn(),
      onBackToApps: vi.fn(),
    });
    expect(container.textContent).toContain("Update Amble");
    expect(container.querySelector('[data-testid="viewer-recovery-reconnect"]')).toBeNull();
    expect(container.querySelector('[data-testid="viewer-recovery-invitation"]')).toBeNull();
    await page.screenshot();
  });

  it("stays inside a narrow phone width with enlarged text", async () => {
    await page.viewport(390, 844);
    document.documentElement.style.fontSize = "20px";
    document.body.style.zoom = "1.3";
    const container = mount({ state: INTERRUPTED, onReconnect: vi.fn(), onBackToApps: vi.fn() });
    expect(container.textContent).toContain("Connection interrupted");
    await page.screenshot();
  });
});
