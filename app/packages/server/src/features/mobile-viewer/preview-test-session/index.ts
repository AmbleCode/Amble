import { createFixtureSocket } from "./socket.js";
import { createFixtureCatalog } from "./catalog.js";
import type { ProviderCatalog } from "../../../server/agent/agent-sdk-types.js";
import {
  fixturePermissions as permissions,
  fixtureNames as names,
  fixtureProjectIds as projectIds,
} from "./policy.js";
import { fixtureWorkspaceIds as workspaceIds } from "./policy.js";
export { fixtureRequestAllowed, projectFixtureFrame } from "./policy.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { lstat, mkdir, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { Server } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import type { Logger } from "pino";
import type { WebSocketLike, SessionAdmission } from "../../../server/websocket-server.js";
import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { ProjectScopePolicy } from "../../safety/project-scope-policy/index.js";
import {
  ModelLendingService,
  ModelLendingStore,
  ModelLendingDailyCounter,
} from "../../models/model-lending/index.js";

export const PREVIEW_TEST_SESSION_PATH = "/api/preview-test/ws";
export interface PreviewTestSessionDependencies {
  server: Server;
  home: string;
  secretFile: string;
  projects: ProjectRegistry;
  workspaces: WorkspaceRegistry;
  agent(id: string): Promise<StoredAgentRecord | null>;
  /** True while any installed add-on is configured to run; the fixture session is then refused. */
  pluginsEnabled(): boolean;
  attach(socket: WebSocketLike, admission: SessionAdmission): Promise<void>;
  revoke(principalId: string): void;
  logger: Logger;
  mockCatalog(): Promise<ProviderCatalog>;
}

export async function mountPreviewTestSession(
  deps: PreviewTestSessionDependencies,
): Promise<() => void> {
  const home = path.resolve(deps.home);
  if (path.resolve(deps.secretFile) !== path.join(home, "preview-test-bridge.secret"))
    throw new Error("PREVIEW_TEST_HOME_REQUIRED");
  const readSecret = async () => {
    const stats = await lstat(deps.secretFile);
    if (!stats.isFile() || stats.isSymbolicLink() || path.resolve(await realpath(home)) !== home)
      throw new Error("PREVIEW_TEST_SECRET_INVALID");
    const value = await readFile(deps.secretFile, "utf8");
    if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error("PREVIEW_TEST_SECRET_INVALID");
    await lstat(path.join(home, ".preview-test-scenarios-v1"));
    return value;
  };
  const secret = await readSecret();
  const principalId = `preview-test:${createHash("sha256").update(secret).digest("hex")}`;
  let active = true;
  const authority = { principalId, projectIds };
  const resources = new ProjectScopePolicy(authority, {
    projects: deps.projects,
    workspaces: deps.workspaces,
    agent: deps.agent,
  });
  const clients = new Set<WebSocket>();
  const validate = async () => {
    if (!active || deps.pluginsEnabled() || (await readSecret()) !== secret)
      throw new Error("PREVIEW_TEST_ACCESS_REVOKED");
    for (let i = 0; i < names.length; i++) {
      const expected = path.join(home, "sample-apps", names[i]!);
      const project = await deps.projects.get(projectIds[i]!);
      const workspace = await deps.workspaces.get(workspaceIds[i]!);
      if (
        !project ||
        project.archivedAt ||
        !workspace ||
        workspace.archivedAt ||
        workspace.projectId !== project.projectId ||
        path.resolve(await realpath(expected)) !== path.resolve(expected) ||
        path.resolve(await realpath(project.rootPath)) !== path.resolve(expected) ||
        path.resolve(await realpath(workspace.cwd)) !== path.resolve(expected)
      )
        throw new Error("PREVIEW_TEST_ROOT_INVALID");
    }
  };
  await validate();
  const catalog = createFixtureCatalog(await deps.mockCatalog());
  const lendingHome = path.join(home, "preview-test-session");
  await mkdir(lendingHome, { recursive: true });
  if (path.resolve(await realpath(lendingHome)) !== lendingHome)
    throw new Error("PREVIEW_TEST_HOME_REQUIRED");
  const store = new ModelLendingStore(lendingHome, ["mock"], true);
  store.replace(
    {
      grant: [...catalog.modelIds].map((model) => ({ provider: "mock", model })),
      limits: {},
      defaultLimits: { perDay: 200 },
    },
    [principalId],
  );
  const lending = new ModelLendingService(store, new ModelLendingDailyCounter(lendingHome), () => [
    { principalId, label: "Sample preview" },
  ]);
  const revoke = () => {
    if (!active) return;
    active = false;
    resources.revoke();
    deps.revoke(principalId);
    for (const client of clients) client.close(4003, "PREVIEW_TEST_ACCESS_REVOKED");
  };
  const timer = setInterval(() => {
    void validate().catch(revoke);
  }, 1000);
  timer.unref();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
  const identities = new Map<string, { sockets: Set<WebSocket>; expires: number }>();
  const reserveIdentity = (id: string, ws: WebSocket) => {
    for (const [key, value] of identities)
      if (!value.sockets.size && value.expires <= Date.now()) identities.delete(key);
    let identity = identities.get(id);
    if (id.length > 128 || (!identity && identities.size >= 64))
      throw new Error("PREVIEW_TEST_IDENTITY_LIMIT");
    if (!identity) {
      identity = { sockets: new Set(), expires: Infinity };
      identities.set(id, identity);
    }
    identity.sockets.add(ws);
    const held = identity;
    ws.once("close", () => {
      held.sockets.delete(ws);
      held.expires = Date.now() + 90000;
    });
  };
  const attachSocket = (ws: WebSocket) => {
    clients.add(ws);
    ws.once("close", () => clients.delete(ws));
    const facade = createFixtureSocket(ws, {
      validate,
      agent: deps.agent,
      resources,
      catalog,
      admitSend: (model) => lending.admit(principalId, "mock", model),
      reserveIdentity: (id) => reserveIdentity(id, ws),
    });
    void deps
      .attach(facade, {
        principalId,
        permissions,
      })
      .catch(() => ws.close(4003, "PREVIEW_TEST_ACCESS_DENIED"));
    deps.logger.info({ principalId }, "PREVIEW_TEST_SESSION_ATTACHED");
  };
  const upgrade = (
    request: import("node:http").IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer,
  ) => {
    if (request.url !== PREVIEW_TEST_SESSION_PATH) return;
    const accept = async () => {
      const peer = request.socket.remoteAddress ?? "";
      const provided = request.headers.authorization;
      const expected = `Bearer ${secret}`;
      if (
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer) ||
        request.headers.origin !== undefined ||
        typeof provided !== "string" ||
        Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(provided), Buffer.from(expected)) ||
        clients.size >= 32
      )
        throw new Error("PREVIEW_TEST_ACCESS_DENIED");
      await validate();
      wss.handleUpgrade(request, socket, head, attachSocket);
    };
    void accept().catch(() => {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\nPREVIEW_TEST_ACCESS_DENIED");
    });
  };
  deps.server.on("upgrade", upgrade);
  return () => {
    clearInterval(timer);
    deps.server.off("upgrade", upgrade);
    revoke();
    wss.close();
  };
}
