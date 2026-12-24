// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import type { ProviderAmbleToolsPolicy } from "@amble/protocol/provider-config";

import { isAmbleToolEnabled, resolveAmbleToolPolicy } from "./amble-tool-policy.js";

describe("Amble tool policy", () => {
  test("defaults to all Amble tools and resolves only the exact provider ID", () => {
    const customPolicy = {
      enabled: true,
      disabledTools: ["list_agents"],
    } satisfies ProviderAmbleToolsPolicy;

    expect(
      resolveAmbleToolPolicy("custom-claude", {
        claude: { ambleTools: { enabled: false } },
        "custom-claude": { ambleTools: customPolicy },
      }),
    ).toBe(customPolicy);
    expect(resolveAmbleToolPolicy("other-custom", { claude: { ambleTools: customPolicy } })).toBe(
      undefined,
    );
    expect(isAmbleToolEnabled(undefined, "list_agents")).toBe(true);
  });

  test("applies the provider gate and sparse disabled tools without filtering speak", () => {
    expect(isAmbleToolEnabled({ enabled: false }, "list_agents")).toBe(false);
    expect(isAmbleToolEnabled({ enabled: false }, "speak")).toBe(true);
    expect(
      isAmbleToolEnabled({ enabled: true, disabledTools: ["list_agents"] }, "list_agents"),
    ).toBe(false);
    expect(
      isAmbleToolEnabled({ enabled: true, disabledTools: ["list_agents"] }, "create_agent"),
    ).toBe(true);
  });

  test("desktop denylists use the new names without disabling Bot browser tools", () => {
    const policy = {
      enabled: true,
      disabledTools: ["desktop_click", "desktop_scroll", "desktop_request_app_access"],
    };
    expect(isAmbleToolEnabled(policy, "desktop_click")).toBe(false);
    expect(isAmbleToolEnabled(policy, "desktop_scroll")).toBe(false);
    expect(isAmbleToolEnabled(policy, "desktop_request_app_access")).toBe(false);
    expect(isAmbleToolEnabled(policy, "bot_browser_click")).toBe(true);
    expect(isAmbleToolEnabled(policy, "bot_browser_scroll")).toBe(true);
  });
});
