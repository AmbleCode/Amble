import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import {
  connectorAvailabilityPath,
  getAgentConnectorAvailability,
  isConnectorDisabledForAgent,
  readConnectorAvailability,
  setAgentConnectorAvailability,
} from "./availability.js";
import {
  connectorIdForToolCall,
  connectorIdFromServerName,
  connectorServersForIds,
  isConnectorServer,
} from "../plan/index.js";

const dirs: string[] = [];
function tempHome(): string {
  const dir = createTempDirSync("amble-avail-");
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) {
    removeTempDirSync(dirs.pop()!);
  }
});

describe("per-agent connector availability store", () => {
  it("keeps connectors available by default when no file exists", () => {
    const home = tempHome();
    expect(readConnectorAvailability(home).fileState).toBe("missing");
    expect(isConnectorDisabledForAgent(home, "agent-a", "gmail")).toBe(false);
    expect(getAgentConnectorAvailability(home, "agent-a")).toEqual({
      fileState: "missing",
      disabledConnectorIds: [],
    });
  });

  it("disables a connector for one agent without affecting other agents", () => {
    const home = tempHome();
    const off = setAgentConnectorAvailability(home, "agent-a", "gmail", false);
    expect(off.ok).toBe(true);
    expect(isConnectorDisabledForAgent(home, "agent-a", "gmail")).toBe(true);
    expect(isConnectorDisabledForAgent(home, "agent-b", "gmail")).toBe(false);
    expect(isConnectorDisabledForAgent(home, "agent-a", "linear")).toBe(false);

    const on = setAgentConnectorAvailability(home, "agent-a", "gmail", true);
    expect(on.ok).toBe(true);
    expect(isConnectorDisabledForAgent(home, "agent-a", "gmail")).toBe(false);
    expect(getAgentConnectorAvailability(home, "agent-a").disabledConnectorIds).toEqual([]);
  });

  it("fails closed when the availability file is unreadable and refuses to overwrite it", () => {
    const home = tempHome();
    const file = connectorAvailabilityPath(home);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "{not valid json", "utf8");

    expect(readConnectorAvailability(home).fileState).toBe("unreadable");
    expect(isConnectorDisabledForAgent(home, "agent-a", "gmail")).toBe(true);
    expect(isConnectorDisabledForAgent(home, "agent-b", "github")).toBe(true);
    expect(setAgentConnectorAvailability(home, "agent-a", "gmail", true)).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });

  it("rejects invalid agent or connector identifiers", () => {
    const home = tempHome();
    expect(setAgentConnectorAvailability(home, "../escape", "gmail", false)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(setAgentConnectorAvailability(home, "agent-a", "Bad_ID", false)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });
});

describe("managed connector server names for single and multiple accounts", () => {
  const servers: Record<string, McpServerConfig> = {
    "amble-connector-github": { type: "http", url: "https://api.githubcopilot.com/mcp/" },
    "amble-connector-github--acc-1234abcd": {
      type: "http",
      url: "https://api.githubcopilot.com/mcp/",
    },
    "amble-connector-linear": { type: "http", url: "https://mcp.linear.app/mcp" },
    "custom-server": { type: "http", url: "https://example.com/mcp" },
  };

  it("parses default and extra-account server names", () => {
    expect(connectorIdFromServerName("amble-connector-github")).toBe("github");
    expect(connectorIdFromServerName("amble-connector-github--acc-1234abcd")).toBe("github");
    expect(connectorIdFromServerName("amble-connector-google-drive--acc-deadbeef")).toBe(
      "google-drive",
    );
    expect(connectorIdFromServerName("custom-server")).toBeNull();
    expect(connectorIdFromServerName("amble-connector-github--bad/id")).toBeNull();
  });

  it("treats extra-account servers as managed connector servers for plan and agent enforcement", () => {
    expect(isConnectorServer("amble-connector-github", servers["amble-connector-github"]!)).toBe(
      true,
    );
    expect(
      isConnectorServer(
        "amble-connector-github--acc-1234abcd",
        servers["amble-connector-github--acc-1234abcd"]!,
      ),
    ).toBe(true);
    expect(isConnectorServer("custom-server", servers["custom-server"]!)).toBe(false);

    const stripped = Object.keys(connectorServersForIds(servers, new Set(["github"])));
    expect(stripped.sort()).toEqual([
      "amble-connector-github",
      "amble-connector-github--acc-1234abcd",
    ]);
  });

  it("matches attempted tool calls across default, extra-account, and underscored names", () => {
    expect(
      connectorIdForToolCall({ name: "mcp__amble-connector-github__delete_repo" }, servers),
    ).toBe("github");
    expect(
      connectorIdForToolCall(
        { name: "mcp__amble-connector-github--acc-1234abcd__create_issue" },
        servers,
      ),
    ).toBe("github");
    expect(
      connectorIdForToolCall({ name: "mcp__amble_connector_github__list_issues" }, servers),
    ).toBe("github");
    expect(
      connectorIdForToolCall(
        {
          name: "create_issue",
          mcp: { server: "amble-connector-github--acc-1234abcd", tool: "create_issue" },
        },
        servers,
      ),
    ).toBe("github");
    expect(connectorIdForToolCall({ name: "mcp__custom-server__ping" }, servers)).toBeNull();
  });
});
