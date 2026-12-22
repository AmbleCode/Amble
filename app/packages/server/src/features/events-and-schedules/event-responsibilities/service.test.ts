import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import {
  EventResponsibilityService,
  createResponsibilityPersistence,
  type ResponsibilityPorts,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

function fixture(filename?: string) {
  const source = new WorkspaceScriptRuntimeStore();
  let granted = true;
  let registered = true;
  let eligible = true;
  const listeners = new Set<() => void>();
  let saved: ReturnType<ResponsibilityPorts["persistence"]["load"]> = null;
  const ports: ResponsibilityPorts = {
    actorId: "developer-a",
    scope: { projectId: "project-a", workspaceId: "workspace-a", scriptName: "test" },
    registered: () => registered,
    authorized: () => granted,
    eligible: () => eligible,
    onAuthorityChanged: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    source,
    persistence: filename
      ? createResponsibilityPersistence(filename)
      : {
          load: () => saved,
          save: (state) => {
            saved = structuredClone(state);
          },
        },
  };
  const fail = (
    terminalId = "terminal-a",
    exitCode: number | null = 1,
    workspaceId = "workspace-a",
  ) => {
    source.set({
      workspaceId,
      scriptName: "test",
      terminalId,
      type: "script",
      lifecycle: "running",
      exitCode: null,
    });
    source.set({
      workspaceId,
      scriptName: "test",
      terminalId,
      type: "script",
      lifecycle: "stopped",
      exitCode,
    });
  };
  return {
    ports,
    source,
    fail,
    revoke: () => {
      granted = false;
      listeners.forEach((listener) => listener());
    },
    unregister: () => {
      registered = false;
    },
    unavailable: () => {
      eligible = false;
    },
    listenerCount: () => listeners.size,
  };
}

describe("real local script responsibility", () => {
  it("fences a second session instance before duplicate admission", () => {
    const f = fixture();
    const first = new EventResponsibilityService(f.ports);
    first.setEnabled(true);
    f.fail();
    const second = new EventResponsibilityService(f.ports);
    const id = first.snapshot().proposals[0].id;
    first.claimForIntake(id);
    expect(() => second.claimForIntake(id)).toThrow("storage_failed");
    first.dispose();
    second.dispose();
    f.source.dispose();
  });
  it("deduplicates repeated source notifications for one real stored execution", () => {
    const f = fixture();
    let notify: (() => void) | undefined;
    const subscribe = f.source.onChanged.bind(f.source);
    f.ports.source = {
      get: f.source.get.bind(f.source),
      onChanged: (listener) => {
        notify = () => listener({ workspaceId: "workspace-a", scriptName: "test" });
        return subscribe(listener);
      },
    };
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    f.fail();
    notify?.();
    notify?.();
    expect(service.snapshot().proposals).toHaveLength(1);
    service.dispose();
    f.source.dispose();
  });
  it("fences outgoing intake projection when authority is revoked during persistence", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    f.fail();
    const id = service.snapshot().proposals[0].id;
    const save = f.ports.persistence.save;
    f.ports.persistence.save = (state) => {
      save(state);
      f.revoke();
    };
    expect(() => service.claimForIntake(id)).toThrow("denied");
    expect(f.listenerCount()).toBe(0);
    f.source.dispose();
  });
  it("denies corrupt, oversized and cross-creator persistent state", () => {
    const directory = createTempDirSync("amble-responsibility-", { cleanup: "manual" });
    try {
      const filename = join(directory, "state.json");
      const f = fixture(filename);
      writeFileSync(filename, "invalid");
      expect(() => new EventResponsibilityService(f.ports)).toThrow("storage_failed");
      writeFileSync(filename, " ".repeat(65537));
      expect(() => new EventResponsibilityService(f.ports)).toThrow("storage_failed");
      rmSync(filename);
      const service = new EventResponsibilityService(f.ports);
      service.setEnabled(true);
      service.dispose();
      expect(
        () => new EventResponsibilityService({ ...f.ports, actorId: "different-device" }),
      ).toThrow("storage_failed");
      f.source.dispose();
    } finally {
      removeTempDirSync(directory);
    }
  });
  it("does not project unknown private fields from persisted state", () => {
    const directory = createTempDirSync("amble-responsibility-", { cleanup: "manual" });
    try {
      const filename = join(directory, "state.json");
      const f = fixture(filename);
      const service = new EventResponsibilityService(f.ports);
      service.setEnabled(true);
      f.fail();
      const state = {
        ...f.ports.persistence.load()!,
        privateSecret: "never-project",
        proposals: f.ports.persistence
          .load()!
          .proposals.map((item) => Object.assign({}, item, { transcript: "never-project" })),
      };
      writeFileSync(filename, JSON.stringify(state));
      service.dispose();
      const restored = new EventResponsibilityService(f.ports);
      expect(JSON.stringify(restored.snapshot())).not.toContain("never-project");
      restored.dispose();
      f.source.dispose();
    } finally {
      removeTempDirSync(directory);
    }
  });
  it("captures only opted-in configured failures and excludes success, unknown, other workspace", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    f.fail();
    expect(service.snapshot().proposals).toEqual([]);
    service.setEnabled(true);
    f.fail("success", 0);
    f.fail("unknown", null);
    f.fail("foreign", 1, "workspace-b");
    expect(service.snapshot().proposals).toEqual([]);
    f.fail("real-failure");
    expect(service.snapshot().proposals).toHaveLength(1);
    expect(service.snapshot().proposals[0].executionId).toBe(
      f.source.get({ workspaceId: "workspace-a", scriptName: "test" })?.executionId,
    );
    service.dispose();
    f.source.dispose();
  });
  it("deduplicates actual producer repeated completion and retains identity after restart", () => {
    const directory = createTempDirSync("amble-responsibility-", { cleanup: "manual" });
    try {
      const f = fixture(join(directory, "state.json"));
      let service = new EventResponsibilityService(f.ports);
      service.setEnabled(true);
      f.fail();
      const entry = f.source.get({ workspaceId: "workspace-a", scriptName: "test" })!;
      service.dispose();
      service = new EventResponsibilityService(f.ports);
      // Actual store suppresses repeated stopped writes, including after responsibility restart.
      f.source.set(entry);
      expect(service.snapshot().proposals).toHaveLength(1);
      const claim = service.claimForIntake(service.snapshot().proposals[0].id);
      expect(claim.prompt).toContain("untrusted context");
      service.dispose();
      service = new EventResponsibilityService(f.ports);
      expect(() => service.claimForIntake(claim.proposalId)).toThrow("already_handed_off");
      service.dispose();
      f.source.dispose();
    } finally {
      removeTempDirSync(directory);
    }
  });
  it("denies viewers, revoked reads and final claims and terminates owned listeners", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    f.fail();
    const id = service.snapshot().proposals[0].id;
    f.revoke();
    expect(f.listenerCount()).toBe(0);
    expect(() => service.snapshot()).toThrow("denied");
    expect(() => service.claimForIntake(id)).toThrow("denied");
    expect(() => new EventResponsibilityService(f.ports)).toThrow("denied");
    f.source.dispose();
  });
  it("checks registered project and eligibility again at ingestion and admission", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    f.unavailable();
    f.fail();
    expect(service.snapshot().availability).toBe("unavailable");
    expect(service.snapshot().proposals).toEqual([]);
    expect(() => service.claimForIntake("arbitrary")).toThrow("unavailable");
    f.unregister();
    expect(() => service.snapshot()).toThrow("denied");
    f.source.dispose();
  });
  it("retains drafts on disable, captures no disabled/offline runs, and does not replay on enable", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    f.fail("first");
    const id = service.snapshot().proposals[0].id;
    service.setEnabled(false);
    f.fail("missed");
    expect(() => service.claimForIntake(id)).toThrow("unavailable");
    service.setEnabled(true);
    expect(service.snapshot().proposals).toHaveLength(1);
    service.dispose();
    f.source.dispose();
  });
  it("stops capture at bounded identity capacity rather than forgetting replay protection", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    for (let index = 0; index < 101; index++) f.fail(`run-${index}`);
    expect(service.snapshot().proposals).toHaveLength(100);
    expect(service.snapshot().availability).toBe("capacity");
    expect(service.claimForIntake(service.snapshot().proposals[0].id).workspaceId).toBe(
      "workspace-a",
    );
    service.dispose();
    f.source.dispose();
  });
  it("fails closed on persistence failure without breaking the script producer", () => {
    const f = fixture();
    const service = new EventResponsibilityService(f.ports);
    service.setEnabled(true);
    f.ports.persistence.save = () => {
      throw new Error("disk full");
    };
    expect(() => f.fail()).not.toThrow();
    expect(() => service.snapshot()).toThrow("storage_failed");
    service.dispose();
    f.source.dispose();
  });
});
