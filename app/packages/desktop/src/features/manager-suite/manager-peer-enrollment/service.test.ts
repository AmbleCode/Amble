import { describe, expect, it, vi } from "vitest";
import {
  ManagerEnrollmentProofSchema,
  ManagerPeerManagementInputSchema,
  ManagerPeerManagementResultSchema,
  type ManagerPeerManagementInput,
  type ManagerPeerManagementResult,
} from "@getpaseo/protocol/manager-peer-management";
import { ManagerPeerBindingSchema } from "@getpaseo/protocol/manager-peer";
import { ManagerPeerEnrollment, type ManagerPeerEndpoint } from "./service.js";

const sourcePin = Buffer.alloc(32, 1).toString("base64");
const targetPin = Buffer.alloc(32, 2).toString("base64");
const digest = "a".repeat(64);
const limits = { maxConcurrentWorkers: 1, runningSeconds: 60, reportedCostUsd: null };
const resource = { provider: "claude", model: "configured" };
const placement = { hostId: "target", projectId: "project", workspaceId: "workspace" };
const item = {
  taskId: "task",
  managerId: "manager",
  proposalDigest: digest,
  targetHostId: "target",
  targetProjectId: "project",
  targetWorkspaceId: "workspace",
};
const challenge = {
  version: 1 as const,
  id: "challenge",
  nonce: sourcePin,
  sourceHostId: "source",
  sourcePin,
  sourceTaskId: "task",
  proposalDigest: digest,
  targetHostId: "target",
  targetPin,
  targetProjectId: "project",
  targetWorkspaceId: "workspace",
  targetPrincipal: { principalId: "owner", generation: "grant" },
  issuedAt: 1,
  expiresAt: 5001,
};
const proof = ManagerEnrollmentProofSchema.parse({
  challenge,
  sourceIssuer: { principalId: "source-owner", generation: "source-grant" },
  mac: digest,
  enrollment: {
    version: 1,
    sourceHostId: "source",
    sourcePin,
    targetHostId: "target",
    targetPin,
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    task: {
      id: "task",
      managerId: "manager",
      request: "Create report",
      outcome: "Reviewed report",
      approved: {
        proposalRevision: 1,
        proposalDigest: digest,
        approvedAt: "2026-10-13T00:00:00.000Z",
        requestId: "human-approval",
      },
      proposal: {
        revision: 1,
        digest,
        title: "Report",
        outcome: "Reviewed report",
        projects: [{ ...placement, name: "Project", hostName: "Target" }],
        teamId: "team",
        teamName: "Team",
        teamPurpose: "Report",
        sources: [],
        manifestRevision: 1,
        sourceEvidence: [],
        steps: [
          {
            id: "step",
            specialistId: "worker",
            title: "Write",
            objective: "Write report",
            ...placement,
            resource,
            dependencyIds: [],
            dependencyFailure: "block",
            expectedOutputs: ["report.md"],
            completionCriteria: ["Report saved"],
          },
        ],
        reviewer: {
          specialistId: "reviewer",
          role: "Review",
          ...placement,
          resource,
          criteria: ["Check report"],
        },
        limits,
        output: { ...placement, path: "report.md" },
      },
    },
  },
});
const binding = ManagerPeerBindingSchema.parse({
  version: 1,
  grantId: "binding",
  generation: 1,
  sourceHostId: "source",
  sourcePin,
  targetHostId: "target",
  targetPin,
  sourceTaskId: "task",
  sourceManagerId: "manager",
  proposalRevision: 1,
  proposalDigest: digest,
  envelopeDigest: digest,
  resourcesDigest: digest,
  targetProjectId: "project",
  targetWorkspaceId: "workspace",
  targetTaskId: "delegated",
});

function fixture() {
  const trace: Array<{ host: string; input: ManagerPeerManagementInput; requestId: string }> = [];
  let targets = [item];
  let challenges = 0;
  let knowledge: Array<{ requestId: string; targetHostId: string; sourceIds: string[] }> = [];
  let endpoints: ManagerPeerEndpoint[];
  const current = { source: true, target: true };
  const ready = { source: true, target: true };
  let targetOverride:
    | ((input: ManagerPeerManagementInput) => Promise<ManagerPeerManagementResult | undefined>)
    | undefined;
  let sourceOverride: typeof targetOverride;
  const close = { source: vi.fn(async () => {}), target: vi.fn(async () => {}) };
  function endpoint(host: "source" | "target"): ManagerPeerEndpoint {
    const pin = host === "source" ? sourcePin : targetPin;
    return {
      hostId: host,
      identity: host,
      ...(host === "target"
        ? {
            pin,
            route: {
              offer: {
                serverId: host,
                daemonPublicKeyB64: pin,
                relayEndpoint: "relay.example",
                relayUseTls: true,
              },
            },
          }
        : {}),
      isCurrent: async () => current[host],
      open: vi.fn(async () => ({
        isReady: () => ready[host],
        close: close[host],
        managerPeer: async (input: ManagerPeerManagementInput, requestId: string) => {
          ManagerPeerManagementInputSchema.parse(input);
          trace.push({ host, input, requestId });
          const overridden =
            host === "target" ? await targetOverride?.(input) : await sourceOverride?.(input);
          if (overridden) return ManagerPeerManagementResultSchema.parse(overridden);
          let result: ManagerPeerManagementResult;
          switch (input.action) {
            case "catalogue":
              result = {
                kind: "catalogue",
                catalogue: {
                  hostId: host,
                  publicPin: pin,
                  projects: [],
                  resources: [resource],
                  limits,
                  incomplete: false,
                  readAt: "2026-10-13T00:00:00.000Z",
                },
              };
              break;
            case "pendingEnrollments":
              result = {
                kind: "pending",
                sourceHostId: host,
                sourcePin: pin,
                targets: host === "source" ? targets : [],
                knowledge: host === "source" ? knowledge : [],
              };
              break;
            case "challenge":
              result = {
                kind: "challenge",
                challenge:
                  challenges++ === 0 ? challenge : { ...challenge, id: `challenge-${challenges}` },
              };
              break;
            case "proveEnrollment":
              result = { kind: "proof", proof: { ...proof, challenge: input.challenge } };
              break;
            case "enroll":
              result = { kind: "binding", binding };
              break;
            case "lookupEnrollment":
              result = { kind: "binding", binding };
              break;
            case "selectedKnowledge":
              result = {
                kind: "knowledge",
                evidence: input.sourceIds.map((sourceId) => ({
                  sourceId,
                  ...placement,
                  selectionRevision: 1,
                  manifestRevision: 1,
                  availability: "available",
                  limited: false,
                  passages: [],
                })),
              };
              break;
            case "saveLink":
              targets = [];
              result = { kind: "saved" };
              break;
            case "saveKnowledge":
              knowledge = [];
              result = { kind: "saved" };
              break;
            default:
              result = { kind: "saved" };
          }
          return ManagerPeerManagementResultSchema.parse(result);
        },
      })),
    };
  }
  endpoints = [endpoint("source"), endpoint("target")];
  const scheduled: Array<{
    callback: () => void;
    delay: number;
    cancel: ReturnType<typeof vi.fn>;
  }> = [];
  const reports: string[] = [];
  const causes: Array<string | undefined> = [];
  let clock = 0;
  const service = new ManagerPeerEnrollment({
    now: () => clock,
    endpoints: async () => endpoints,
    report: (code, cause) => {
      reports.push(code);
      causes.push(cause);
    },
    schedule: (callback, delay) => {
      const cancel = vi.fn();
      scheduled.push({ callback, delay, cancel });
      return cancel;
    },
  });
  return {
    service,
    trace,
    current,
    ready,
    close,
    reports,
    causes,
    scheduled,
    advance: (ms: number) => {
      clock += ms;
    },
    setEndpoints: (value: ManagerPeerEndpoint[]) => {
      endpoints = value;
    },
    endpoints,
    setTargets: (value: typeof targets) => {
      targets = value;
    },
    setKnowledge: (value: typeof knowledge) => {
      knowledge = value;
    },
    override: (value: typeof targetOverride) => {
      targetOverride = value;
    },
    overrideSource: (value: typeof sourceOverride) => {
      sourceOverride = value;
    },
  };
}

describe("Main native Manager peer enrollment", () => {
  it("quit drain finishes exact enrollment/saveLink then confirms fresh empty pending state", async () => {
    const f = fixture();
    await expect(f.service.drainForQuit(new AbortController().signal)).resolves.toBe("settled");
    expect(f.trace.filter((entry) => entry.input.action === "enroll")).toHaveLength(1);
    expect(f.trace.filter((entry) => entry.input.action === "saveLink")).toHaveLength(1);
    expect(
      f.trace.filter(
        (entry) => entry.input.action === "pendingEnrollments" && entry.host === "source",
      ),
    ).toHaveLength(2);
    await f.service.close();
    expect(f.trace.some((entry) => entry.input.action === "withdraw")).toBe(false);
  });
  it("quit drain coalesces held work and timeout cannot duplicate proof or task", async () => {
    const f = fixture();
    const abort = new AbortController();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.override(async (input) => {
      if (input.action === "challenge") await held;
      return undefined;
    });
    const existing = f.service.refresh();
    const hasChallenge = () => f.trace.some((entry) => entry.input.action === "challenge");
    await vi.waitFor(() => expect(hasChallenge()).toBe(true));
    const drain = f.service.drainForQuit(abort.signal);
    abort.abort();
    await expect(drain).resolves.toBe("uncertain");
    const closing = f.service.close();
    release();
    await existing;
    await closing;
    expect(f.trace.filter((entry) => entry.input.action === "challenge")).toHaveLength(1);
    expect(
      f.trace.some(
        (entry) => entry.input.action === "proveEnrollment" || entry.input.action === "withdraw",
      ),
    ).toBe(false);
  });
  it("quit drain recovers exact lost enrollment ACK through lookup before saving link", async () => {
    const f = fixture();
    let lost = true;
    f.override(async (input) => {
      if (input.action === "enroll" && lost) {
        lost = false;
        throw new Error("ack lost");
      }
      if (input.action === "lookupEnrollment") return { kind: "binding", binding };
      return undefined;
    });
    await expect(f.service.drainForQuit(new AbortController().signal)).resolves.toBe("uncertain");
    // The second cycle confirms the existing native binding and saves its exact link.
    expect(f.trace.filter((entry) => entry.input.action === "enroll")).toHaveLength(1);
    expect(f.trace.find((entry) => entry.input.action === "lookupEnrollment")?.input).toEqual({
      action: "lookupEnrollment",
      proof,
    });
    await expect(f.service.drainForQuit(new AbortController().signal)).resolves.toBe("settled");
    await f.service.close();
  });
  it("quit drain is uncertain for unavailable current Owner endpoints", async () => {
    const f = fixture();
    f.current.target = false;
    await expect(f.service.drainForQuit(new AbortController().signal)).resolves.toBe("uncertain");
    expect(f.trace.some((entry) => entry.input.action === "enroll")).toBe(false);
    await f.service.close();
  });
  it("relays exact approval proof and credential-free route without staging or dispatch", async () => {
    const f = fixture();
    await f.service.refresh();
    expect(
      f.trace
        .filter(
          (entry) =>
            entry.input.action !== "catalogue" &&
            entry.input.action !== "saveCatalogue" &&
            entry.input.action !== "pendingEnrollments",
        )
        .map((entry) => [entry.host, entry.input.action]),
    ).toEqual([
      ["target", "challenge"],
      ["source", "proveEnrollment"],
      ["target", "enroll"],
      ["source", "saveLink"],
    ]);
    expect(f.trace.find((entry) => entry.input.action === "enroll")?.input).toEqual({
      action: "enroll",
      proof,
    });
    expect(f.trace.find((entry) => entry.input.action === "saveLink")?.input).toEqual({
      action: "saveLink",
      binding,
      route: f.endpoints[1]!.route,
    });
    expect(JSON.stringify(f.trace)).not.toContain("credential");
    expect(f.reports).toEqual([]);
    await f.service.close();
    expect(f.trace.some((entry) => entry.input.action === "withdraw")).toBe(false);
  });

  it("recovers lost enrollment ack by exact proof lookup, without another enroll", async () => {
    const f = fixture();
    f.override(async (input) => {
      if (input.action === "enroll") throw new Error("connection closed after native write");
      return undefined;
    });
    await f.service.refresh();
    await f.service.refresh();
    expect(f.trace.filter((entry) => entry.input.action === "enroll")).toHaveLength(1);
    expect(f.trace.find((entry) => entry.input.action === "lookupEnrollment")?.input).toEqual({
      action: "lookupEnrollment",
      proof,
    });
    expect(f.trace.filter((entry) => entry.input.action === "saveLink")).toHaveLength(1);
    await f.service.close();
  });

  it("only challenges again after native lookup explicitly reports absent", async () => {
    const f = fixture();
    let attempts = 0;
    f.override(async (input) => {
      if (input.action === "enroll" && attempts++ === 0) throw new Error("lost before write");
      if (input.action === "lookupEnrollment") return { kind: "absent" };
      return undefined;
    });
    await f.service.refresh();
    await f.service.refresh();
    const operations = f.trace
      .filter((entry) => ["challenge", "enroll", "lookupEnrollment"].includes(entry.input.action))
      .map((entry) => entry.input.action);
    expect(operations).toEqual(["challenge", "enroll", "lookupEnrollment", "challenge", "enroll"]);
    const enrolls = f.trace.filter((entry) => entry.input.action === "enroll");
    expect(enrolls[0]?.requestId).not.toBe(enrolls[1]?.requestId); // the host issued a fresh challenge; the task and approval remain exact
    expect(
      enrolls.map(
        (entry) => entry.input.action === "enroll" && entry.input.proof.enrollment.task.id,
      ),
    ).toEqual(["task", "task"]);
    await f.service.close();
  });

  it("stops after an awaited target connection/pin replacement", async () => {
    const f = fixture();
    f.override(async (input) => {
      if (input.action === "challenge") f.current.target = false;
      return undefined;
    });
    await f.service.refresh();
    expect(
      f.trace.some(
        (entry) => entry.input.action === "proveEnrollment" || entry.input.action === "enroll",
      ),
    ).toBe(false);
    expect(f.close.target).toHaveBeenCalled();
    await f.service.close();
  });

  it("rejects a well-formed challenge whose saved target pin or placement differs", async () => {
    const f = fixture();
    f.override(async (input) =>
      input.action === "challenge"
        ? { kind: "challenge", challenge: { ...challenge, targetPin: sourcePin } }
        : undefined,
    );
    await f.service.refresh();
    expect(
      f.trace.some(
        (entry) => entry.input.action === "proveEnrollment" || entry.input.action === "enroll",
      ),
    ).toBe(false);
    await f.service.close();
  });

  it("uses local elapsed time for the chain deadline without interpreting target absolute timestamps", async () => {
    const f = fixture();
    const now = vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(5001);
    try {
      await f.service.refresh();
      expect(f.trace.some((entry) => entry.input.action === "proveEnrollment")).toBe(true);
      expect(f.trace.some((entry) => entry.input.action === "enroll")).toBe(false);
      expect(f.trace.find((entry) => entry.input.action === "proveEnrollment")?.input).toEqual({
        action: "proveEnrollment",
        challenge,
      });
    } finally {
      now.mockRestore();
      await f.service.close();
    }
  });

  it("relays only requested selected-source IDs and correlates returned evidence", async () => {
    const f = fixture();
    f.setTargets([]);
    f.setKnowledge([
      { requestId: "knowledge-request", targetHostId: "target", sourceIds: ["selected-1"] },
    ]);
    await f.service.refresh();
    expect(f.trace.find((entry) => entry.input.action === "selectedKnowledge")?.input).toEqual({
      action: "selectedKnowledge",
      sourceIds: ["selected-1"],
    });
    expect(f.trace.find((entry) => entry.input.action === "saveKnowledge")?.input).toMatchObject({
      action: "saveKnowledge",
      knowledgeRequestId: "knowledge-request",
      targetHostId: "target",
      evidence: [{ sourceId: "selected-1" }],
    });
    expect(f.trace.some((entry) => entry.input.action === "challenge")).toBe(false);
    await f.service.close();
  });

  it("does not relay unselected evidence even from a structurally valid authenticated reply", async () => {
    const f = fixture();
    f.setTargets([]);
    f.setKnowledge([{ requestId: "knowledge", targetHostId: "target", sourceIds: ["selected"] }]);
    f.override(async (input) =>
      input.action === "selectedKnowledge"
        ? {
            kind: "knowledge",
            evidence: [
              {
                sourceId: "unselected",
                ...placement,
                selectionRevision: 1,
                manifestRevision: 1,
                availability: "available",
                limited: false,
                passages: [],
              },
            ],
          }
        : undefined,
    );
    await f.service.refresh();
    expect(f.trace.some((entry) => entry.input.action === "saveKnowledge")).toBe(false);
    expect(f.reports).toContain("MANAGER_PEER_SCOPE_INVALID");
    await f.service.close();
  });

  it("checks the actual native task envelope before forwarding enrollment", async () => {
    const f = fixture();
    f.overrideSource(async (input) =>
      input.action === "proveEnrollment"
        ? {
            kind: "proof",
            proof: {
              ...proof,
              enrollment: {
                ...proof.enrollment,
                task: { ...proof.enrollment.task, id: "another-task" },
              },
            },
          }
        : undefined,
    );
    await f.service.refresh();
    expect(f.trace.some((entry) => entry.input.action === "enroll")).toBe(false);
    expect(f.reports).toContain("MANAGER_PEER_SCOPE_INVALID");
    await f.service.close();
  });

  it("coalesces concurrent refresh and ignores a late response after close", async () => {
    const f = fixture();
    let resolve!: () => void;
    const held = new Promise<void>((done) => {
      resolve = done;
    });
    f.override(async (input) => {
      if (input.action === "challenge") await held;
      return undefined;
    });
    const first = f.service.refresh();
    expect(f.service.refresh()).toBe(first);
    const hasChallenge = () => f.trace.some((entry) => entry.input.action === "challenge");
    await vi.waitFor(() => expect(hasChallenge()).toBe(true));
    const closing = f.service.close();
    resolve();
    await first;
    await closing;
    expect(
      f.trace.some(
        (entry) => entry.input.action === "proveEnrollment" || entry.input.action === "withdraw",
      ),
    ).toBe(false);
  });

  it("withdraws only explicit saved-target removal, while generic shutdown keeps grants", async () => {
    const f = fixture();
    f.setTargets([]);
    await f.service.refresh();
    f.setEndpoints([f.endpoints[0]!]);
    await f.service.refresh();
    expect(
      f.trace.filter((entry) => entry.input.action === "withdraw").map((entry) => entry.input),
    ).toEqual([{ action: "withdraw", targetHostId: "target" }]);
    await f.service.close();
    expect(f.trace.filter((entry) => entry.input.action === "withdraw")).toHaveLength(1);
  });

  it("owns one timer, with 1s pending and 5s idle cadence", async () => {
    const f = fixture();
    f.service.start();
    f.service.start();
    expect(f.scheduled).toHaveLength(1);
    f.scheduled[0]!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(1000));
    f.setTargets([]);
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(5000));
    await f.service.close();
    expect(f.scheduled.at(-1)!.cancel).toHaveBeenCalledOnce();
  });

  it("switches to the pending cadence and retires authority while enrollment is awaiting a reply", async () => {
    const f = fixture();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.override(async (input) => {
      if (input.action === "challenge") await held;
      return undefined;
    });
    f.service.start();
    f.scheduled[0]!.callback();
    const hasChallenge = () => f.trace.some((entry) => entry.input.action === "challenge");
    await vi.waitFor(() => expect(hasChallenge()).toBe(true));
    expect(f.scheduled.at(-1)!.delay).toBe(1000);
    f.current.target = false;
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.close.target).toHaveBeenCalled());
    release();
    await f.service.close();
    expect(f.trace.some((entry) => entry.input.action === "proveEnrollment")).toBe(false);
  });

  it("skips catalogue and pending reads while one host is idle, and resumes when a peer appears", async () => {
    const f = fixture();
    const [source, target] = f.endpoints;
    f.setEndpoints([source!]);
    f.setTargets([]);
    f.service.start();
    f.scheduled[0]!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(5000));
    await f.service.refresh();
    const calls = f.trace.length;
    expect(calls).toBeGreaterThan(0);
    // Armed again after the first idle tick; the next tick must stay quiet and slow down.
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(15_000));
    expect(f.trace).toHaveLength(calls);
    // A new peer is noticed by the cheap endpoint check and runs a full cycle.
    f.setEndpoints([source!, target!]);
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.trace.length).toBeGreaterThan(calls));
    expect(
      f.trace.some((entry) => entry.host === "target" && entry.input.action === "catalogue"),
    ).toBe(true);
    await f.service.close();
  });

  it("keeps the full cadence with two hosts", async () => {
    const f = fixture();
    f.service.start();
    f.scheduled[0]!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(1000));
    f.setTargets([]);
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(5000));
    const before = f.trace.filter((entry) => entry.input.action === "catalogue").length;
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(5000));
    await vi.waitFor(() =>
      expect(f.trace.filter((entry) => entry.input.action === "catalogue").length).toBeGreaterThan(
        before,
      ),
    );
    await f.service.close();
  });

  it("reports the underlying cause with MANAGER_PEER_UNAVAILABLE", async () => {
    const f = fixture();
    f.override(async (input) => {
      if (input.action === "catalogue") throw new Error("connect ECONNREFUSED 127.0.0.1:1");
      return undefined;
    });
    await f.service.refresh();
    expect(f.reports).toContain("MANAGER_PEER_UNAVAILABLE");
    expect(f.causes.some((cause) => cause?.includes("ECONNREFUSED"))).toBe(true);
    await f.service.close();
  });
});

describe("Main native Manager peer poll backoff and single-host pending reads", () => {
  async function tickTo(f: ReturnType<typeof fixture>, delay: number) {
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(delay));
  }

  it("doubles the poll delay after slow cycles up to a minute, and resets after a fast one", async () => {
    const f = fixture();
    f.setTargets([]);
    let slow = true;
    f.override(async (input) => {
      if (input.action === "catalogue" && slow) f.advance(1500);
      return undefined;
    });
    f.service.start();
    await tickTo(f, 10_000);
    await tickTo(f, 20_000);
    await tickTo(f, 40_000);
    await tickTo(f, 60_000);
    await tickTo(f, 60_000);
    slow = false;
    await tickTo(f, 60_000);
    await tickTo(f, 5000);
    await f.service.close();
  });

  it("does not back off for a cycle that is fast and clean", async () => {
    const f = fixture();
    f.setTargets([]);
    f.service.start();
    await tickTo(f, 5000);
    await tickTo(f, 5000);
    await f.service.close();
  });

  it("backs off when the previous cycle faulted and keeps a one-host fault at the solo cadence", async () => {
    const f = fixture();
    const [source] = f.endpoints;
    f.setEndpoints([source!]);
    f.setTargets([]);
    let fail = true;
    f.overrideSource(async (input) => {
      if (input.action === "catalogue" && fail) throw new Error("connect ECONNREFUSED");
      return undefined;
    });
    f.service.start();
    await tickTo(f, 15_000);
    await tickTo(f, 20_000);
    await tickTo(f, 40_000);
    fail = false;
    await tickTo(f, 5000);
    expect(f.reports).toContain("MANAGER_PEER_UNAVAILABLE");
    await f.service.close();
  });

  it("keeps the fast cadence for busy ticks regardless of backoff", async () => {
    const f = fixture();
    f.setTargets([]);
    f.override(async (input) => {
      if (input.action === "catalogue") f.advance(1500);
      return undefined;
    });
    f.service.start();
    await tickTo(f, 10_000);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.override(async (input) => {
      if (input.action === "catalogue") await held;
      return undefined;
    });
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(10_000));
    f.scheduled.at(-1)!.callback();
    await vi.waitFor(() => expect(f.scheduled.at(-1)!.delay).toBe(1000));
    release();
    await f.service.close();
  });

  it("skips pendingEnrollments reads with one host, but quit drain still confirms native state", async () => {
    const f = fixture();
    const [source] = f.endpoints;
    f.setEndpoints([source!]);
    f.setTargets([]);
    await f.service.refresh();
    await f.service.refresh();
    expect(f.trace.some((entry) => entry.input.action === "catalogue")).toBe(true);
    expect(f.trace.some((entry) => entry.input.action === "pendingEnrollments")).toBe(false);
    await expect(f.service.drainForQuit(new AbortController().signal)).resolves.toBe("settled");
    expect(f.trace.filter((entry) => entry.input.action === "pendingEnrollments")).toHaveLength(2);
    await f.service.refresh();
    expect(f.trace.filter((entry) => entry.input.action === "pendingEnrollments")).toHaveLength(2);
    await f.service.close();
  });

  it("quit drain with one host and native pending targets is uncertain, not settled", async () => {
    const f = fixture();
    const [source] = f.endpoints;
    f.setEndpoints([source!]);
    await expect(f.service.drainForQuit(new AbortController().signal)).resolves.toBe("uncertain");
    await f.service.close();
  });
});
