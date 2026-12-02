// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import {
  getParentAgentIdFromLabels,
  getOpenAgentTabLabel,
  hasOpenAgentTab,
  isDelegatedAgent,
  isOpenAgentTabLabel,
  PARENT_AGENT_ID_LABEL,
  AUTOMATIC_KEY_ORDER_LABEL,
  getAutomaticKeyOrder,
  orderAutomaticKeys,
} from "./agent-labels.js";

describe("agent label policy", () => {
  test("treats a non-empty parent agent label as delegation", () => {
    const labels = { [PARENT_AGENT_ID_LABEL]: " parent-agent \n" };

    expect(getParentAgentIdFromLabels(labels)).toBe("parent-agent");
    expect(isDelegatedAgent({ labels })).toBe(true);
  });

  test("ignores missing, empty, and non-string parent agent labels", () => {
    expect(isDelegatedAgent({ labels: {} })).toBe(false);
    expect(isDelegatedAgent({ labels: { [PARENT_AGENT_ID_LABEL]: "   " } })).toBe(false);
    expect(isDelegatedAgent({ labels: { [PARENT_AGENT_ID_LABEL]: 42 } })).toBe(false);
  });

  test("treats any true client-scoped open-tab label as open", () => {
    const desktopLabel = getOpenAgentTabLabel("desktop-client");
    const mobileLabel = getOpenAgentTabLabel("mobile-client");

    expect(hasOpenAgentTab({ [desktopLabel]: "false", [mobileLabel]: "true" })).toBe(true);
    expect(hasOpenAgentTab({ [desktopLabel]: "false", [mobileLabel]: "false" })).toBe(false);
    expect(hasOpenAgentTab({})).toBe(false);
  });

  test("recognizes only client-scoped open-tab labels", () => {
    expect(isOpenAgentTabLabel(getOpenAgentTabLabel("client-a"))).toBe(true);
    expect(isOpenAgentTabLabel("paseo.open-agent-tab")).toBe(false);
    expect(isOpenAgentTabLabel("custom.open-agent-tab.client-a")).toBe(false);
  });
});

describe("automatic key priority metadata", () => {
  test("reads bounded priorities and removes duplicates", () => {
    expect(
      getAutomaticKeyOrder({ [AUTOMATIC_KEY_ORDER_LABEL]: '["backup","main","backup"]' }),
    ).toEqual(["backup", "main"]);
  });
  test.each([
    undefined,
    "invalid",
    "{}",
    "[1]",
    '[""]',
    JSON.stringify(Array(101).fill("key")),
    JSON.stringify(["x".repeat(201)]),
  ])("ignores malformed or older metadata: %s", (value) => {
    expect(getAutomaticKeyOrder({ [AUTOMATIC_KEY_ORDER_LABEL]: value })).toEqual([]);
  });
  test("orders only eligible keys, appending new keys without mutating input", () => {
    const keys = [{ id: "main" }, { id: "backup" }, { id: "new" }];
    expect(
      orderAutomaticKeys(keys, ["deleted", "backup", "backup", "main"]).map((key) => key.id),
    ).toEqual(["backup", "main", "new"]);
    expect(keys.map((key) => key.id)).toEqual(["main", "backup", "new"]);
    expect(orderAutomaticKeys(keys)).toEqual(keys);
  });
});
