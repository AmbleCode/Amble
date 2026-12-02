import { describe, expect, it } from "vitest";
import { describeRemoteAgentTools, REMOTE_AGENT_TOOLS } from "./agent-tools";

describe("remote agent tool capabilities", () => {
  it("describes the execution host's real tool list", () => {
    expect(describeRemoteAgentTools()).toBe(
      "These agents can read, edit and create files in this project. Terminal commands aren't available.",
    );
    expect(describeRemoteAgentTools(true)).toBe(
      "These agents can read, edit and create files and control their own terminal sessions in this project.",
    );
  });

  it("names the tool it derives each ability from", () => {
    // A new tool on the host has to change what this line claims.
    expect(REMOTE_AGENT_TOOLS.map((tool) => tool.name)).toEqual([
      "read_file",
      "list_files",
      "grep",
      "edit_file",
      "write_file",
    ]);
  });
});
