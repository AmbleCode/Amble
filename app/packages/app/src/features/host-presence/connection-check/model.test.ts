import { describe, expect, it, vi } from "vitest";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import { checkConnection, type CheckClient, type ConnectionCheckDeps, needsRepair } from "./model";

const host = { serverId: "srv_1" } as HostProfile;
const connection = { id: "c1", type: "directTcp", endpoint: "a:1" } as HostConnection;

function client(overrides: Partial<CheckClient> = {}): CheckClient {
  return {
    measureLatency: vi.fn(async () => 1),
    fetchAgents: vi.fn(async () => ({})),
    close: vi.fn(async () => undefined),
    ...overrides,
  };
}

function deps(
  connect: ConnectionCheckDeps["connect"],
  refusal: Partial<ReturnType<ConnectionCheckDeps["readRefusal"]>> = {},
): ConnectionCheckDeps {
  return {
    connect,
    readRefusal: () => ({ passwordProblem: null, refused: false, ...refusal }),
  };
}

const run = (input: ConnectionCheckDeps) => checkConnection({ host, connection }, input);

describe("checkConnection", () => {
  it("passes all three and closes its own connection", async () => {
    const open = client();
    const report = await run(deps(async () => ({ client: open, serverId: "srv_1" })));
    expect(Object.values(report).map((stage) => stage.status)).toEqual([
      "passed",
      "passed",
      "passed",
    ]);
    expect(open.close).toHaveBeenCalled();
  });

  it("names reachability when nothing answers", async () => {
    const report = await run(
      deps(async () => {
        throw new Error("Connection timed out");
      }),
    );
    expect(report.reach).toMatchObject({ status: "failed", problem: "unreachable" });
    expect(report.signIn.status).toBe("skipped");
    expect(report.live.status).toBe("skipped");
  });

  it("names sign-in when the computer refuses the password", async () => {
    const report = await run(
      deps(
        async () => {
          throw new Error("refused");
        },
        { passwordProblem: "incorrect_password", refused: true },
      ),
    );
    expect(report.reach.status).toBe("passed");
    expect(report.signIn).toMatchObject({ status: "failed", problem: "incorrectPassword" });
  });

  it("does not claim reachability when pairing is missing", async () => {
    const report = await run(
      deps(async () => {
        throw new Error("OWNER_REPAIR_REQUIRED");
      }),
    );
    expect(report.reach.status).toBe("skipped");
    expect(report.signIn).toMatchObject({ status: "failed", problem: "pairingRequired" });
  });

  it("fails sign-in when a different computer answers", async () => {
    const open = client();
    const report = await run(deps(async () => ({ client: open, serverId: "srv_2" })));
    expect(report.signIn).toMatchObject({ status: "failed", problem: "otherComputer" });
    expect(open.fetchAgents).not.toHaveBeenCalled();
  });

  it("names live updates when the open connection stops answering", async () => {
    const open = client({
      fetchAgents: vi.fn(async () => {
        throw new Error("timeout");
      }),
    });
    const report = await run(deps(async () => ({ client: open, serverId: "srv_1" })));
    expect(report.signIn.status).toBe("passed");
    expect(report.live).toMatchObject({ status: "failed", problem: "noAnswer" });
    expect(open.close).toHaveBeenCalled();
  });
});

describe("when a check leads to a repair", () => {
  const passed = { status: "passed" } as const;
  const failed = { status: "failed", problem: "unreachable", detail: null } as const;
  const skipped = { status: "skipped" } as const;
  const working = { reach: passed, signIn: passed, live: passed };
  const broken = { reach: failed, signIn: skipped, live: skipped };

  it("repairs only when no saved route works", () => {
    expect(needsRepair([broken, working])).toBe(false);
    expect(needsRepair([broken])).toBe(true);
    expect(needsRepair([])).toBe(true);
  });
});
