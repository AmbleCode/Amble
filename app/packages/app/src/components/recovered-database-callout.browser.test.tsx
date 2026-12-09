import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { i18n } from "@/i18n/i18next";

void i18n;

// The global native-icon stub is empty; render the matching web glyphs.
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: ((theme: typeof lightTheme) => Record<string, unknown>) | object) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(lightTheme)[key] })
          : styles,
    },
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
  };
});

import { clearAsyncStorageStub } from "../../test-stubs/async-storage";
import { SidebarCalloutProvider } from "@/contexts/sidebar-callout-context";
import { useSessionStore, type SessionState } from "@/stores/session-store";
import { RecoveredDatabaseCalloutSource } from "./recovered-database-callout-source";
import { SidebarCalloutSlot } from "./sidebar-callout-slot.web";

const copyPath = "/home/person/.amble/paseo.db.corrupt-2026-12-06T10-00-00-000Z";
const recoveredDatabase = {
  recoveredAt: "2026-12-06T10:00:00.000Z",
  quarantinedTo: copyPath,
  readable: true,
  restored: 12,
  unreadable: 1,
  tables: [{ name: "agent_message_queue", restored: 12, unreadable: 1 }],
};

function setHost(serverInfo: object | null) {
  useSessionStore.setState({
    sessions: { "host-1": { serverInfo } as unknown as SessionState },
  });
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function mount() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <SidebarCalloutProvider>
        <RecoveredDatabaseCalloutSource />
        <SidebarCalloutSlot />
      </SidebarCalloutProvider>,
    );
  });
}

async function unmount() {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
}

describe("recovered database callout", () => {
  beforeEach(() => {
    clearAsyncStorageStub();
    useSessionStore.setState({ sessions: {} });
  });
  afterEach(async () => {
    await unmount();
    useSessionStore.setState({ sessions: {} });
  });

  test("shows what was kept and where the copy is, as an alert", async () => {
    setHost({ serverId: "host-1", hostname: "desk", version: "0.2.5", recoveredDatabase });
    await mount();

    const alert = page.getByRole("alert");
    await expect.element(alert).toBeVisible();
    await expect.element(alert).toHaveTextContent("Amble recovered its saved data");
    await expect.element(alert).toHaveTextContent("Restored: 12");
    await expect.element(alert).toHaveTextContent(copyPath);
  });

  test("shows nothing for a computer that did not recover a database", async () => {
    setHost({ serverId: "host-1", hostname: "desk", version: "0.2.5" });
    await mount();
    expect(document.querySelector('[data-testid="recovered-database-callout"]')).toBeNull();
  });

  test("dismisses from the keyboard and stays dismissed after a reload", async () => {
    setHost({ serverId: "host-1", hostname: "desk", version: "0.2.5", recoveredDatabase });
    await mount();

    const dismiss = page.getByRole("button", { name: "Dismiss" });
    await expect.element(dismiss).toBeVisible();
    (dismiss.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => document.querySelector('[data-testid="recovered-database-callout"]'))
      .toBeNull();

    await unmount();
    await mount();
    // Give the stored dismissals time to load before judging the screen.
    await expect
      .poll(() => document.querySelector('[data-testid="recovered-database-callout"]'))
      .toBeNull();
  });

  test("a later recovery on the same computer shows again", async () => {
    setHost({ serverId: "host-1", hostname: "desk", version: "0.2.5", recoveredDatabase });
    await mount();
    await userEvent.click(page.getByRole("button", { name: "Dismiss" }));
    await expect
      .poll(() => document.querySelector('[data-testid="recovered-database-callout"]'))
      .toBeNull();

    await act(async () =>
      setHost({
        serverId: "host-1",
        hostname: "desk",
        version: "0.2.5",
        recoveredDatabase: { ...recoveredDatabase, recoveredAt: "2026-12-09T08:00:00.000Z" },
      }),
    );
    await expect.element(page.getByRole("alert")).toBeVisible();
  });
});
