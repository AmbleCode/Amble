import { describe, expect, it, vi } from "vitest";
import type { CloudWorkspaceBridgeRequest } from "@getpaseo/protocol/cloud-workspaces";
import type { CloudCheckpointHostRequest } from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { openCloudAccountLifetime } from "./account-lifetime";
import { createCloudWorkspacesBridgeClient } from "./client";
import { openCloudComputersModel } from "./model";
import { createCloudCheckpointClient } from "./checkpoint-client";
import { openCloudCheckpointModel } from "./checkpoint-model";
import {
  catalogFixture,
  computerFixture,
  deferred,
  listFixture,
  offerFixture,
} from "./testing/fixtures";

function account() {
  let generation = 0;
  const listeners = new Set<(reason: "initial-discovery" | "retirement") => void>();
  return {
    getGeneration: () => generation,
    subscribeAccount(listener: (reason: "initial-discovery" | "retirement") => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(reason: "initial-discovery" | "retirement", advance = false) {
      if (advance) generation++;
      for (const listener of Array.from(listeners)) listener(reason);
    },
    advanceWithoutNotification: () => {
      generation++;
    },
    listeners,
  };
}

function computers() {
  const authority = account();
  const request = vi.fn(async (input: CloudWorkspaceBridgeRequest): Promise<unknown> => {
    if (input.action === "catalog") return catalogFixture;
    if (input.action === "connection")
      return { offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" };
    return listFixture;
  });
  const client = createCloudWorkspacesBridgeClient({ request });
  const lifetime = openCloudAccountLifetime({
    ...authority,
    create: () => openCloudComputersModel({ client, requestId: () => crypto.randomUUID() }),
  });
  return { authority, request, lifetime };
}

async function ready(model: ReturnType<typeof openCloudComputersModel>) {
  model.setActive(true);
  await vi.waitFor(() => expect(model.getState().data).toEqual(listFixture));
}

describe("Cloud surface account lifetime", () => {
  it.each([false, true])(
    "initial restore retains the model/drafts and retries reads only (generation advance: %s)",
    async (advance) => {
      const { authority, lifetime, request } = computers();
      const stop = lifetime.subscribe(() => {});
      try {
        const previous = lifetime.getSnapshot();
        await ready(previous.model);
        previous.model.edit("name", "Unsaved computer");
        previous.model.editBudget("31.25");
        authority.emit("initial-discovery", advance);
        const current = lifetime.getSnapshot();
        expect(current).toBe(previous);
        expect(current.model.getState()).toMatchObject({
          draft: { name: "Unsaved computer" },
          budgetText: "31.25",
          unknown: null,
          busy: null,
        });
        await ready(current.model);
        expect(current.model.getState().draft.name).toBe("Unsaved computer");
        expect(
          request.mock.calls.every(([input]) =>
            ["catalog", "list", "environments", "github"].includes(input.action),
          ),
        ).toBe(true);
      } finally {
        stop();
      }
    },
  );

  it("sign-in attempt and same-generation identity commit each get an actionable fresh model", async () => {
    const { authority, lifetime } = computers();
    const stop = lifetime.subscribe(() => {});
    try {
      const beforeAttempt = lifetime.getSnapshot().model;
      beforeAttempt.edit("name", "Old account draft");
      authority.emit("retirement", true);
      const attempt = lifetime.getSnapshot().model;
      expect(attempt.getState().draft.name).toBe("");
      attempt.edit("name", "Pending sign-in draft");
      const generation = authority.getGeneration();
      authority.emit("retirement");
      expect(authority.getGeneration()).toBe(generation);
      const committed = lifetime.getSnapshot().model;
      expect(committed).not.toBe(attempt);
      expect(committed.getState().draft.name).toBe("");
      await ready(committed);
    } finally {
      stop();
    }
  });

  it("account switch drops a late inventory reply and an already requested connection before admission", async () => {
    const { authority, lifetime, request } = computers();
    const stop = lifetime.subscribe(() => {});
    try {
      const previous = lifetime.getSnapshot().model;
      await ready(previous);
      const inventory = deferred<unknown>();
      request
        .mockImplementationOnce(async () => catalogFixture)
        .mockImplementationOnce(() => inventory.promise);
      const refreshing = previous.refresh();
      const offer = deferred<unknown>();
      request.mockImplementationOnce(() => offer.promise);
      const admit = vi.fn(async () => {});
      const connecting = previous.connection(computerFixture, admit);
      authority.emit("retirement", true);
      const current = lifetime.getSnapshot().model;
      await ready(current);
      inventory.resolve({
        ...listFixture,
        computers: [{ ...computerFixture, name: "Old account result" }],
      });
      offer.resolve({ offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" });
      await Promise.all([refreshing, connecting]);
      expect(admit).not.toHaveBeenCalled();
      expect(previous.getState().data).toBeNull();
      expect(current.getState().data).toEqual(listFixture);
    } finally {
      stop();
    }
  });

  it("detects a missed generation before subscribing and releases its only account listener", () => {
    const { authority, lifetime } = computers();
    const previous = lifetime.getSnapshot().model;
    previous.edit("name", "Unproven account draft");
    authority.advanceWithoutNotification();
    const stop = lifetime.subscribe(() => {});
    expect(lifetime.getSnapshot().model).not.toBe(previous);
    expect(lifetime.getSnapshot().model.getState().draft.name).toBe("");
    expect(authority.listeners.size).toBe(1);
    stop();
    expect(authority.listeners.size).toBe(0);
    const settled = lifetime.getSnapshot();
    authority.emit("retirement", true);
    expect(lifetime.getSnapshot()).toBe(settled);
  });

  it("checkpoint discovery retains drafts/review without transfer; retirement discards pending preparation", async () => {
    const authority = account();
    const revision = "a".repeat(64);
    const scope = { workspaceId: "workspace", projectId: "project", cloudComputerId: "computer" };
    const status = {
      continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
      lastSuccessfulSync: null,
    };
    const manifest = {
      version: 1 as const,
      scope: { ...scope, principalId: "account" },
      createdAt: "2026-10-22T00:00:00Z",
      parentRevision: null,
      git: { head: null, branch: null, dirty: true, statusHash: revision },
      continuation: null,
      files: [{ path: "src/app.ts", sha256: revision, bytes: 10 }],
      totalBytes: 10,
    };
    const review = {
      reviewId: "review-one",
      revision,
      manifest,
      expiresAt: "2099-01-01T00:00:00Z",
    };
    const request = vi.fn(
      async (input: CloudCheckpointHostRequest): Promise<unknown> =>
        input.action === "prepare" ? review : status,
    );
    const client = createCloudCheckpointClient({ scope, request });
    const lifetime = openCloudAccountLifetime({
      ...authority,
      create: () => openCloudCheckpointModel(client),
    });
    const stop = lifetime.subscribe(() => {});
    try {
      const previous = lifetime.getSnapshot().model;
      previous.setActive(true);
      previous.edit("pathsText", "src/app.ts");
      previous.edit("departureRevision", revision);
      await previous.prepare();
      expect(previous.getState().review).not.toBeNull();
      authority.emit("initial-discovery");
      expect(lifetime.getSnapshot().model).toBe(previous);
      expect(previous.getState()).toMatchObject({
        pathsText: "src/app.ts",
        departureRevision: revision,
        review,
      });
      await previous.refresh();
      const late = deferred<unknown>();
      request.mockImplementationOnce(() => late.promise);
      const preparing = previous.prepare();
      authority.emit("retirement");
      const current = lifetime.getSnapshot().model;
      expect(current.getState()).toMatchObject({
        pathsText: "",
        departureRevision: "",
        review: null,
        status: null,
      });
      late.resolve(review);
      await preparing;
      const calls = request.mock.calls.length;
      previous.setActive(true);
      await previous.prepare();
      await previous.send(review);
      expect(request.mock.calls).toHaveLength(calls);
      expect(current.getState().review).toBeNull();
      current.setActive(true);
      current.edit("pathsText", "src/app.ts");
      await current.prepare();
      expect(current.getState().review).not.toBeNull();
      expect(
        request.mock.calls.some(([input]) =>
          ["commit", "upload", "continuous", "return.apply"].includes(input.action),
        ),
      ).toBe(false);
      authority.emit("retirement");
      expect(lifetime.getSnapshot().model.getState()).toMatchObject({
        pathsText: "",
        departureRevision: "",
        returnRevision: "",
        review: null,
      });
    } finally {
      stop();
    }
  });
});
