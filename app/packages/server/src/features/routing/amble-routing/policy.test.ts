import { expect, test } from "vitest";
import {
  createRoutingPolicy,
  DEFAULT_ROUTING_POLICY_OPTIONS,
  type RoutingConnection,
} from "./policy.js";

const login = (providerId: string): RoutingConnection => ({
  providerId,
  service: "connections:codex",
  sessionOwner: `home:${providerId}`,
  credentialClass: "subscription",
  available: true,
});
const key = (providerId: string): RoutingConnection => ({
  providerId,
  service: "connections:codex",
  sessionOwner: `connection:${providerId}`,
  credentialClass: "api-key",
  available: true,
});

/**
 * The single place that pins the shipped defaults. If the owner flips a default, change
 * DEFAULT_ROUTING_POLICY_OPTIONS in policy.ts and this expectation; every other test names the
 * option it depends on.
 */
test("shipped defaults follow the legal review: attestation is the control", () => {
  expect(DEFAULT_ROUTING_POLICY_OPTIONS).toEqual({
    oneSubscriptionPerVendor: false,
    requireSeparateAccountAttestation: true,
  });
});

test.each([true, false])("oneSubscriptionPerVendor=%s", (enabled) => {
  const policy = createRoutingPolicy({ oneSubscriptionPerVendor: enabled });
  const connections = new Map([
    ["a", login("a")],
    ["b", login("b")],
  ]);
  const verdicts = policy.evaluateList({
    list: {
      entries: [
        { id: "1", providerId: "a" },
        { id: "2", providerId: "b" },
      ],
    },
    connections,
  });
  expect(verdicts.map((verdict) => verdict.autoRotation)).toEqual([
    "automatic",
    enabled ? "manual-only" : "automatic",
  ]);
});

test.each([true, false])("requireSeparateAccountAttestation=%s", (required) => {
  const policy = createRoutingPolicy({ requireSeparateAccountAttestation: required });
  const input = (separateAccount: boolean | undefined, reason: "rate" | "error") => ({
    from: { entry: { id: "1", providerId: "a" }, connection: key("a") },
    to: { entry: { id: "2", providerId: "b", separateAccount }, connection: key("b") },
    reason,
    limited: [],
  });
  expect(policy.allowSwitch(input(undefined, "rate")).allowed).toBe(!required);
  expect(policy.allowSwitch(input(true, "rate")).allowed).toBe(true);
  // Outages are never restricted.
  expect(policy.allowSwitch(input(undefined, "error")).allowed).toBe(true);
});

test("subscription logins of one vendor need the attestation after a limit, not an outage", () => {
  const policy = createRoutingPolicy({ requireSeparateAccountAttestation: true });
  const input = (separateAccount: boolean | undefined, reason: "usage" | "authentication") => ({
    from: { entry: { id: "1", providerId: "a" }, connection: login("a") },
    to: { entry: { id: "2", providerId: "b", separateAccount }, connection: login("b") },
    reason,
    limited: [],
  });
  expect(policy.allowSwitch(input(undefined, "usage")).allowed).toBe(false);
  expect(policy.allowSwitch(input(true, "usage")).allowed).toBe(true);
  expect(policy.allowSwitch(input(undefined, "authentication")).allowed).toBe(true);
});

test("the same account is never a second account: same connection or shared login home", () => {
  const policy = createRoutingPolicy({ requireSeparateAccountAttestation: true });
  const sameHome = { ...key("b"), sessionOwner: key("a").sessionOwner };
  expect(
    policy.allowSwitch({
      from: { entry: { id: "1", providerId: "a" }, connection: key("a") },
      to: { entry: { id: "2", providerId: "a" }, connection: key("a") },
      reason: "rate",
      limited: [],
    }).allowed,
  ).toBe(true);
  expect(
    policy.allowSwitch({
      from: { entry: { id: "1", providerId: "a" }, connection: key("a") },
      to: { entry: { id: "2", providerId: "b" }, connection: sameHome },
      reason: "rate",
      limited: [],
    }).allowed,
  ).toBe(true);
});

const withVendor = (providerId: string, vendor: string): RoutingConnection => ({
  ...key(providerId),
  service: vendor,
  vendor,
});
const entries = (...ids: string[]) => ids.map((id) => ({ id: `e-${id}`, providerId: id }));

test("two or more OpenRouter entries warn without blocking anything", () => {
  const policy = createRoutingPolicy({});
  const connections = new Map([
    ["o1", withVendor("o1", "openrouter")],
    ["o2", withVendor("o2", "openrouter")],
    ["k", key("k")],
  ]);
  expect(policy.listWarnings({ list: { entries: entries("o1", "k") }, connections })).toEqual([]);
  const warnings = policy.listWarnings({
    list: { entries: entries("o1", "k", "o2") },
    connections,
  });
  expect(warnings).toEqual([
    {
      code: "AMBLE_ROUTING_OPENROUTER_MULTIPLE",
      message:
        "OpenRouter doesn't allow one person to hold multiple accounts. Keys must all belong to the same account.",
      entryIds: ["e-o1", "e-o2"],
    },
  ]);
  // A warning is not a verdict: the entries stay automatic targets.
  expect(
    policy
      .evaluateList({ list: { entries: entries("o1", "o2") }, connections })
      .map((verdict) => verdict.autoRotation),
  ).toEqual(["automatic", "automatic"]);
});

test("disabled entries do not count, and two Copilot entries warn", () => {
  const policy = createRoutingPolicy({});
  const connections = new Map([
    ["c1", withVendor("c1", "github-copilot")],
    ["c2", withVendor("c2", "github-copilot")],
  ]);
  expect(
    policy.listWarnings({
      list: {
        entries: [
          { id: "a", providerId: "c1" },
          { id: "b", providerId: "c2", enabled: false },
        ],
      },
      connections,
    }),
  ).toEqual([]);
  expect(
    policy.listWarnings({ list: { entries: entries("c1", "c2") }, connections }).map((w) => w.code),
  ).toEqual(["AMBLE_ROUTING_COPILOT_MULTIPLE"]);
});

test("an omitted option uses the shipped default", () => {
  const policy = createRoutingPolicy({});
  expect(
    policy.allowSwitch({
      from: { entry: { id: "1", providerId: "a" }, connection: key("a") },
      to: { entry: { id: "2", providerId: "b" }, connection: key("b") },
      reason: "usage",
      limited: [],
    }).allowed,
  ).toBe(!DEFAULT_ROUTING_POLICY_OPTIONS.requireSeparateAccountAttestation);
});
