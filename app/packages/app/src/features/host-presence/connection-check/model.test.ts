import { describe, expect, it, vi } from "vitest";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import {
  canAttemptAutoRepair,
  checkConnection,
  type CheckClient,
  type ConnectionCheckDeps,
  MAX_CONNECTION_REPAIR_ATTEMPTS,
  needsRepair,
  runAutoConnectionCheckAndRepair,
} from "./model";
import {
  clearKnownConnectedRoutes,
  recordConnectedRoute,
  resolvePreviouslyConnectedRoutes,
} from "./previous-routes";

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

describe("automatic repair on previous paths", () => {
  const passed = { status: "passed" } as const;
  const skipped = { status: "skipped" } as const;
  const working = { reach: passed, signIn: passed, live: passed };
  const unreachable = {
    reach: { status: "failed" as const, problem: "unreachable" as const, detail: null },
    signIn: skipped,
    live: skipped,
  };
  const refused = {
    reach: passed,
    signIn: { status: "failed" as const, problem: "refused" as const, detail: null },
    live: skipped,
  };

  it("blocks automatic repair for host refusals and auth/identity errors", () => {
    expect(canAttemptAutoRepair([unreachable])).toBe(true);
    expect(canAttemptAutoRepair([refused])).toBe(false);
    expect(canAttemptAutoRepair([working])).toBe(false);
  });

  it("selects only previously connected or preferred non-routed routes", () => {
    clearKnownConnectedRoutes();
    const profile = {
      serverId: "srv_1",
      preferredConnectionId: "c1",
      connections: [
        { id: "c1", type: "directTcp", endpoint: "a:1" },
        { id: "c2", type: "directTcp", endpoint: "b:2" },
        { id: "c3", type: "directTcp", endpoint: "c:3" },
        { id: "c4", type: "routed", originServerId: "srv_other" },
      ],
    } as HostProfile;
    recordConnectedRoute("srv_1", "c3");
    recordConnectedRoute("srv_1", "c4");
    const routes = resolvePreviouslyConnectedRoutes(profile, null);
    expect(routes.map((route) => route.id)).toEqual(["c1", "c3"]);
  });

  it("stops with zero repairs when there are no previously connected paths", async () => {
    const repair = vi.fn(async () => ({ connected: true }));
    const result = await runAutoConnectionCheckAndRepair(
      { routes: [], isAccessEnded: () => false },
      { check: vi.fn(), repair, wait: vi.fn(async () => undefined) },
    );
    expect(result.status).toBe("no_previous_routes");
    expect(repair).not.toHaveBeenCalled();
  });

  it("stops immediately when a check is refused by the host", async () => {
    const repair = vi.fn(async () => ({ connected: false }));
    const result = await runAutoConnectionCheckAndRepair(
      { routes: [connection], isAccessEnded: () => false },
      {
        check: vi.fn(async () => refused),
        repair,
        wait: vi.fn(async () => undefined),
      },
    );
    expect(result.status).toBe("blocked");
    expect(result.attempts).toBe(0);
    expect(repair).not.toHaveBeenCalled();
  });

  it("retries up to 5 times and stops once a previous route succeeds", async () => {
    let checks = 0;
    const repair = vi.fn(async () => ({ connected: checks >= 3 }));
    const wait = vi.fn(async () => undefined);
    const result = await runAutoConnectionCheckAndRepair(
      { routes: [connection], isAccessEnded: () => false },
      {
        check: vi.fn(async () => {
          checks += 1;
          return checks >= 4 ? working : unreachable;
        }),
        repair,
        wait,
      },
    );
    expect(result.status).toBe("connected");
    expect(result.attempts).toBe(3);
    expect(repair).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it("gives up after exactly 5 failed repair attempts", async () => {
    const repair = vi.fn(async () => ({ connected: false }));
    const wait = vi.fn(async () => undefined);
    const result = await runAutoConnectionCheckAndRepair(
      { routes: [connection], isAccessEnded: () => false },
      {
        check: vi.fn(async () => unreachable),
        repair,
        wait,
      },
    );
    expect(result.status).toBe("failed");
    expect(result.attempts).toBe(MAX_CONNECTION_REPAIR_ATTEMPTS);
    expect(repair).toHaveBeenCalledTimes(5);
    expect(wait).toHaveBeenCalledTimes(4);
  });
});
