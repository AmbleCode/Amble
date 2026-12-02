import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import { resolveAccountAccess, type AccountApp, type AccountAccessPolicy } from "./policy.js";

const Id = z.string().min(1).max(200);
const Target = z.object({ workspaceId: Id, scriptName: Id }).strict();
const App = Target.extend({ appId: z.string().uuid(), hostId: Id }).strict();
const Grant = z
  .object({ accountId: z.string().uuid(), hostId: Id, appId: z.string().uuid(), deviceGrantId: Id })
  .strict();
const State = z
  .object({
    schemaVersion: z.literal(1),
    hostId: Id,
    ownerAccountId: z.string().uuid().nullable(),
    apps: z.array(App).max(1024),
    // Keep the v1 storage field so existing app-user associations survive the label rename.
    testerGrants: z.array(Grant).max(4096),
  })
  .strict();
type State = z.infer<typeof State>;
type Target = z.infer<typeof Target>;
const key = (target: Target) => JSON.stringify([target.workspaceId, target.scriptName]);

/** Selected host storage only. Identity/proof verification belongs to the caller. */
export class AccountAccessStore {
  private readonly file: string;
  private state: State;
  constructor(home: string, hostId: string) {
    if (!path.isAbsolute(home)) throw new Error("ACCOUNT_STORAGE_INVALID");
    Id.parse(hostId);
    this.file = path.join(home, "account-access.json");
    this.state = { schemaVersion: 1, hostId, ownerAccountId: null, apps: [], testerGrants: [] };
    if (existsSync(this.file)) {
      const stat = lstatSync(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 2 * 1024 ** 2)
        throw new Error("ACCOUNT_STORAGE_INVALID");
      this.state = State.parse(JSON.parse(readFileSync(this.file, "utf8")));
      if (this.state.hostId !== hostId) throw new Error("ACCOUNT_HOST_MISMATCH");
      const appIds = new Set(this.state.apps.map((app) => app.appId));
      if (
        appIds.size !== this.state.apps.length ||
        new Set(this.state.apps.map(key)).size !== this.state.apps.length ||
        this.state.apps.some((app) => app.hostId !== hostId) ||
        this.state.testerGrants.some((grant) => grant.hostId !== hostId || !appIds.has(grant.appId))
      )
        throw new Error("ACCOUNT_STORAGE_INVALID");
    }
  }
  private commit(next: State) {
    State.parse(next);
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = this.file + "." + randomUUID() + ".tmp";
    try {
      writeFileSync(temporary, JSON.stringify(next), { flag: "wx", mode: 0o600 });
      renameSync(temporary, this.file);
      this.state = next;
    } catch {
      try {
        unlinkSync(temporary);
      } catch {
        /* Never remove the committed store. */
      }
      throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
    }
  }
  /** A removed then recreated target gets a new app ID; old grants cannot carry over. */
  syncApps(targets: readonly Target[]): AccountApp[] {
    const parsed = z.array(Target).max(1024).parse(targets);
    if (new Set(parsed.map(key)).size !== parsed.length) throw new Error("ACCOUNT_APP_ID_INVALID");
    const previous = new Map(this.state.apps.map((app) => [key(app), app]));
    const apps = parsed.map(
      (target) =>
        previous.get(key(target)) ??
        Object.assign({}, target, { appId: randomUUID(), hostId: this.state.hostId }),
    );
    const active = new Set(apps.map((app) => app.appId));
    const testerGrants = this.state.testerGrants.filter((grant) => active.has(grant.appId));
    if (
      JSON.stringify(apps) !== JSON.stringify(this.state.apps) ||
      testerGrants.length !== this.state.testerGrants.length
    )
      this.commit({ ...this.state, apps, testerGrants });
    return apps.map((app) => Object.assign({}, app));
  }
  /** The host-owned stable app for one instantiated target, if it still exists. */
  appFor(target: Target): AccountApp | null {
    const parsed = Target.parse(target);
    const app = this.state.apps.find(
      (candidate) =>
        candidate.workspaceId === parsed.workspaceId && candidate.scriptName === parsed.scriptName,
    );
    return app ? Object.assign({}, app) : null;
  }
  /** Only trusted local-host sign-in/sign-out can call this; remote login cannot. */
  bindOwner(accountId: string | null) {
    z.string().uuid().nullable().parse(accountId);
    // Signing out fails closed: the account stops being the owner now, even if saving that fails.
    if (accountId === null) this.state = { ...this.state, ownerAccountId: null };
    this.commit({ ...this.state, ownerAccountId: accountId });
  }
  /** The bound owner account, if any. Remote clients may be admitted as this
   * account but can never change it; `bindOwner` stays local-only. */
  ownerAccountId(): string | null {
    return this.state.ownerAccountId;
  }
  /** A verified account and a currently authenticated original app-user credential are required. */
  associateTester(
    input: { accountId: string; appId: string; deviceGrantId: string },
    allows: AccountAccessPolicy["allowsTesterGrant"],
  ) {
    const grant = Grant.parse({ ...input, hostId: this.state.hostId });
    const app = this.state.apps.find((candidate) => candidate.appId === grant.appId);
    if (!app || !allows(grant.deviceGrantId, app)) throw new Error("ACCOUNT_ACCESS_DENIED");
    // Repeating sign-in is idempotent. A stolen/local cached grant cannot be rebound to another account.
    const existing = this.state.testerGrants.find(
      (item) => item.deviceGrantId === grant.deviceGrantId,
    );
    if (existing) {
      if (existing.accountId !== grant.accountId || existing.appId !== grant.appId)
        throw new Error("ACCOUNT_GRANT_ALREADY_BOUND");
      return;
    }
    this.commit({ ...this.state, testerGrants: [...this.state.testerGrants, grant] });
  }
  resolve(accountId: string, allows: AccountAccessPolicy["allowsTesterGrant"]) {
    z.string().uuid().parse(accountId);
    return resolveAccountAccess({
      accountId,
      hostId: this.state.hostId,
      hostOwnerAccountId: this.state.ownerAccountId,
      apps: this.state.apps,
      testerGrants: this.state.testerGrants,
      allowsTesterGrant: allows,
    });
  }
}
