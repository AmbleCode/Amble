import { i18n } from "@/i18n/i18next";

void i18n;
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ kind: "loading" as "loading" | "none" }));
vi.mock("./queries", () => ({ useAgentUsageDetails: () => ({ kind: fixture.kind }) }));
vi.mock("./card", () => ({ UsageCard: () => null }));
vi.mock("./display", () => ({ useUsageDisplay: () => ({ display: "used" }) }));
import { AgentUsage } from "./agent-usage";

it("retains its default divider and lets the shared panel own the Usage boundary", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.kind = "loading";
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AgentUsage serverId="host" agentId="agent" refreshable />));
    expect(container.children).toHaveLength(2);
    expect(container.textContent).toBe("Loading usage...");
    await act(async () =>
      root.render(<AgentUsage serverId="host" agentId="agent" refreshable showDivider={false} />),
    );
    expect(container.children).toHaveLength(1);
    expect(container.textContent).toBe("Loading usage...");
    fixture.kind = "none";
    await act(async () => root.render(<AgentUsage serverId="host" agentId="agent" refreshable />));
    expect(container.children).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
