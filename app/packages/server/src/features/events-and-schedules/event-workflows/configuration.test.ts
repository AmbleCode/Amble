import { expect, test } from "vitest";
import { reviewedConversationConfiguration } from "./configuration.js";
const config = {
  provider: "codex-reviewed-account",
  cwd: "/approved-fixture",
  model: "selected-model",
  modeId: "always-ask",
  thinkingOptionId: "low",
};
test("selected alias/model/permission definition is fingerprinted without substituting a host default", () => {
  const selected = {
    extends: "codex",
    label: "Reviewed account",
    env: { AMBLE_FAKE_ACCOUNT_POLICY: "selected" },
  };
  const first = reviewedConversationConfiguration(config, selected);
  expect(first).toMatchObject({
    provider: "codex-reviewed-account",
    model: "selected-model",
    mode: "always-ask",
  });
  expect(first.hash).not.toBe(reviewedConversationConfiguration(config, { enabled: true }).hash);
  expect(first.hash).not.toBe(
    reviewedConversationConfiguration(config, {
      ...selected,
      env: { AMBLE_FAKE_ACCOUNT_POLICY: "changed" },
    }).hash,
  );
});
test.each([
  { providerOptions: { apiKey: "synthetic-private-fixture" } },
  {
    mcpServers: {
      fixture: { command: "unused-fixture", env: { TOKEN: "synthetic-private-fixture" } },
    },
  },
])("credential-bearing per-conversation overrides remain unavailable", (override) => {
  expect(() => reviewedConversationConfiguration({ ...config, ...override }, {})).toThrow(
    "event_workflow_unavailable",
  );
});
