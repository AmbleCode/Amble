import { describe, expect, it } from "vitest";
import {
  agentIdFromCommandLine,
  agentIdFromName,
  isMuseVersionedBinary,
  parseAgentLabel,
} from "./agents.js";
import {
  clearProcessSnapshotCache,
  findForegroundAgent,
  parsePosixProcessTable,
  parseWindowsProcessTable,
  type ProcessInfo,
} from "./agent-process.js";

describe("agent identity matching", () => {
  it("recognizes Grok, Muse Code and versioned Muse binaries", () => {
    expect(agentIdFromName("grok")).toBe("grok");
    expect(agentIdFromName("grok-build")).toBe("grok");
    expect(agentIdFromName("GROK.EXE")).toBe("grok");
    expect(agentIdFromName("muse")).toBe("muse");
    expect(agentIdFromName("muse-code")).toBe("muse");
    expect(agentIdFromName("muse-bin-0.1.0-R708.1")).toBe("muse");
    expect(agentIdFromName("C:\\Users\\x\\muse-bin-0.2.1-R1215.1.exe")).toBe("muse");
    expect(isMuseVersionedBinary("muse-binary")).toBe(false);
    expect(agentIdFromName("muse-bin")).toBeNull();
    expect(agentIdFromName("museum")).toBeNull();
    expect(parseAgentLabel("grok-build")).toBe("grok");
  });

  it("recognizes wrapped node and python processes", () => {
    expect(agentIdFromCommandLine("node", "node /home/u/.npm/bin/qwen --model qwen")).toBe("qwen");
    expect(
      agentIdFromCommandLine(
        "node.exe",
        "node.exe C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@qwen-code\\qwen-code\\dist\\index.js",
      ),
    ).toBe("qwen");
    expect(
      agentIdFromCommandLine(
        "node",
        "node /home/u/node_modules/@earendil-works/pi-coding-agent/dist/cli.js",
      ),
    ).toBe("pi");
    expect(agentIdFromCommandLine("python3", "python3 -m hermes")).toBe("hermes");
    expect(agentIdFromCommandLine("bash", "bash")).toBeNull();
  });

  it("ignores agent names that are only prompt arguments", () => {
    expect(agentIdFromCommandLine("bash", "bash -lc echo claude")).toBeNull();
    expect(agentIdFromCommandLine("node", "node /tmp/server.js claude")).toBeNull();
  });
});

describe("process snapshots", () => {
  it("parses POSIX ps rows", () => {
    const rows = parsePosixProcessTable(
      [
        "  100   1  100   100 /bin/zsh",
        "  101 100  101   101 node /usr/local/bin/grok",
        "  102 101  101   101 grok --resume abc",
      ].join("\n"),
    );
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({ pid: 101, ppid: 100, pgid: 101, tpgid: 101, name: "node" });
    expect(rows[2]?.name).toBe("grok");
  });

  it("parses Windows process JSON", () => {
    const rows = parseWindowsProcessTable(
      JSON.stringify([
        { ProcessId: 10, ParentProcessId: 4, Name: "pwsh.exe", CommandLine: "pwsh" },
        { ProcessId: 11, ParentProcessId: 10, Name: "grok.exe", CommandLine: "grok.exe" },
      ]),
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ pid: 11, ppid: 10, name: "grok.exe" });
  });

  it("selects a foreground Grok child over the shell", () => {
    const processes: ProcessInfo[] = [
      { pid: 100, ppid: 1, pgid: 100, tpgid: 101, name: "zsh", commandLine: "/bin/zsh" },
      {
        pid: 101,
        ppid: 100,
        pgid: 101,
        tpgid: 101,
        name: "grok",
        commandLine: "grok --resume 123",
      },
    ];
    expect(findForegroundAgent(processes, 100)?.agent).toBe("grok");
  });

  it("recognizes a versioned Muse binary", () => {
    const processes: ProcessInfo[] = [
      { pid: 100, ppid: 1, pgid: 100, tpgid: 101, name: "zsh", commandLine: "/bin/zsh" },
      {
        pid: 101,
        ppid: 100,
        pgid: 101,
        tpgid: 101,
        name: "muse-bin-0.2.1-R1215.1",
        commandLine: "muse-bin-0.2.1-R1215.1",
      },
    ];
    expect(findForegroundAgent(processes, 100)?.agent).toBe("muse");
  });

  it("works when the terminal itself is the agent process", () => {
    const processes: ProcessInfo[] = [
      { pid: 50, ppid: 1, pgid: 50, tpgid: 50, name: "muse", commandLine: "muse" },
    ];
    expect(findForegroundAgent(processes, 50)?.agent).toBe("muse");
  });

  it("does not treat a background process as the pane agent", () => {
    const processes: ProcessInfo[] = [
      { pid: 100, ppid: 1, pgid: 100, tpgid: 100, name: "zsh", commandLine: "/bin/zsh" },
      { pid: 101, ppid: 100, pgid: 101, tpgid: 100, name: "claude", commandLine: "claude" },
    ];
    expect(findForegroundAgent(processes, 100)).toBeNull();
  });
});

describe("clearProcessSnapshotCache", () => {
  it("can be cleared without throwing", () => {
    expect(() => clearProcessSnapshotCache()).not.toThrow();
  });
});
