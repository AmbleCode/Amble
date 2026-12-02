import { expect, test } from "vitest";
import { providerSwitchingSource } from "./provider-switching.js";
import {
  activeConnectionSwitchingSource,
  connectionSwitchingSource,
  reconcileConnectionSwitchingSelection,
  selectConnectionSwitchingProviders,
  withConnectionSwitchingSelection,
} from "./connection-switching.js";

const account = { id: "work", cliAccountSource: "codex" as const, cliAccountKey: "home" };
const key = { id: "api", directKeySource: "codex" };
const foreign = { id: "other", directKeySource: "claude" };
const providers = [account, key, foreign];

test("compatible authentication methods share an adapter and service, retaining legacy sources", () => {
  expect(connectionSwitchingSource(account)).toBe("connections:codex");
  expect(connectionSwitchingSource(key)).toBe("connections:codex");
  expect(providerSwitchingSource(account)).toBe("cli:codex");
  expect(providerSwitchingSource(key)).toBe("codex");
  expect(connectionSwitchingSource(foreign)).toBe("connections:claude");
  expect(
    connectionSwitchingSource({ cliAccountSource: "opencode", cliAccountService: "openai" }),
  ).toBe(connectionSwitchingSource({ directKeySource: "opencode-provider-openai" }));
  expect(connectionSwitchingSource({ directKeySource: "opencode-provider-openai" })).not.toBe(
    connectionSwitchingSource(key),
  );
  expect(
    connectionSwitchingSource({ cliAccountSource: "opencode", cliAccountService: "../private" }),
  ).toBeUndefined();
});

test("unsaved combined lists retain the current authentication pool and its explicit exclusions", () => {
  expect(selectConnectionSwitchingProviders(providers, "connections:codex", undefined)).toEqual([
    account,
  ]);
  expect(
    selectConnectionSwitchingProviders(providers, "connections:codex", undefined, "codex"),
  ).toEqual([key]);
  expect(
    selectConnectionSwitchingProviders(providers, "connections:codex", { "cli:codex": [] }),
  ).toEqual([]);
  expect(activeConnectionSwitchingSource(account, undefined)).toBe("cli:codex");
  expect(activeConnectionSwitchingSource(key, undefined)).toBe("codex");
});

test.each([null, { "connections:codex": [] }, { "connections:codex": ["deleted", "other"] }])(
  "invalid, empty and foreign combined membership never broadens eligibility (%j)",
  (selection) =>
    expect(selectConnectionSwitchingProviders(providers, "connections:codex", selection)).toEqual(
      [],
    ),
);

test("explicit combined membership activates both directions and mirrors older host pools", () => {
  const selection = withConnectionSwitchingSelection(undefined, "connections:codex", [
    "work",
    "api",
  ]);
  expect(selection).toEqual({
    "connections:codex": ["work", "api"],
    "cli:codex": ["work", "api"],
    codex: ["work", "api"],
  });
  expect(activeConnectionSwitchingSource(account, selection)).toBe("connections:codex");
  expect(activeConnectionSwitchingSource(key, selection)).toBe("connections:codex");
  expect(selectConnectionSwitchingProviders(providers, "connections:codex", selection)).toEqual([
    account,
    key,
  ]);
});

test("an older client's removal or addition updates only its actual authentication pool", () => {
  const previous = withConnectionSwitchingSelection(undefined, "connections:codex", [
    "work",
    "api",
  ]);
  const removed = reconcileConnectionSwitchingSelection(
    previous,
    { ...previous, "cli:codex": [] },
    providers,
  );
  expect(removed["connections:codex"]).toEqual(["api"]);
  const added = reconcileConnectionSwitchingSelection(
    removed,
    { ...removed, "cli:codex": ["work"] },
    providers,
  );
  expect(added["connections:codex"]).toEqual(["work", "api"]);
  const empty = withConnectionSwitchingSelection(previous, "connections:codex", []);
  expect(
    reconcileConnectionSwitchingSelection(previous, empty, providers)["connections:codex"],
  ).toEqual([]);
});
