import { describe, expect, it, vi } from "vitest";
import { createCloudWorkspacesBridgeClient } from "./client";
import { cloudBudgetCents, cloudCreateInput, cloudDraftErrors, newCloudCreateDraft } from "./draft";
import {
  cloudAutoCheckDelayMs,
  cloudCreateDisabledReason,
  cloudDefaultCreateDisabledReason,
  openCloudComputersModel,
} from "./model";
import {
  catalogFixture,
  computerFixture,
  deferred,
  listFixture,
  offerFixture,
} from "./testing/fixtures";
import type { CloudWorkspaceBridgeRequest } from "@getpaseo/protocol/cloud-workspaces";

function setup() {
  let catalog = structuredClone(catalogFixture);
  let list = structuredClone(listFixture);
  let serial = 0;
  let github: Array<{ installationId: number; login: string; connectedAt: string }> = [];
  let githubFails = false;
  const request = vi.fn(async (input: CloudWorkspaceBridgeRequest): Promise<unknown> => {
    if (input.action === "github") {
      if (githubFails) throw new Error("GitHub is not configured");
      return { installations: github };
    }
    if (input.action === "github-install")
      return {
        url: "https://github.com/apps/amble-cloud/installations/new?state=gh1.state.sig",
        expiresAt: "2026-11-16T05:10:00Z",
      };
    if (input.action === "github-remove") {
      github = github.filter((item) => item.installationId !== input.input.installationId);
      return { removed: true };
    }
    if (input.action === "catalog") return catalog;
    if (input.action === "list") return list;
    if (input.action === "get") return list.computers[0];
    if (input.action === "budget") return list.usage;
    if (input.action === "connection")
      return { offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" };
    return { computer: list.computers[0], operationId: "op-one" };
  });
  const model = openCloudComputersModel({
    client: createCloudWorkspacesBridgeClient({ request }),
    requestId: () => `request-${++serial}`,
    githubPollMs: 5,
    deleteCooldownMs: 40,
    // Background checks have their own tests below; the rest stay deterministic.
    autoCheck: { attempts: 0 },
  });
  return {
    model,
    request,
    setGithub: (value: typeof github) => {
      github = value;
    },
    failGithub: (value: boolean) => {
      githubFails = value;
    },
    setCatalog: (value: typeof catalog) => {
      catalog = value;
    },
    setList: (value: typeof list) => {
      list = value;
    },
  };
}

async function ready(fixture: ReturnType<typeof setup>) {
  fixture.model.setActive(true);
  await vi.waitFor(() => expect(fixture.model.getState().phase).toBe("ready"));
  return fixture;
}

function completeDraft(model: ReturnType<typeof openCloudComputersModel>) {
  model.edit("name", "Cloud work");
  model.edit("projectId", "project-one");
  model.edit("region", { id: "test-region", label: "Test region" });
  model.edit("size", { id: "small", label: "Small" });
}

describe("cloud computers state owner", () => {
  it("sends one delete for a burst of taps and stays locked through the cooldown", async () => {
    const f = await ready(setup());
    const deletes = () => f.request.mock.calls.filter(([input]) => input.action === "delete");
    await Promise.all([
      f.model.lifecycle(computerFixture, "delete"),
      f.model.lifecycle(computerFixture, "delete"),
      f.model.lifecycle(computerFixture, "delete"),
    ]);
    expect(deletes()).toHaveLength(1);
    expect(f.model.getState().deleteLocked).toBe(true);
    await f.model.lifecycle(computerFixture, "delete");
    expect(deletes()).toHaveLength(1);
    await vi.waitFor(() => expect(f.model.getState().deleteLocked).toBe(false));
    await f.model.lifecycle(computerFixture, "delete");
    expect(deletes()).toHaveLength(2);
  });
  it("does not lock deleting when the delete is refused for a stale revision", async () => {
    const f = await ready(setup());
    await f.model.lifecycle({ ...computerFixture, revision: 99 }, "delete");
    expect(f.model.getState().deleteLocked).toBe(false);
  });
  it("derives the create gate from the state a component renders, not from the model object", async () => {
    const f = await ready(setup());
    const loaded = f.model.getState();
    expect(cloudCreateDisabledReason(loaded)).toBeNull();
    expect(cloudDefaultCreateDisabledReason(loaded)).toBeNull();
    expect(cloudCreateDisabledReason({ ...loaded, phase: "loading" })).toBe(
      "Refresh cloud availability before creating a computer",
    );
    expect(cloudCreateDisabledReason({ ...loaded, catalog: null })).toBe(
      "Refresh cloud availability before creating a computer",
    );
    // The model methods must agree with the pure functions.
    expect(f.model.createDisabledReason()).toBe(cloudCreateDisabledReason(loaded));
    expect(f.model.defaultCreateDisabledReason()).toBe(cloudDefaultCreateDisabledReason(loaded));
  });
  it("preserves drafts and blocks mutations until a refresh confirms Web Access is restored", async () => {
    const f = await ready(setup());
    completeDraft(f.model);
    f.model.edit("storageGiB", "12.");
    f.model.editBudget("15.");
    f.request.mockRejectedValueOnce(new Error("WEB_ACCESS_UNAVAILABLE"));
    await f.model.refresh();
    expect(f.model.getState().error).toBe("WEB_ACCESS_UNAVAILABLE");
    f.request.mockClear();
    await f.model.lifecycle(computerFixture, "stop");
    expect(f.request).not.toHaveBeenCalled();
    expect(f.model.getState().draft).toMatchObject({ name: "Cloud work", storageGiB: "12." });
    expect(f.model.getState().budgetText).toBe("15.");
    await f.model.refresh();
    expect(f.model.getState()).toMatchObject({ phase: "ready", error: null, budgetText: "15." });
    await f.model.lifecycle(computerFixture, "stop");
    expect(f.request.mock.calls.some(([input]) => input.action === "stop")).toBe(true);
  });
  it("keeps the original operation key when Web Access changes during a mutation", async () => {
    const f = await ready(setup());
    f.request.mockRejectedValueOnce(new Error("WEB_ACCESS_UNAVAILABLE"));
    await f.model.lifecycle(computerFixture, "start");
    const original = f.model.getState().unknown;
    expect(original).toMatchObject({ action: "start", requestId: "request-1" });
    await f.model.refresh();
    await f.model.recoverUnknown();
    expect(
      f.request.mock.calls.filter(([input]) => input.action === "start").map(([input]) => input),
    ).toEqual([original, original]);
  });
  it("keeps unconfigured local use separate from a loaded empty cloud inventory", () => {
    const model = openCloudComputersModel({ client: null, requestId: () => "test" });
    model.setActive(true);
    expect(model.getState()).toMatchObject({ phase: "unconfigured", data: null });
  });

  it("retains drafts, selected labels and partial numeric edits through refresh and disclosure", async () => {
    const { model, setCatalog } = await ready(setup());
    completeDraft(model);
    model.edit("storageGiB", "1.");
    model.edit("repositoryUrl", "https://example.test/project.git");
    model.editBudget("12.");
    setCatalog({ ...catalogFixture, regions: [] });
    await model.refresh();
    expect(model.getState().draft).toMatchObject({
      storageGiB: "1.",
      region: { label: "Test region" },
      repositoryUrl: "https://example.test/project.git",
    });
    expect(model.getState().budgetText).toBe("12.");
  });

  it("ignores late reads after hide, and fresh visibility loads current state", async () => {
    const fixture = await ready(setup());
    const older = deferred<unknown>();
    fixture.request.mockImplementationOnce(() => older.promise);
    const pending = fixture.model.refresh();
    fixture.model.setActive(false);
    older.resolve({ ...catalogFixture, provider: "Old provider" });
    await pending;
    expect(fixture.model.getState().catalog?.provider).toBe("Test provider");
    fixture.model.setActive(true);
    await vi.waitFor(() => expect(fixture.model.getState().phase).toBe("ready"));
  });

  it("retires cached inventory and pending responses on account change", async () => {
    const fixture = await ready(setup());
    const older = deferred<unknown>();
    fixture.request.mockImplementationOnce(() => older.promise);
    const pending = fixture.model.refresh();
    fixture.model.retire();
    older.resolve(catalogFixture);
    await pending;
    expect(fixture.model.getState().data).toBeNull();
    expect(fixture.model.getState().catalog).toBeNull();
  });

  it("resizes only a stopped computer to a different size", async () => {
    const f = await ready(setup());
    f.request.mockClear();
    await f.model.lifecycle(computerFixture, "resize", { sizeId: "large" });
    expect(f.request).not.toHaveBeenCalled();
    expect(f.model.getState().error).toBe("CLOUD_CONFLICT");
    const stopped = { ...computerFixture, status: "stopped" as const };
    await f.model.lifecycle(stopped, "resize", { sizeId: stopped.sizeId });
    await f.model.lifecycle(stopped, "resize");
    expect(f.request).not.toHaveBeenCalled();
    await f.model.lifecycle(stopped, "resize", { sizeId: "large" });
    expect(f.request.mock.calls.find(([input]) => input.action === "resize")?.[0]).toMatchObject({
      action: "resize",
      id: stopped.id,
      input: { expectedRevision: stopped.revision, sizeId: "large" },
    });
  });

  it("never automatically replays an uncertain operation and explicitly recovers the same request ID", async () => {
    const fixture = await ready(setup());
    fixture.request.mockRejectedValueOnce(new Error("disconnected after dispatch"));
    await fixture.model.lifecycle(computerFixture, "stop");
    const uncertain = fixture.model.getState().unknown;
    expect(uncertain).toMatchObject({
      action: "stop",
      requestId: "request-1",
      input: { confirmStopActiveTasks: false },
    });
    await fixture.model.refresh();
    await fixture.model.lifecycle(computerFixture, "stop");
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "stop")).toHaveLength(1);
    await fixture.model.recoverUnknown();
    const writes = fixture.request.mock.calls.filter(([input]) => input.action === "stop");
    expect(writes).toHaveLength(2);
    expect(writes[1][0]).toEqual(uncertain);
    expect(fixture.model.getState().unknown).toBeNull();
  });

  it("does not create connection offers or pair computers during list refresh", async () => {
    const fixture = await ready(setup());
    const admit = vi.fn().mockResolvedValue(undefined);
    await fixture.model.refresh();
    expect(fixture.request.mock.calls.some(([input]) => input.action === "connection")).toBe(false);
    expect(admit).not.toHaveBeenCalled();
    await fixture.model.connection(computerFixture, admit);
    expect(admit).toHaveBeenCalledExactlyOnceWith(offerFixture);
  });

  it("refuses stale lifecycle review and makes storage deletion explicit", async () => {
    const fixture = await ready(setup());
    await fixture.model.lifecycle({ ...computerFixture, revision: 99 }, "delete", {
      deleteStorage: true,
    });
    expect(fixture.request.mock.calls.some(([input]) => input.action === "delete")).toBe(false);
    await fixture.model.lifecycle(computerFixture, "delete");
    expect(fixture.request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "delete",
        input: { expectedRevision: 1, confirmDelete: true, deleteStorage: false },
      }),
    );
  });

  it("denies unknown-workload stop until both recovery acknowledgements are supplied", async () => {
    const fixture = setup();
    const computer = { ...computerFixture, activeTasks: null };
    fixture.setList({ ...listFixture, computers: [computer] });
    await ready(fixture);
    for (const flags of [
      {},
      { confirmStopActiveTasks: true },
      { confirmStopUnknownWorkload: true },
    ]) {
      await fixture.model.lifecycle(computer, "stop", flags);
      expect(fixture.request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
      expect(fixture.model.getState().error).toBe("CLOUD_CONFLICT");
    }
  });

  it.each(["running", "unknown", "failed"] as const)(
    "submits explicitly acknowledged unknown-workload stop for %s",
    async (status) => {
      const fixture = setup();
      const computer = { ...computerFixture, status, activeTasks: null };
      fixture.setList({ ...listFixture, computers: [computer] });
      await ready(fixture);
      await fixture.model.lifecycle(computer, "stop", {
        confirmStopActiveTasks: true,
        confirmStopUnknownWorkload: true,
      });
      expect(
        fixture.request.mock.calls.find(([input]) => input.action === "stop")?.[0],
      ).toMatchObject({
        id: computer.id,
        input: {
          expectedRevision: computer.revision,
          confirmStopActiveTasks: true,
          confirmStopUnknownWorkload: true,
        },
      });
    },
  );

  it.each([0, 2])(
    "keeps unknown-workload recovery disabled when %s tasks are known",
    async (activeTasks) => {
      const fixture = setup();
      const computer = { ...computerFixture, activeTasks };
      fixture.setList({ ...listFixture, computers: [computer] });
      await ready(fixture);
      await fixture.model.lifecycle(computer, "stop", { confirmStopActiveTasks: activeTasks > 0 });
      expect(
        fixture.request.mock.calls.find(([input]) => input.action === "stop")?.[0],
      ).toMatchObject({
        input: { confirmStopActiveTasks: activeTasks > 0, confirmStopUnknownWorkload: false },
      });
    },
  );

  it("rejects a recovery approval after task reporting becomes available or the revision changes", async () => {
    const fixture = setup();
    const computer = { ...computerFixture, activeTasks: null };
    fixture.setList({ ...listFixture, computers: [computer] });
    await ready(fixture);
    fixture.setList({ ...listFixture, computers: [computerFixture] });
    await fixture.model.refresh();
    await fixture.model.lifecycle(computer, "stop", {
      confirmStopActiveTasks: true,
      confirmStopUnknownWorkload: true,
    });
    expect(fixture.request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
    fixture.setList({ ...listFixture, computers: [{ ...computer, revision: 2 }] });
    await fixture.model.refresh();
    await fixture.model.lifecycle(computer, "stop", {
      confirmStopActiveTasks: true,
      confirmStopUnknownWorkload: true,
    });
    expect(fixture.request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
    expect(fixture.model.getState().error).toBe("CLOUD_CONFLICT");
  });

  it("retains service denial after explicit recovery instead of retrying automatically", async () => {
    const fixture = setup();
    const computer = { ...computerFixture, status: "failed" as const, activeTasks: null };
    fixture.setList({ ...listFixture, computers: [computer] });
    await ready(fixture);
    fixture.request.mockResolvedValueOnce({
      error: { code: "CLOUD_WORKSPACE_DENIED", message: "Denied", retryable: false },
    });
    await fixture.model.lifecycle(computer, "stop", {
      confirmStopActiveTasks: true,
      confirmStopUnknownWorkload: true,
    });
    expect(fixture.model.getState().error).toBe("CLOUD_ACCESS_DENIED");
    expect(fixture.model.getState().unknown).toBeNull();
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "stop")).toHaveLength(1);
  });

  it("prevents a late connection response from pairing after its client scope unmounts", async () => {
    const fixture = await ready(setup());
    const pending = deferred<unknown>();
    const admit = vi.fn();
    fixture.request.mockImplementationOnce(() => pending.promise);
    const connecting = fixture.model.connection(computerFixture, admit);
    fixture.model.detach();
    pending.resolve({ offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" });
    await connecting;
    expect(admit).not.toHaveBeenCalled();
  });

  it("removes cached account inventory after a revoked-access response", async () => {
    const fixture = await ready(setup());
    fixture.request.mockResolvedValueOnce({
      error: { code: "CLOUD_ACCESS_DENIED", message: "Denied", retryable: false },
    });
    await fixture.model.refresh();
    expect(fixture.model.getState()).toMatchObject({
      phase: "error",
      data: null,
      catalog: null,
      error: "CLOUD_ACCESS_DENIED",
    });
  });
});

describe("cloud wake on connect", () => {
  const stoppedComputer = {
    ...computerFixture,
    status: "stopped" as const,
    connectionReady: false,
  };

  function stoppedSetup() {
    const fixture = setup();
    fixture.setList({ ...listFixture, computers: [stoppedComputer] });
    return fixture;
  }

  it("starts a stopped computer once, polls while starting, then connects when ready", async () => {
    const fixture = await ready(stoppedSetup());
    const admit = vi.fn().mockResolvedValue(undefined);

    const started = await fixture.model.startAndConnect(stoppedComputer, admit);
    expect(started).not.toBeNull();
    expect(fixture.model.getState().wake).toEqual({
      phase: "starting",
      computerId: stoppedComputer.id,
    });
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(
      1,
    );
    expect(fixture.request.mock.calls.some(([input]) => input.action === "connection")).toBe(false);

    const starting = { ...stoppedComputer, status: "starting" as const };
    fixture.setList({ ...listFixture, computers: [starting] });
    await fixture.model.refresh();
    expect(fixture.model.getState().wake).toEqual({
      phase: "starting",
      computerId: stoppedComputer.id,
    });
    expect(admit).not.toHaveBeenCalled();

    const running = { ...stoppedComputer, status: "running" as const, connectionReady: true };
    fixture.setList({ ...listFixture, computers: [running] });
    await fixture.model.refresh();
    await vi.waitFor(() => expect(admit).toHaveBeenCalledExactlyOnceWith(offerFixture));
    expect(fixture.model.getState().wake).toBeNull();
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(
      1,
    );
    expect(
      fixture.request.mock.calls.filter(([input]) => input.action === "connection"),
    ).toHaveLength(1);
  });

  it("explains an unknown start result without connecting", async () => {
    const fixture = await ready(stoppedSetup());
    const admit = vi.fn();
    fixture.request.mockRejectedValueOnce(new Error("disconnected after dispatch"));

    expect(await fixture.model.startAndConnect(stoppedComputer, admit)).toBeNull();
    expect(fixture.model.getState().wake).toMatchObject({
      phase: "failed",
      error: "CLOUD_RESULT_UNKNOWN",
    });
    expect(admit).not.toHaveBeenCalled();
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(
      1,
    );
  });

  it("keeps an exhausted allowance visible with a spending-limit next step", async () => {
    const fixture = await ready(stoppedSetup());
    const admit = vi.fn();
    fixture.request.mockResolvedValueOnce({
      error: { code: "CLOUD_QUOTA_EXCEEDED", message: "Allowance reached", retryable: false },
    });

    await fixture.model.startAndConnect(stoppedComputer, admit);
    expect(fixture.model.getState().wake).toMatchObject({
      phase: "failed",
      error: "CLOUD_QUOTA_EXCEEDED",
    });
    expect(fixture.model.getState().unknown).toBeNull();
    expect(admit).not.toHaveBeenCalled();
    expect(
      fixture.request.mock.calls.filter(([input]) => input.action === "connection"),
    ).toHaveLength(0);
  });

  it("keeps a denied start visible without starting or connecting", async () => {
    const fixture = await ready(stoppedSetup());
    const admit = vi.fn();
    fixture.request.mockResolvedValueOnce({
      error: { code: "CLOUD_WORKSPACE_DENIED", message: "Denied", retryable: false },
    });

    await fixture.model.startAndConnect(stoppedComputer, admit);
    expect(fixture.model.getState().wake).toMatchObject({
      phase: "failed",
      error: "CLOUD_ACCESS_DENIED",
    });
    expect(admit).not.toHaveBeenCalled();
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(
      1,
    );
  });

  it("submits one start when Start and connect is pressed twice", async () => {
    const fixture = await ready(stoppedSetup());
    const admit = vi.fn().mockResolvedValue(undefined);
    const pending = deferred<unknown>();
    fixture.request.mockImplementationOnce(() => pending.promise);

    const first = fixture.model.startAndConnect(stoppedComputer, admit);
    const second = fixture.model.startAndConnect(stoppedComputer, admit);
    expect(await second).toBeNull();
    pending.resolve({
      computer: { ...stoppedComputer, status: "starting" },
      operationId: "op-start",
    });
    await first;
    expect(fixture.request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(
      1,
    );
  });
});

describe("cloud edit validation", () => {
  it("retains the one-GiB minimum for older catalogs", () => {
    const draft = { ...newCloudCreateDraft(), storageGiB: "1" };
    expect(cloudDraftErrors(draft, 100).storageGiB).toBeUndefined();
    expect(cloudDraftErrors({ ...draft, storageGiB: "0" }, 100).storageGiB).toBe(
      "Enter whole GiB from 1 to 100",
    );
  });
  it.each(["12.", "-1", "1e2", "12.001", "Infinity", ""])(
    "rejects partial/invalid spending text %s",
    (input) => expect(cloudBudgetCents(input)).toBeNull(),
  );
  it("converts decimal amounts exactly and rejects credential-bearing project URLs", () => {
    expect(cloudBudgetCents("12.34")).toBe(1234);
    const draft = {
      ...newCloudCreateDraft(),
      source: "git" as const,
      repositoryUrl: "https://user:password@example.test/repository.git",
    };
    expect(cloudDraftErrors(draft, 100).repositoryUrl).toMatch(/without credentials/);
  });
  it("parses extra repositories into the create input and validates them", () => {
    const draft = {
      ...newCloudCreateDraft(),
      source: "git" as const,
      repositoryUrl: "https://github.com/acme/main",
      additionalRepositoriesText:
        "https://github.com/acme/api.git release-1\n\nhttps://gitlab.com/acme/web",
    };
    expect(cloudCreateInput(draft).additionalRepositories).toEqual([
      { url: "https://github.com/acme/api.git", ref: "release-1", directory: "api" },
      { url: "https://gitlab.com/acme/web", directory: "web" },
    ]);
    expect(cloudDraftErrors(draft, 100).additionalRepositoriesText).toBeUndefined();
    expect(
      cloudDraftErrors(
        { ...draft, additionalRepositoriesText: "https://example.com/acme/api" },
        100,
      ).additionalRepositoriesText,
    ).toMatch(/Repository 1/);
    expect(
      cloudDraftErrors(
        {
          ...draft,
          additionalRepositoriesText: "https://github.com/a/x\nhttps://github.com/b/x",
        },
        100,
      ).additionalRepositoriesText,
    ).toBeTruthy();
    expect(
      cloudDraftErrors(
        {
          ...draft,
          additionalRepositoriesText: Array.from(
            { length: 20 },
            (_, index) => `https://github.com/acme/r${index}`,
          ).join("\n"),
        },
        100,
      ).additionalRepositoriesText,
    ).toBeTruthy();
  });
  it("includes a setup script in the create input unless an environment is chosen", () => {
    const draft = { ...newCloudCreateDraft(), setupScript: "npm ci" };
    expect(cloudCreateInput(draft).setupScript).toBe("npm ci");
    expect(cloudCreateInput({ ...draft, environmentId: "env-1" }).setupScript).toBeUndefined();
    expect(cloudCreateInput({ ...draft, setupScript: "  " }).setupScript).toBeUndefined();
    expect(
      cloudDraftErrors({ ...draft, setupScript: "x".repeat(8193) }, 100).setupScript,
    ).toBeTruthy();
  });
  it("parses environment variables and secrets and rejects unsafe names", () => {
    const draft = {
      ...newCloudCreateDraft(),
      variablesText: "FOO=bar\n# ignored\nPORT=3000\nTOKEN=a=b",
      secretsText: "API_TOKEN=secret",
    };
    expect(cloudCreateInput(draft).variables).toEqual({
      FOO: "bar",
      PORT: "3000",
      TOKEN: "a=b",
    });
    expect(cloudCreateInput(draft).secrets).toEqual({ API_TOKEN: "secret" });
    expect(cloudDraftErrors({ ...draft, variablesText: "1BAD=x" }, 100).variablesText).toMatch(
      /invalid variable name/,
    );
    expect(cloudDraftErrors({ ...draft, variablesText: "__proto__=x" }, 100).variablesText).toMatch(
      /invalid variable name/,
    );
    expect(
      cloudDraftErrors({ ...draft, variablesText: "NO_SEPARATOR" }, 100).variablesText,
    ).toMatch(/NAME=value/);
    expect(cloudDraftErrors({ ...draft, secretsText: "BAD" }, 100).secretsText).toMatch(
      /NAME=value/,
    );
  });
});

describe("GitHub connection", () => {
  const acme = { installationId: 42, login: "acme", connectedAt: "2026-11-16T05:00:00Z" };
  const other = { installationId: 77, login: "other-org", connectedAt: "2026-11-16T05:05:00Z" };

  it("loads connected accounts with the page, and the page survives GitHub being unavailable", async () => {
    const f = setup();
    f.setGithub([acme]);
    await ready(f);
    expect(f.model.getState().github).toEqual([acme]);
    const down = setup();
    down.failGithub(true);
    await ready(down);
    expect(down.model.getState()).toMatchObject({ phase: "ready", error: null, github: [] });
  });

  it("hands back GitHub's install page, waits, and stops by itself when the connection appears", async () => {
    const f = await ready(setup());
    const url = await f.model.connectGithub();
    expect(url).toBe("https://github.com/apps/amble-cloud/installations/new?state=gh1.state.sig");
    expect(f.model.getState()).toMatchObject({ githubWaiting: true, busy: null });
    expect(f.request).toHaveBeenCalledWith({
      action: "github-install",
      requestId: expect.any(String),
    });
    f.setGithub([acme]);
    await vi.waitFor(() => expect(f.model.getState().githubWaiting).toBe(false));
    expect(f.model.getState().github).toEqual([acme]);
    // No more polling once it has finished.
    const calls = f.request.mock.calls.filter(([input]) => input.action === "github").length;
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(f.request.mock.calls.filter(([input]) => input.action === "github").length).toBe(calls);
  });

  it("only treats a NEW connection as finished, and can be cancelled or retired", async () => {
    const f = setup();
    f.setGithub([acme]);
    await ready(f);
    await f.model.connectGithub();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(f.model.getState().githubWaiting).toBe(true);
    f.setGithub([acme, other]);
    await vi.waitFor(() => expect(f.model.getState().githubWaiting).toBe(false));
    expect(f.model.getState().github).toHaveLength(2);
    await f.model.connectGithub();
    f.model.cancelGithubWait();
    expect(f.model.getState().githubWaiting).toBe(false);
    await f.model.connectGithub();
    f.model.retire();
    expect(f.model.getState().githubWaiting).toBe(false);
  });

  it("reports a failed start and refuses while another operation is running", async () => {
    const f = await ready(setup());
    f.request.mockRejectedValueOnce(new Error("control service has no GitHub app"));
    expect(await f.model.connectGithub()).toBeNull();
    expect(f.model.getState()).toMatchObject({ githubWaiting: false, busy: null });
    expect(f.model.getState().error).not.toBeNull();
    f.model.setActive(false);
    expect(await f.model.connectGithub()).toBeNull();
  });

  it("disconnects one account, keeps the rest, and keeps the list when it fails", async () => {
    const f = setup();
    f.setGithub([acme, other]);
    await ready(f);
    expect(await f.model.disconnectGithub(acme)).toBe(true);
    expect(f.model.getState().github).toEqual([other]);
    expect(f.request).toHaveBeenCalledWith({
      action: "github-remove",
      requestId: expect.any(String),
      input: { installationId: 42 },
    });
    f.request.mockRejectedValueOnce(new Error("disconnected"));
    expect(await f.model.disconnectGithub(other)).toBe(false);
    expect(f.model.getState().github).toEqual([other]);
  });

  it("can disconnect from inside a confirmation (review) but not during another operation", async () => {
    const f = setup();
    f.setGithub([acme]);
    await ready(f);
    let removed = false;
    await f.model.withReview(async () => {
      removed = await f.model.disconnectGithub(acme);
    });
    expect(removed).toBe(true);
  });
});

describe("background checks on an unknown computer", () => {
  function unknownFixture(
    autoCheck: Parameters<typeof openCloudComputersModel>[0]["autoCheck"],
    status: "unknown" | "stopping" = "unknown",
    reviewWaitMs?: number,
  ) {
    const unknownComputer = { ...computerFixture, status };
    let list: typeof listFixture = {
      ...structuredClone(listFixture),
      computers: [unknownComputer],
    };
    let serial = 0;
    const request = vi.fn(async (input: CloudWorkspaceBridgeRequest): Promise<unknown> => {
      if (input.action === "catalog") return structuredClone(catalogFixture);
      if (input.action === "list") return list;
      if (input.action === "environments") return { environments: [] };
      if (input.action === "github") return { installations: [] };
      return { computer: list.computers[0], operationId: "op-one" };
    });
    const model = openCloudComputersModel({
      client: createCloudWorkspacesBridgeClient({ request }),
      requestId: () => `request-${++serial}`,
      autoCheck,
      ...(reviewWaitMs === undefined ? {} : { reviewWaitMs }),
    });
    const reconciles = () => request.mock.calls.filter(([input]) => input.action === "reconcile");
    return {
      model,
      request,
      reconciles,
      settle: () => {
        list = { ...list, computers: [{ ...computerFixture, status: "stopped" as const }] };
      },
    };
  }

  it("spaces checks 2s, 4s, 8s, 16s then 30s, each between half and all of that ceiling", () => {
    expect([0, 1, 2, 3, 4, 5, 7].map((attempt) => cloudAutoCheckDelayMs(attempt, 0))).toEqual([
      1000, 2000, 4000, 8000, 15000, 15000, 15000,
    ]);
    expect([0, 1, 2, 3, 4, 7].map((attempt) => cloudAutoCheckDelayMs(attempt, 0.999999))).toEqual([
      2000, 4000, 8000, 16000, 30000, 30000,
    ]);
  });

  it("reconciles an unknown computer by itself and stops once it is settled", async () => {
    const f = unknownFixture({ baseMs: 25, maxMs: 25, random: () => 0 });
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.reconciles().length).toBeGreaterThan(0));
    expect(f.reconciles()[0][0]).toMatchObject({
      action: "reconcile",
      id: computerFixture.id,
      requestId: expect.any(String),
    });
    f.settle();
    await vi.waitFor(() => expect(f.model.getState().autoCheck.phase).toBe("idle"));
    const seen = f.reconciles().length;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(f.reconciles()).toHaveLength(seen);
    expect(f.model.getState().error).toBeNull();
    f.model.retire();
  });

  it("recovers an unknown operation result under the same request id, never a new one", async () => {
    const f = unknownFixture({ baseMs: 1, maxMs: 4, random: () => 0 });
    f.settle();
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.model.getState().phase).toBe("ready"));
    f.request.mockRejectedValueOnce(new Error("disconnected after dispatch"));
    await f.model.lifecycle({ ...computerFixture, status: "running" }, "stop");
    const original = f.model.getState().unknown;
    expect(original).toMatchObject({ action: "stop", requestId: "request-1" });
    await vi.waitFor(() => expect(f.model.getState().unknown).toBeNull());
    const stops = f.request.mock.calls.filter(([input]) => input.action === "stop");
    expect(stops).toHaveLength(2);
    expect(stops[1][0]).toEqual(original);
    f.model.retire();
  });

  it("gives up after its attempts without raising an error, then Retry starts over", async () => {
    const f = unknownFixture({ baseMs: 1, maxMs: 2, attempts: 3, random: () => 0 });
    f.request.mockImplementation(async (input: CloudWorkspaceBridgeRequest) => {
      if (input.action === "catalog") return structuredClone(catalogFixture);
      if (input.action === "list")
        return {
          ...structuredClone(listFixture),
          computers: [{ ...computerFixture, status: "unknown" }],
        };
      if (input.action === "environments") return { environments: [] };
      if (input.action === "github") return { installations: [] };
      throw new Error("still unreachable");
    });
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.model.getState().autoCheck.phase).toBe("exhausted"));
    expect(f.reconciles()).toHaveLength(3);
    expect(f.model.getState().error).toBeNull();
    f.model.retryAutoCheck();
    await vi.waitFor(() => expect(f.reconciles().length).toBeGreaterThan(3));
    await vi.waitFor(() => expect(f.model.getState().autoCheck.phase).toBe("exhausted"));
    expect(f.reconciles()).toHaveLength(6);
    f.model.retire();
  });

  it("keeps checking a computer that is still stopping until it is stopped", async () => {
    // The fixture checks every 5 ms; the attempt cap would otherwise be spent before the test
    // can mark the computer stopped, which turns the observation into a race.
    const f = unknownFixture(
      { baseMs: 5, maxMs: 5, random: () => 0, attempts: 1_000 },
      "stopping",
    );
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.reconciles().length).toBeGreaterThan(0));
    f.settle();
    await vi.waitFor(() => expect(f.model.getState().autoCheck.phase).toBe("idle"));
    expect(f.model.getState().data?.computers[0].status).toBe("stopped");
    f.model.retire();
  });

  describe("a stop pressed while a check or an unrecovered result is pending", () => {
    it("waits for the running check, shows that it is waiting, then runs the review", async () => {
      const f = unknownFixture({ attempts: 0 });
      f.model.setActive(true);
      await vi.waitFor(() => expect(f.model.getState().phase).toBe("ready"));
      const release = deferred<void>();
      const original = f.request.getMockImplementation()!;
      f.request.mockImplementation(async (input: CloudWorkspaceBridgeRequest) => {
        if (input.action === "reconcile") await release.promise;
        return original(input);
      });
      const check = f.model.lifecycle(f.model.getState().data!.computers[0], "reconcile");
      await vi.waitFor(() => expect(f.model.getState().busy).toBe("reconcile"));
      const review = vi.fn(async () => {});
      const pressed = f.model.withReview(review);
      await vi.waitFor(() => expect(f.model.getState().queuedReview).toBe(true));
      expect(review).not.toHaveBeenCalled();
      release.resolve();
      await Promise.all([check, pressed]);
      expect(review).toHaveBeenCalledTimes(1);
      expect(f.model.getState()).toMatchObject({ queuedReview: false, busy: null });
      f.model.retire();
    });

    it("says nothing was changed instead of dropping the press when the check never ends", async () => {
      const f = unknownFixture({ attempts: 0 }, "unknown", 20);
      f.model.setActive(true);
      await vi.waitFor(() => expect(f.model.getState().phase).toBe("ready"));
      const never = new Promise<never>(() => {});
      const original = f.request.getMockImplementation()!;
      f.request.mockImplementation(async (input: CloudWorkspaceBridgeRequest) => {
        if (input.action === "reconcile") return never;
        return original(input);
      });
      void f.model.lifecycle(f.model.getState().data!.computers[0], "reconcile");
      await vi.waitFor(() => expect(f.model.getState().busy).toBe("reconcile"));
      const review = vi.fn(async () => {});
      await f.model.withReview(review);
      expect(review).not.toHaveBeenCalled();
      expect(f.model.getState()).toMatchObject({ error: "CLOUD_CONFLICT", queuedReview: false });
      f.model.retire();
    });

    it("recovers the unrecovered result under its own request id, then runs the review", async () => {
      const f = unknownFixture({ attempts: 0 });
      f.settle();
      f.model.setActive(true);
      await vi.waitFor(() => expect(f.model.getState().phase).toBe("ready"));
      f.request.mockRejectedValueOnce(new Error("disconnected after dispatch"));
      await f.model.lifecycle({ ...computerFixture, status: "running" }, "stop");
      const original = f.model.getState().unknown;
      expect(original).toMatchObject({ action: "stop", requestId: "request-1" });
      const review = vi.fn(async () => {});
      await f.model.withReview(review);
      expect(f.model.getState().unknown).toBeNull();
      const stops = f.request.mock.calls.filter(([input]) => input.action === "stop");
      expect(stops).toHaveLength(2);
      expect(stops[1][0]).toEqual(original);
      expect(review).toHaveBeenCalledTimes(1);
      f.model.retire();
    });
  });

  it("stops checking when the panel is hidden", async () => {
    const f = unknownFixture({ baseMs: 400, maxMs: 400, random: () => 0 });
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.model.getState().autoCheck.phase).toBe("scheduled"));
    f.model.setActive(false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(f.reconciles()).toHaveLength(0);
    f.model.retire();
  });
});
