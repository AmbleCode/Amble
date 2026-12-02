import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { createPreviewOwnerRoutes } from "./owner-routes.js";

const homes: string[] = [];
afterEach(async () => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});

async function fixture(
  nativeTargets?: () => Promise<
    Array<{
      workspaceId: string;
      scriptName: string;
      projectId: string;
      targetId: string;
      title: string;
    }>
  >,
  includeWebTarget = true,
  offer: () => unknown = () => ({}),
  streamSources?: () => Promise<readonly { id: string; displayLabel?: string }[]>,
) {
  const home = await mkdtemp(path.join(tmpdir(), "amble-native-owner-routes-"));
  homes.push(home);
  const target = { workspaceId: "workspace-1", scriptName: "app" };
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => null,
    isConfiguredService: async () => true,
    launch: async () => ({}),
  });
  const app = express();
  app.use((req, res, next) => {
    if (req.headers.authorization !== "owner-fixture") {
      res.sendStatus(401);
      return;
    }
    next();
  });
  app.use(express.json());
  app.use(
    createPreviewOwnerRoutes({
      host,
      targets: async () => (includeWebTarget ? [{ ...target, title: "Web" }] : []),
      nativeTargets,
      offer,
      streamSources,
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture address");
  const base = `http://127.0.0.1:${address.port}`;
  const request = (body: unknown) =>
    fetch(`${base}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "owner-fixture" },
      body: JSON.stringify(body),
    });
  const close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return { host, target, request, base, close };
}

test("stream picker exposes labels and ids only, without issuing a grant", async () => {
  const sources = vi.fn(async () => [
    { id: "game", displayLabel: "Game preview", targetRef: "private-host-path" },
    { id: "notes" },
  ]);
  const f = await fixture(undefined, true, undefined, sources);
  try {
    const approve = vi.spyOn(f.host.access, "approve");
    const denied = await fetch(`${f.base}/stream-sources`);
    expect(denied.status).toBe(401);
    expect(sources).not.toHaveBeenCalled();
    const response = await fetch(`${f.base}/stream-sources`, {
      headers: { Authorization: "owner-fixture" },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { id: "game", displayLabel: "Game preview" },
      { id: "notes" },
    ]);
    expect(approve).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});

test.each([
  { name: "missing", sources: undefined, status: 503 },
  { name: "empty", sources: async () => [], status: 200 },
  {
    name: "failed",
    sources: async () => {
      throw new Error("private-detail");
    },
    status: 503,
  },
])("stream discovery distinguishes $name providers", async ({ sources, status }) => {
  const f = await fixture(undefined, true, undefined, sources);
  try {
    const response = await fetch(`${f.base}/stream-sources`, {
      headers: { Authorization: "owner-fixture" },
    });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(
      response.status === 200 ? [] : { code: "PREVIEW_ACCESS_UNAVAILABLE" },
    );
  } finally {
    await f.close();
  }
});

test("unavailable relay refuses invitation before creating a pending grant", async () => {
  const f = await fixture(undefined, true, () => {
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  });
  const approve = vi.spyOn(f.host.access, "approve");
  const createTeamInvitation = vi.spyOn(f.host.teams, "createInvitation");
  try {
    const response = await f.request({ ...f.target, label: "test viewer" });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
    expect(approve).not.toHaveBeenCalled();

    const teamResponse = await fetch(`${f.base}/teams/invitation`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "owner-fixture" },
      body: JSON.stringify({ teamId: "team-1" }),
    });
    expect(teamResponse.status).toBe(503);
    expect(await teamResponse.json()).toEqual({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
    expect(createTeamInvitation).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});

const nativeTarget = {
  workspaceId: "workspace-1",
  scriptName: "app",
  projectId: "project-1",
  targetId: "sim-1",
  title: "Android Emulator",
};

test("native approval fails closed when no registered native target provider exists", async () => {
  const f = await fixture();
  const response = await f.request({
    ...f.target,
    label: "phone",
    nativeScope: { projectId: "project-1", targetId: "sim-1", grant: "view" },
  });
  expect(response.status).toBe(403);
  await f.close();
});

test("native approval requires an exact registered target and attach-only policy", async () => {
  const f = await fixture(async () => [nativeTarget]);
  const wrongTarget = await f.request({
    ...f.target,
    label: "phone",
    nativeScope: { projectId: "project-1", targetId: "other", grant: "view" },
  });
  expect(wrongTarget.status).toBe(403);
  const wrongPolicy = await f.request({
    ...f.target,
    label: "phone",
    launchPolicy: "start-or-attach",
    nativeScope: { projectId: "project-1", targetId: "sim-1", grant: "view" },
  });
  expect(wrongPolicy.status).toBe(403);
  await f.close();
});

test("web approval remains unchanged and native credentials persist a scoped grant", async () => {
  const f = await fixture(async () => [nativeTarget]);
  const web = await f.request({ ...f.target, label: "browser", launchPolicy: "attach-only" });
  expect(web.status).toBe(200);
  enrollTest(f.host.access, ((await web.json()) as { code: string }).code);
  const native = await f.request({
    ...f.target,
    label: "phone",
    nativeScope: { projectId: "project-1", targetId: "sim-1", grant: "control" },
  });
  expect(native.status).toBe(200);
  const code = (await native.json()) as { code: string };
  const enrolled = enrollTest(f.host.access, code.code);
  expect(f.host.access.authenticate(enrolled.credential).nativeScope).toEqual({
    projectId: "project-1",
    targetId: "sim-1",
    grant: "control",
  });
  await f.close();
});

test("native targets are listed separately from web targets", async () => {
  const f = await fixture(async () => [nativeTarget]);
  const response = await fetch(`${f.base}/`, { headers: { Authorization: "owner-fixture" } });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    targets: [{ title: "Web" }],
    nativeTargets: [nativeTarget],
  });
  await f.close();
});

test("native approval does not require a web service target", async () => {
  const f = await fixture(async () => [nativeTarget], false);
  const native = await f.request({
    ...f.target,
    label: "phone",
    nativeScope: { projectId: "project-1", targetId: "sim-1", grant: "view" },
  });
  expect(native.status).toBe(200);
  const web = await f.request({ ...f.target, label: "browser", launchPolicy: "attach-only" });
  expect(web.status).toBe(403);
  await f.close();
});

test("a Web Access refusal is specific and mints nothing; other offer failures keep their code", async () => {
  for (const [message, status, code] of [
    ["WEB_ACCESS_UNAVAILABLE", 409, "WEB_ACCESS_UNAVAILABLE"],
    ["PREVIEW_ACCESS_UNAVAILABLE", 503, "PREVIEW_ACCESS_UNAVAILABLE"],
  ] as const) {
    const f = await fixture(undefined, true, () => {
      throw new Error(message);
    });
    try {
      const approve = vi.spyOn(f.host.access, "approve");
      const response = await f.request({ ...f.target, label: "Alex" });
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ code });
      expect(approve).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  }
});
