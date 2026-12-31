import { describe, expect, test } from "vitest";
import { formatSubscriptionNotificationBody } from "./notification.js";

const body = (hostPrompt?: "owner-only" | "parent-may-answer") =>
  formatSubscriptionNotificationBody({
    targetAgentId: "child",
    title: "Child",
    reason: "needs permission",
    lastAssistantMessage: null,
    permissionRequest: {
      id: "browser-press-1",
      provider: "claude",
      name: "browser_press",
      kind: "other",
      title: "Let this agent run a script on example.com?",
    },
    hostPrompt,
  });

describe("forwarded permission requests", () => {
  test("says plainly when only the owner can answer", () => {
    expect(body("owner-only")).toContain("Only the owner can answer this, in Amble.");
    expect(body("owner-only")).not.toContain("<permission-request>");
  });

  test("tells a parent the choices it has", () => {
    expect(body("parent-may-answer")).toContain("`once` or `session`");
    expect(body("parent-may-answer")).toContain("browser-press-1");
  });

  test("leaves the provider's own requests as they were", () => {
    expect(body()).toContain("Respond with `respond_to_permission` using");
    expect(body()).toContain("browser-press-1");
  });
});
