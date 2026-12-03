import { expect, test } from "vitest";
import { autoComputerBinding } from "./auto-select";

const empty = { serverId: "host", workspaceId: null, source: null };
const workspaces = { workspaces: [{ id: "w1" }, { id: "w2" }] };
const sources = {
  sources: [
    { available: true, source: { kind: "host-browser" as const, browserId: "h" } },
    { available: false, source: { kind: "device-browser" as const, browserId: "off" } },
    { available: true, source: { kind: "device-browser" as const, browserId: "d" } },
  ],
};

test("takes the workspace the bot's chat runs in", () => {
  expect(
    autoComputerBinding({
      binding: empty,
      botWorkspaceId: "w2",
      workspaceCatalog: workspaces,
      catalog: null,
    }),
  ).toEqual({ ...empty, workspaceId: "w2" });
});

test("does not guess a workspace the computer does not list", () => {
  expect(
    autoComputerBinding({
      binding: empty,
      botWorkspaceId: "gone",
      workspaceCatalog: workspaces,
      catalog: null,
    }),
  ).toBeNull();
  expect(
    autoComputerBinding({
      binding: empty,
      botWorkspaceId: null,
      workspaceCatalog: workspaces,
      catalog: null,
    }),
  ).toBeNull();
});

test("then picks the first available Amble browser", () => {
  expect(
    autoComputerBinding({
      binding: { ...empty, workspaceId: "w1" },
      botWorkspaceId: "w1",
      workspaceCatalog: workspaces,
      catalog: sources,
    }),
  ).toEqual({ ...empty, workspaceId: "w1", source: { kind: "device-browser", browserId: "d" } });
});

test("never replaces a saved source", () => {
  const saved = {
    ...empty,
    workspaceId: "w1",
    source: { kind: "host-browser" as const, browserId: "h" },
  };
  expect(
    autoComputerBinding({
      binding: saved,
      botWorkspaceId: "w1",
      workspaceCatalog: workspaces,
      catalog: sources,
    }),
  ).toBeNull();
});

import { autoBindOnChatStart } from "./auto-select";

const hostBrowser = { available: true, source: { kind: "host-browser" as const } };
const none = () => [];

test("chat start: takes the chat's workspace and the host browser", () => {
  expect(
    autoBindOnChatStart({
      saved: null,
      serverId: "host",
      chatWorkspaceId: "hidden",
      browsers: () => [hostBrowser],
    }),
  ).toEqual({ serverId: "host", workspaceId: "hidden", source: { kind: "host-browser" } });
});

test("chat start: keeps the workspace even when no browser is offered", () => {
  expect(
    autoBindOnChatStart({
      saved: null,
      serverId: "host",
      chatWorkspaceId: "hidden",
      browsers: none,
    }),
  ).toEqual({ serverId: "host", workspaceId: "hidden", source: null });
});

test("chat start: never replaces a saved destination on this computer", () => {
  const saved = {
    serverId: "host",
    workspaceId: "mine",
    source: { kind: "host-browser" as const },
  };
  expect(
    autoBindOnChatStart({
      saved,
      serverId: "host",
      chatWorkspaceId: "hidden",
      browsers: () => [hostBrowser],
    }),
  ).toBeNull();
});

test("chat start: a destination for another computer is stale", () => {
  const saved = { serverId: "old", workspaceId: "w", source: null };
  expect(
    autoBindOnChatStart({
      saved,
      serverId: "host",
      chatWorkspaceId: "hidden",
      browsers: () => [hostBrowser],
    }),
  ).toEqual({ serverId: "host", workspaceId: "hidden", source: { kind: "host-browser" } });
});

test("chat start: does nothing without a computer or workspace", () => {
  expect(
    autoBindOnChatStart({ saved: null, serverId: null, chatWorkspaceId: "w", browsers: none }),
  ).toBeNull();
  expect(
    autoBindOnChatStart({ saved: null, serverId: "host", chatWorkspaceId: null, browsers: none }),
  ).toBeNull();
});
