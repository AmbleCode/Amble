import { closeSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import { ManagerPeerBindingSchema, type ManagerPeerBinding } from "@getpaseo/protocol/manager-peer";
import {
  ManagerPeerCatalogueSchema,
  ManagerPeerRouteSchema,
  type ManagerPeerCatalogue,
  type ManagerPeerRoute,
} from "@getpaseo/protocol/manager-peer-management";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";

const Catalogue = z
  .object({ catalogue: ManagerPeerCatalogueSchema, route: ManagerPeerRouteSchema })
  .strict();
const Link = z
  .object({
    binding: ManagerPeerBindingSchema,
    route: ManagerPeerRouteSchema,
    state: z.enum(["active", "withdrawn"]),
  })
  .strict();
export type ManagerPeerLink = z.infer<typeof Link>;
interface Database {
  exec(sql: string): void;
  close(): void;
  prepare(sql: string): {
    get(...args: unknown[]): Record<string, unknown> | undefined;
    all(...args: unknown[]): Record<string, unknown>[];
    run(...args: unknown[]): unknown;
  };
}
/** Credential-free route associations; the native task, peer grant and queue retain their own owners. */
export class ManagerPeerLinksStore {
  private readonly database: Database;
  private readonly listeners = new Set<(taskId?: string) => void>();
  private closed = false;
  constructor(
    file: string,
    private readonly sourceHostId: string,
    private readonly sourcePin: string,
  ) {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    try {
      closeSync(openSync(file, "wx", 0o600));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
      DatabaseSync: new (file: string) => Database;
    };
    this.database = new DatabaseSync(file);
    this.database.exec(
      "PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS manager_peer_links(kind TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(kind,id));",
    );
  }
  private current() {
    if (this.closed) throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
  }
  private route(hostId: string, pin: string, route: ManagerPeerRoute) {
    for (const offer of [route.offer, route.relayOffer, route.lanOffer, route.overlayOffer])
      if (offer && (offer.serverId !== hostId || offer.daemonPublicKeyB64 !== pin))
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    if (hostId === this.sourceHostId) throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
  saveCatalogue(catalogue: ManagerPeerCatalogue, route: ManagerPeerRoute) {
    this.current();
    const value = Catalogue.parse({ catalogue, route });
    this.route(catalogue.hostId, catalogue.publicPin, route);
    if (
      catalogue.projects.some(
        (p) =>
          p.hostId !== catalogue.hostId ||
          p.sources.some(
            (s) =>
              s.hostId !== p.hostId ||
              s.projectId !== p.projectId ||
              s.workspaceId !== p.workspaceId,
          ),
      )
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    const previous = this.catalogues().find((item) => item.catalogue.hostId === catalogue.hostId);
    if (previous && previous.catalogue.publicPin !== catalogue.publicPin)
      this.withdraw(catalogue.hostId);
    this.database
      .prepare(
        "INSERT INTO manager_peer_links(kind,id,body) VALUES('catalogue',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body",
      )
      .run(catalogue.hostId, JSON.stringify(value));
    this.notify();
  }
  catalogues(): z.infer<typeof Catalogue>[] {
    this.current();
    return this.database
      .prepare("SELECT body FROM manager_peer_links WHERE kind='catalogue'")
      .all()
      .map((row) => Catalogue.parse(JSON.parse(String(row.body))));
  }
  saveLink(binding: ManagerPeerBinding, route: ManagerPeerRoute) {
    this.current();
    const value = Link.parse({ binding, route, state: "active" });
    this.route(binding.targetHostId, binding.targetPin, route);
    if (binding.sourceHostId !== this.sourceHostId || binding.sourcePin !== this.sourcePin)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    const previous = this.get(binding.grantId);
    if (
      previous &&
      (previous.state !== "active" ||
        managerPeerDigest(previous.binding) !== managerPeerDigest(binding))
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    this.database
      .prepare(
        "INSERT INTO manager_peer_links(kind,id,body) VALUES('link',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body",
      )
      .run(binding.grantId, JSON.stringify(value));
    this.notify(binding.sourceTaskId);
  }
  get(id: string): ManagerPeerLink | null {
    this.current();
    const row = this.database
      .prepare("SELECT body FROM manager_peer_links WHERE kind='link' AND id=?")
      .get(id);
    return row ? Link.parse(JSON.parse(String(row.body))) : null;
  }
  list(): ManagerPeerLink[] {
    this.current();
    return this.database
      .prepare("SELECT body FROM manager_peer_links WHERE kind='link'")
      .all()
      .map((row) => Link.parse(JSON.parse(String(row.body))));
  }
  find(
    taskId: string,
    proposalDigest: string,
    hostId: string,
    projectId: string,
    workspaceId: string,
  ) {
    return this.list().find(
      (item) =>
        item.state === "active" &&
        item.binding.sourceTaskId === taskId &&
        item.binding.proposalDigest === proposalDigest &&
        item.binding.targetHostId === hostId &&
        item.binding.targetProjectId === projectId &&
        item.binding.targetWorkspaceId === workspaceId,
    );
  }
  withdraw(hostId: string) {
    this.current();
    this.database
      .prepare("DELETE FROM manager_peer_links WHERE kind='catalogue' AND id=?")
      .run(hostId);
    for (const link of this.list())
      if (link.binding.targetHostId === hostId && link.state === "active") {
        this.withdrawGrant(link.binding.grantId);
      }
    this.notify();
  }
  withdrawGrant(grantId: string) {
    this.current();
    const link = this.get(grantId);
    if (!link || link.state !== "active") return;
    this.database
      .prepare("UPDATE manager_peer_links SET body=? WHERE kind='link' AND id=?")
      .run(JSON.stringify({ ...link, state: "withdrawn" }), grantId);
    this.notify(link.binding.sourceTaskId);
  }
  subscribe(listener: (taskId?: string) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private notify(taskId?: string) {
    for (const listener of this.listeners) listener(taskId);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.listeners.clear();
    this.database.close();
  }
}
