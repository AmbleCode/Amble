import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HostApp } from "@getpaseo/protocol/host-apps";

const fixture = vi.hoisted(() => ({
  supported: true,
  reason: undefined as string | undefined,
  fail: false,
  calls: 0,
  client: { listHostApps: vi.fn() },
  otherClient: { listHostApps: vi.fn() },
  apps: [
    {
      id: "app-chrome",
      name: "Google Chrome",
      target: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      iconDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
    { id: "app-unity", name: "Unity Hub", target: "C:\\Program Files\\Unity Hub\\Unity Hub.exe" },
  ] as HostApp[],
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: (serverId: string) =>
    serverId === "other" ? fixture.otherClient : fixture.client,
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return { ...actual, useTranslation: () => ({ t: (key: string) => key }) };
});

vi.mock("@/components/adaptive-modal-sheet", async () => {
  const React = await import("react");
  interface MockSearch {
    onChange: (value: string) => void;
    testID?: string;
    placeholder?: string;
  }
  function MockSearchInput({ search }: { search: MockSearch }) {
    const handleChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => search.onChange(event.target.value),
      [search],
    );
    return React.createElement("input", {
      "data-testid": search.testID,
      placeholder: search.placeholder,
      onChange: handleChange,
    });
  }
  function MockAdaptiveModalSheet({
    children,
    header,
  }: {
    children?: React.ReactNode;
    header?: { title: string; search?: MockSearch };
  }) {
    return React.createElement(
      "div",
      null,
      header?.title ? React.createElement("h2", null, header.title) : null,
      header?.search ? React.createElement(MockSearchInput, { search: header.search }) : null,
      children,
    );
  }
  return { AdaptiveModalSheet: MockAdaptiveModalSheet };
});

import { HostAppPickerSheet } from "./picker-sheet";

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

/** React tracks the last rendered value; the native setter keeps its onChange firing. */
function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("HostAppPickerSheet", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    fixture.supported = true;
    fixture.reason = undefined;
    fixture.fail = false;
    fixture.calls = 0;
    fixture.client.listHostApps.mockImplementation(async () => {
      fixture.calls += 1;
      if (fixture.fail) throw new Error("unavailable");
      return { supported: fixture.supported, reason: fixture.reason, apps: fixture.apps };
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("lists the host's apps with their icons and reports the chosen app", async () => {
    const onSelect = vi.fn();
    await act(async () => {
      root.render(<HostAppPickerSheet serverId="host" onClose={vi.fn()} onSelect={onSelect} />);
    });
    await act(flush);

    expect(container.textContent).toContain("Google Chrome");
    expect(container.textContent).toContain("Unity Hub");
    expect(container.textContent).toContain("C:\\Program Files\\Unity Hub\\Unity Hub.exe");
    // The app with an extracted icon renders an image; the other falls back to a glyph.
    expect(container.querySelector('[data-testid="host-app-icon-app-chrome"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="host-app-icon-app-unity"]')).toBeNull();

    await act(async () =>
      container
        .querySelector<HTMLElement>('[data-testid="host-app-row-app-unity"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: "app-unity", name: "Unity Hub" }),
    );
  });

  it("filters by name and target", async () => {
    await act(async () => {
      root.render(<HostAppPickerSheet serverId="host" onClose={vi.fn()} onSelect={vi.fn()} />);
    });
    await act(flush);

    const search = container.querySelector<HTMLInputElement>(
      '[data-testid="host-app-picker-search"]',
    );
    await act(async () => {
      if (search) typeInto(search, "unity");
    });
    expect(container.textContent).toContain("Unity Hub");
    expect(container.textContent).not.toContain("Google Chrome");

    await act(async () => {
      if (search) typeInto(search, "chrome.exe");
    });
    expect(container.textContent).toContain("Google Chrome");
    expect(container.textContent).not.toContain("Unity Hub");

    await act(async () => {
      if (search) typeInto(search, "nothing-matches");
    });
    expect(container.querySelector('[data-testid="host-app-picker-empty"]')).not.toBeNull();
  });

  it("shows the host's unsupported reason instead of an empty list", async () => {
    fixture.supported = false;
    fixture.reason = "App browsing is not available on this host yet.";
    await act(async () => {
      root.render(<HostAppPickerSheet serverId="host" onClose={vi.fn()} onSelect={vi.fn()} />);
    });
    await act(flush);
    expect(container.textContent).toContain("App browsing is not available on this host yet.");
    expect(container.textContent).not.toContain("Google Chrome");
  });

  it("recovers from a failed pass when Retry is pressed", async () => {
    fixture.fail = true;
    await act(async () => {
      root.render(<HostAppPickerSheet serverId="host" onClose={vi.fn()} onSelect={vi.fn()} />);
    });
    await act(flush);
    expect(container.querySelector('[data-testid="host-app-picker-error"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Google Chrome");

    fixture.fail = false;
    const retry = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("browseRetry"),
    );
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    await act(flush);
    expect(container.textContent).toContain("Google Chrome");
  });
  it("retries an enumeration failure returned by the host", async () => {
    fixture.supported = false;
    fixture.reason = "The host could not list its installed applications.";
    await act(async () =>
      root.render(<HostAppPickerSheet serverId="host" onClose={vi.fn()} onSelect={vi.fn()} />),
    );
    expect(container.textContent).toContain(fixture.reason);
    fixture.supported = true;
    const retry = Array.from(container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("browseRetry"),
    );
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    expect(container.textContent).toContain("Google Chrome");
  });

  it("loads the selected host and ignores the previous host's delayed response", async () => {
    let finishOld!: (value: unknown) => void;
    fixture.client.listHostApps.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    fixture.otherClient.listHostApps.mockResolvedValue({
      supported: true,
      apps: [{ id: "mac", name: "Mac Notes", target: "/Applications/Notes.app" }],
    });
    const select = vi.fn();
    await act(async () =>
      root.render(<HostAppPickerSheet serverId="host" onClose={vi.fn()} onSelect={select} />),
    );
    await act(async () =>
      root.render(<HostAppPickerSheet serverId="other" onClose={vi.fn()} onSelect={select} />),
    );
    expect(container.textContent).toContain("Mac Notes");
    await act(async () => finishOld({ supported: true, apps: fixture.apps }));
    expect(container.textContent).not.toContain("Google Chrome");
    expect(container.textContent).toContain("Mac Notes");
    await act(async () =>
      container.querySelector<HTMLElement>('[data-testid="host-app-row-mac"]')?.click(),
    );
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ target: "/Applications/Notes.app" }),
    );
  });
});
