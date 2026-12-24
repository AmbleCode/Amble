/* eslint-disable react/jsx-max-depth -- The sheet needs its app providers. */
/** The computer selector and the move notice, at phone and desktop width, with screenshots. */
import { composerHostEdges } from "../testing/real-composer-edges";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalProvider } from "@gorhom/portal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { ChatComputerSelector, ComputerMoveNotice, ComputerMoveProblemLine } from "./view";

// The shared native-only alias renders no modal; exercise the installed web sheet at phone width.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

const OUT = "../../../../../../../../output/bot-computer-fork";
const hosts = [
  { serverId: "laptop", label: "Laptop" },
  { serverId: "studio", label: "Studio PC" },
];
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  composerHostEdges.hosts = hosts.map((host) => ({
    ...host,
    appearance: {},
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
  }));
  container = document.createElement("div");
  Object.assign(container.style, {
    height: "100vh",
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-end",
    background: "#ffffff",
  });
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function show(children: React.ReactNode) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <PortalProvider>
          <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
        </PortalProvider>
      </QueryClientProvider>,
    ),
  );
}

const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
];

test.each(sizes)(
  "$name: the header selector lists the computers and reports the pick",
  async (size) => {
    await page.viewport(size.width, size.height);
    const picked: string[] = [];
    await show(
      <ChatComputerSelector
        hosts={hosts}
        serverId="laptop"
        disabled={false}
        onSelect={(id) => picked.push(id)}
      />,
    );
    await expect.element(page.getByTestId("bot-chat-computer")).toHaveTextContent("Laptop");
    await page.screenshot({ path: `${OUT}/${size.name}-1-selector.png` });
    await page.getByTestId("bot-chat-computer").click();
    await expect.element(page.getByTestId("bot-computer-option-studio")).toBeVisible();
    await page.screenshot({ path: `${OUT}/${size.name}-2-computers.png` });
    await page.getByTestId("bot-computer-option-studio").click();
    expect(picked).toEqual(["studio"]);
  },
);

test.each(sizes)("$name: the notice says what goes along and what stays", async (size) => {
  await page.viewport(size.width, size.height);
  const stay = vi.fn();
  await show(<ComputerMoveNotice from="Laptop" to="Studio PC" onStay={stay} />);
  await expect.element(page.getByText("Continue this chat on Studio PC")).toBeVisible();
  await expect
    .element(page.getByText(/Earlier messages go along as context for the Bot/))
    .toBeVisible();
  await expect
    .element(page.getByText(/Files and the Bot's memories on Laptop don't move/))
    .toBeVisible();
  await page.screenshot({ path: `${OUT}/${size.name}-3-continue.png` });
  await page.getByTestId("bot-chat-computer-stay").click();
  expect(stay).toHaveBeenCalledOnce();
});

test.each(sizes)("$name: a failed move says so in one line", async (size) => {
  await page.viewport(size.width, size.height);
  await show(
    <>
      <ComputerMoveProblemLine message="Studio PC is offline. This chat stays on Laptop." />
      <ChatComputerSelector hosts={hosts} serverId="laptop" disabled={false} onSelect={vi.fn()} />
    </>,
  );
  await expect.element(page.getByText(/Studio PC is offline/)).toBeVisible();
  await page.screenshot({ path: `${OUT}/${size.name}-4-offline.png` });
});
