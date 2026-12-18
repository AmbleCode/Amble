import { randomBytes, randomUUID } from "node:crypto";
import {
  AuthClientError,
  createAuthPkce,
  validateAuthRedirect,
  type AuthProvider,
  type AuthSession,
  type SupabaseAuthClient,
} from "../../../integrations/supabase/index.js";
import {
  billingFoundingInvalid,
  publicBillingStatus,
} from "../../../integrations/supabase/billing.js";
import type {
  BillingAction,
  BillingStatus,
  BillingCheckoutTier,
  BillingTransport,
} from "../../../integrations/supabase/billing.js";
import { AccountStorageError, type AccountSavedSession, type AccountStorage } from "./storage.js";
import { publicAccountStatus, type AccountCode, type AccountStatus } from "./status.js";
import { resolveAccountHostId, type AccountHostIdentityStorage } from "./host-identities.js";
import { resolveSignInMethod, type AccountSignInMethodStorage } from "./sign-in-method.js";

const BILLING_ACTIONS = new Set<BillingAction>([
  "status",
  "refresh",
  "checkout",
  "portal",
  "upgrade",
  "referral",
  "redeem",
]);

/** Only a checkout carries the billing term (month or year). */
function billingIntervalInvalid(action: BillingAction, interval: unknown): boolean {
  return action === "checkout"
    ? interval !== "month" && interval !== "year"
    : interval !== undefined;
}

/** Seats ride only on a Business checkout; the server enforces the allowed range. */
function billingSeatsInvalid(action: BillingAction, tier: unknown, seats: unknown): boolean {
  if (action === "checkout" && tier === "business")
    return typeof seats !== "number" || !Number.isSafeInteger(seats) || seats < 1 || seats > 10_000;
  return seats !== undefined;
}

/** A tier may only accompany a checkout or an upgrade, and must be server-owned. The Amble
 * Cloud add-on is selectable at checkout only; it is never a plan change. */
function billingTierInvalid(action: BillingAction, tier: unknown): boolean {
  if (tier === undefined) return false;
  const carriesTier = action === "checkout" || action === "upgrade";
  if (action === "checkout" && (tier === "cloud" || tier === "business")) return false;
  return !carriesTier || (tier !== "premium" && tier !== "ai");
}

/** A code may only accompany a redemption, in the bounded shape main re-checks. */
function billingCodeInvalid(action: BillingAction, code: unknown): boolean {
  if (code === undefined) return action === "redeem";
  return action !== "redeem" || typeof code !== "string" || !/^[A-Za-z0-9-]{4,40}$/.test(code);
}

/** Trusted composition owns receiver creation, browser launch and callback disposal. No IPC shape. */
export interface TrustedAccountAuthFlow {
  prepare(signal: AbortSignal): Promise<{
    redirectUrl: string;
    complete(input: {
      redirectUrl: string;
      authorizationUrl?: string;
      signal: AbortSignal;
    }): Promise<string>;
    dispose(): Promise<void>;
  }>;
}
interface Dependencies {
  client: SupabaseAuthClient | null;
  storage: AccountStorage;
  hostIdentities?: AccountHostIdentityStorage;
  signInMethods?: AccountSignInMethodStorage;
  browserFlow?: TrustedAccountAuthFlow;
  billing?: BillingTransport;
  now?: () => number;
  flowTimeoutMs?: number;
}
interface Attempt {
  generation: number;
  signal: AbortSignal;
}

function authFailure(): never {
  throw new AuthClientError();
}
function callbackCode(value: string, redirect: string): string {
  try {
    if (typeof value !== "string" || value.length > 4096) authFailure();
    const result = new URL(value);
    const expected = new URL(redirect);
    if (
      result.origin !== expected.origin ||
      result.pathname !== expected.pathname ||
      result.username ||
      result.password ||
      result.hash
    )
      authFailure();
    for (const [key, val] of expected.searchParams) {
      if (result.searchParams.getAll(key).length !== 1 || result.searchParams.get(key) !== val)
        authFailure();
    }
    if (
      [...result.searchParams.keys()].some(
        (key) => key !== "code" && !expected.searchParams.has(key),
      )
    )
      authFailure();
    const codes = result.searchParams.getAll("code");
    if (
      codes.length !== 1 ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(codes[0]!)
    )
      authFailure();
    return codes[0]!;
  } catch {
    throw new AuthClientError();
  }
}

/** One trusted owner per profile. No automatic network, timers, listeners, or LAN admission. */
export class AccountController {
  private readonly client: SupabaseAuthClient | null;
  private readonly now: () => number;
  private state: AccountStatus;
  private session: AuthSession | null = null;
  private saved: AccountSavedSession | null = null;
  private email: string | null = null;
  private generation = 0;
  private abort = new AbortController();
  private operations: Promise<unknown> = Promise.resolve();
  private closed = false;
  private readonly flowTimeout: number;
  private initialRestore: Promise<AccountStatus> | null = null;
  private initialStatusRead: Promise<void> | null = null;
  private initialStatusReady = false;

  constructor(private readonly dependencies: Dependencies) {
    this.client = dependencies.client;
    this.now = dependencies.now ?? Date.now;
    this.flowTimeout = dependencies.flowTimeoutMs ?? 180_000;
    if (!Number.isInteger(this.flowTimeout) || this.flowTimeout < 1 || this.flowTimeout > 300_000)
      authFailure();
    this.state = publicAccountStatus({ phase: this.client ? "signed-out" : "unconfigured" });
  }
  status(): AccountStatus {
    if (this.state.phase === "connected" && this.session && this.session.expiresAt <= this.now()) {
      return publicAccountStatus({ phase: "unavailable" });
    }
    return this.state;
  }
  /** First IPC observation waits for startup restoration, never provisional sign-out. */
  async readStatus(): Promise<AccountStatus> {
    if (this.closed || !this.client || this.generation !== 0 || this.session) return this.status();
    this.initialStatusRead ??= this.waitForInitialStatus();
    await this.initialStatusRead;
    if (this.initialStatusReady || this.generation !== 0 || this.closed) return this.status();
    // A slow credential store/transport must not erase a returning account's
    // drafts. Later observations remain local until this same restore settles.
    return publicAccountStatus({ phase: "unavailable" });
  }
  private async waitForInitialStatus(): Promise<void> {
    const attempt = this.attempt();
    let finish: () => void = () => undefined;
    const interrupted = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const timer = setTimeout(finish, 30_000);
    attempt.signal.addEventListener("abort", finish, { once: true });
    try {
      const initial = (this.initialRestore ?? this.refresh()).then(() => {
        if (this.active(attempt)) this.initialStatusReady = true;
        return undefined;
      });
      await Promise.race([initial, interrupted]);
    } finally {
      clearTimeout(timer);
      attempt.signal.removeEventListener("abort", finish);
    }
  }
  /** Main-only authority for the host-license adapter. Never returned through account IPC. */
  hostAuthorization(): { hostId: string; accessToken: string } | null {
    if (this.status().phase !== "connected" || !this.session || !this.saved) return null;
    return { hostId: this.saved.hostId, accessToken: this.session.accessToken };
  }
  /**
   * Main-only billing authority. The renderer asks for an action; the host id and
   * access token stay in main. Always resolves to a display-only projection.
   */
  async billing(
    action: BillingAction,
    interval?: unknown,
    tier?: unknown,
    code?: unknown,
    seats?: unknown,
    founding?: unknown,
  ): Promise<BillingStatus> {
    if (!this.client) return publicBillingStatus({ code: "BILLING_SETUP_REQUIRED" });
    if (!BILLING_ACTIONS.has(action))
      return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
    // V1 is monthly-only and only a checkout carries the interval.
    if (billingIntervalInvalid(action, interval))
      return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
    // A server-owned tier id may only accompany a checkout or an upgrade; the
    // price and the credit are chosen server-side.
    if (billingTierInvalid(action, tier))
      return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
    if (action === "upgrade" && tier === undefined)
      return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
    if (billingSeatsInvalid(action, tier, seats))
      return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
    // A friend's code may only accompany a redemption; its meaning is server-side.
    if (
      billingCodeInvalid(action, code) ||
      billingFoundingInvalid(action, interval, tier, founding)
    )
      return publicBillingStatus({ code: "BILLING_REQUEST_INVALID" });
    const authorization = this.hostAuthorization();
    if (!authorization) return publicBillingStatus({ code: "ACCOUNT_AUTH_REQUIRED" });
    if (!this.dependencies.billing) return publicBillingStatus({ code: "BILLING_SETUP_REQUIRED" });
    return this.dependencies.billing.request({
      action,
      hostId: authorization.hostId,
      accessToken: authorization.accessToken,
      ...(action === "checkout" ? { interval: interval as "month" | "year" } : {}),
      ...(action === "checkout" && tier === "business" ? { seats: seats as number } : {}),
      ...(founding === true ? { founding } : {}),
      ...((action === "checkout" || action === "upgrade") && tier
        ? { tier: tier as BillingCheckoutTier }
        : {}),
      ...(action === "redeem" ? { code: code as string } : {}),
    });
  }
  /** Main-only local binding authority. The daemon supplies its own host identity. */
  bindingAuthorization() {
    if (this.closed || this.status().phase !== "connected" || !this.session) return null;
    return {
      userId: this.session.user.id,
      generation: this.generation,
      accessToken: this.session.accessToken,
      expiresAt: this.session.expiresAt,
      signal: this.abort.signal,
    };
  }
  isBindingAuthorizationCurrent(identity: { userId: string; generation: number }) {
    const current = this.bindingAuthorization();
    return (
      !!current && current.userId === identity.userId && current.generation === identity.generation
    );
  }
  /** Main-only deletion authority; the renderer never receives session credentials. */
  deletionIdentity() {
    return this.session ? { userId: this.session.user.id, generation: this.generation } : null;
  }
  async deletionAuthorization() {
    if (!this.session || this.session.expiresAt <= this.now() + 60_000) await this.refresh();
    if (!this.session || this.session.expiresAt <= this.now() || this.closed) return null;
    return {
      userId: this.session.user.id,
      generation: this.generation,
      accessToken: this.session.accessToken,
    };
  }
  async clearDeletedAccount(identity: { userId: string; generation: number }) {
    if (this.session?.user.id !== identity.userId || this.generation !== identity.generation)
      return;
    const result = await this.clear(false, true);
    if (result.code && result.code !== "ACCOUNT_AUTH_REQUIRED")
      throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  }
  /** Keep token renewal before expiry even when the host-lease check is a minute away. */
  nextRefreshDelayMs(): number {
    if (this.state.phase !== "connected" || !this.session) return Infinity;
    return Math.max(1000, this.session.expiresAt - this.now() - 60_000);
  }
  private active(attempt: Attempt): boolean {
    return !this.closed && attempt.generation === this.generation && !attempt.signal.aborted;
  }
  private attempt(): Attempt {
    return { generation: this.generation, signal: this.abort.signal };
  }
  private invalidate(): Attempt {
    this.generation++;
    this.abort.abort();
    this.abort = new AbortController();
    this.email = null;
    return this.attempt();
  }
  private async identity(): Promise<void> {
    if (this.saved || !this.client) return;
    const saved = await this.dependencies.storage.read();
    if (saved && saved.projectUrl !== this.client.projectUrl) throw new AccountStorageError();
    this.saved = saved ?? { hostId: randomUUID(), projectUrl: this.client.projectUrl };
  }
  private execute(
    attempt: Attempt,
    operation: () => Promise<void>,
    cleanup = false,
  ): Promise<AccountStatus> {
    const result = this.operations.then(async () => {
      if (!this.client || (!cleanup && !this.active(attempt))) return this.status();
      try {
        await this.identity();
        if (cleanup || this.active(attempt)) await operation();
      } catch (error) {
        if (this.active(attempt)) {
          let code: AccountCode = "ACCOUNT_UNAVAILABLE";
          if (error instanceof AccountStorageError) code = "ACCOUNT_STORAGE_UNAVAILABLE";
          if (error instanceof AuthClientError) code = error.code;
          this.state = publicAccountStatus({ phase: "unavailable", code });
        }
      }
      return this.status();
    });
    this.operations = result.catch(() => undefined);
    return result;
  }
  private async commit(
    value: AuthSession,
    attempt: Attempt,
    provider?: AuthSession["user"]["provider"],
  ): Promise<void> {
    if (!this.active(attempt)) return;
    if (this.session && this.session.user.id !== value.user.id) authFailure();
    if (!this.dependencies.hostIdentities) throw new AccountStorageError();
    const hostId = await resolveAccountHostId({
      storage: this.dependencies.hostIdentities,
      client: this.client!,
      saved: this.saved!,
      userId: value.user.id,
      accessToken: value.accessToken,
      signal: attempt.signal,
      current: () => this.active(attempt),
    });
    if (!hostId || !this.active(attempt)) return;
    const saved = {
      hostId,
      projectUrl: this.saved!.projectUrl,
      refreshToken: value.refreshToken,
    };
    if (this.saved?.refreshToken !== value.refreshToken || this.saved.hostId !== hostId)
      await this.dependencies.storage.write(saved);
    if (!this.active(attempt)) {
      await this.dependencies.storage.write({ hostId: saved.hostId, projectUrl: saved.projectUrl });
      this.saved = { hostId: saved.hostId, projectUrl: saved.projectUrl };
      return;
    }
    this.saved = saved;
    const remembered = await resolveSignInMethod(
      this.dependencies.signInMethods,
      { projectUrl: saved.projectUrl, userId: value.user.id },
      provider ?? this.session?.user.provider ?? null,
    );
    if (!this.active(attempt)) return;
    const method = remembered ?? value.user.provider;
    this.session = { ...value, user: { ...value.user, ...(method ? { provider: method } : {}) } };
    this.email = null;
    this.state = publicAccountStatus({ phase: "connected", user: this.session.user });
  }
  private async saveIssuedToken(token: string, attempt: Attempt): Promise<void> {
    if (!this.active(attempt)) return;
    const saved = {
      hostId: this.saved!.hostId,
      projectUrl: this.saved!.projectUrl,
      refreshToken: token,
    };
    await this.dependencies.storage.write(saved);
    if (this.active(attempt)) this.saved = saved;
  }
  /** Explicit startup/retry hook. Composition may schedule refresh; construction does no I/O. */
  restore(): Promise<AccountStatus> {
    return this.refresh();
  }
  refresh(): Promise<AccountStatus> {
    const attempt = this.attempt();
    const result = this.execute(attempt, async () => {
      if (this.session && this.session.expiresAt > this.now() + 60_000) return;
      const token = this.session?.refreshToken ?? this.saved?.refreshToken;
      if (!token) {
        // A successful storage retry with no saved session must clear the old
        // unavailable state, without disrupting an in-flight email/browser flow.
        if (this.state.phase !== "signing-in") {
          this.state = publicAccountStatus({ phase: "signed-out" });
        }
        return;
      }
      await this.commit(
        await this.client!.refresh(token, attempt.signal, (issued) =>
          this.saveIssuedToken(issued, attempt),
        ),
        attempt,
      );
    });
    if (attempt.generation === 0) this.initialRestore ??= result;
    return result;
  }
  startEmail(email: string): Promise<AccountStatus> {
    if (this.session || this.closed || !this.client) return Promise.resolve(this.status());
    const attempt = this.invalidate();
    this.state = publicAccountStatus({ phase: "signing-in" });
    return this.execute(attempt, async () => {
      await this.client!.requestEmail(email, attempt.signal);
      if (this.active(attempt)) this.email = email;
    });
  }
  /** Exchange a password grant with Auth. The credential is never persisted or echoed. */
  signInWithPassword(email: string, password: string): Promise<AccountStatus> {
    if (this.session || this.closed || !this.client) return Promise.resolve(this.status());
    const attempt = this.invalidate();
    this.state = publicAccountStatus({ phase: "signing-in" });
    return this.execute(attempt, async () => {
      await this.commit(
        await this.client!.signInWithPassword(email, password, attempt.signal, (issued) =>
          this.saveIssuedToken(issued, attempt),
        ),
        attempt,
        "email",
      );
    });
  }
  verifyEmail(token: string): Promise<AccountStatus> {
    const attempt = this.attempt();
    return this.execute(attempt, async () => {
      if (this.session) return;
      if (!this.email) authFailure();
      await this.commit(
        await this.client!.verifyEmail(this.email, token, attempt.signal, (issued) =>
          this.saveIssuedToken(issued, attempt),
        ),
        attempt,
        "email",
      );
    });
  }
  signInWithProvider(provider: AuthProvider): Promise<AccountStatus> {
    return this.browserSignIn({ provider });
  }
  signInWithMagicLink(email: string): Promise<AccountStatus> {
    return this.browserSignIn({ email });
  }
  private browserSignIn(
    method: { provider: AuthProvider } | { email: string },
  ): Promise<AccountStatus> {
    if (this.session || this.closed || !this.client) return Promise.resolve(this.status());
    const attempt = this.invalidate();
    this.state = publicAccountStatus({ phase: "signing-in" });
    return this.execute(attempt, async () => {
      if (!this.dependencies.browserFlow) throw new AuthClientError("ACCOUNT_SETUP_REQUIRED");
      const flowAbort = new AbortController();
      const abort = () => flowAbort.abort();
      attempt.signal.addEventListener("abort", abort, { once: true });
      const timer = setTimeout(abort, this.flowTimeout);
      let onAbort: () => void = () => undefined;
      const interrupted = new Promise<never>((_, reject) => {
        onAbort = () => reject(new AuthClientError());
        flowAbort.signal.addEventListener("abort", onAbort, { once: true });
      });
      void interrupted.catch(() => undefined);
      let flow: Awaited<ReturnType<TrustedAccountAuthFlow["prepare"]>> | undefined;
      let issuedToken: string | null = null;
      try {
        const preparation = this.dependencies.browserFlow
          .prepare(flowAbort.signal)
          .then(async (prepared) => {
            if (flowAbort.signal.aborted) {
              await prepared.dispose();
              authFailure();
            }
            return prepared;
          });
        flow = await Promise.race([preparation, interrupted]);
        const redirect = new URL(validateAuthRedirect(flow.redirectUrl));
        if (redirect.search) authFailure();
        redirect.searchParams.set("state", randomBytes(32).toString("base64url"));
        const pkce = createAuthPkce();
        let authorizationUrl: string | undefined;
        if ("provider" in method)
          authorizationUrl = this.client!.authorizeUrl(
            method.provider,
            redirect.href,
            pkce.challenge,
          );
        else
          await Promise.race([
            this.client!.requestEmail(method.email, flowAbort.signal, {
              redirectUrl: redirect.href,
              challenge: pkce.challenge,
            }),
            interrupted,
          ]);
        const callback = await Promise.race([
          flow.complete({ redirectUrl: redirect.href, authorizationUrl, signal: flowAbort.signal }),
          interrupted,
        ]);
        if (!this.active(attempt) || flowAbort.signal.aborted) return;
        const value = await Promise.race([
          this.client!.exchange(
            callbackCode(callback, redirect.href),
            pkce.verifier,
            flowAbort.signal,
            async (issued) => {
              if (flowAbort.signal.aborted) return;
              await this.saveIssuedToken(issued, attempt);
              issuedToken = issued;
            },
          ),
          interrupted,
        ]);
        if (flowAbort.signal.aborted) return;
        await this.commit(value, attempt, "provider" in method ? method.provider : "email");
      } finally {
        clearTimeout(timer);
        attempt.signal.removeEventListener("abort", abort);
        flowAbort.signal.removeEventListener("abort", onAbort);
        // A timed-out browser attempt is cancelled, even if Auth issued a
        // token just before the deadline. An ordinary /user outage keeps it.
        if (
          flowAbort.signal.aborted &&
          issuedToken &&
          this.active(attempt) &&
          this.saved?.refreshToken === issuedToken
        ) {
          const saved = { hostId: this.saved.hostId, projectUrl: this.saved.projectUrl };
          await this.dependencies.storage.write(saved);
          this.saved = saved;
        }
        flowAbort.abort();
        await flow?.dispose();
      }
    });
  }
  cancelSignIn(): Promise<AccountStatus> {
    if (this.session) return Promise.resolve(this.status());
    return this.clear(false);
  }
  signOut(): Promise<AccountStatus> {
    return this.clear(true);
  }
  private clear(revoke: boolean, forget = revoke): Promise<AccountStatus> {
    if (this.closed) return Promise.resolve(this.status());
    const access = this.session?.accessToken;
    const attempt = this.invalidate();
    this.session = null;
    this.state = publicAccountStatus({ phase: this.client ? "signed-out" : "unconfigured" });
    return this.execute(
      attempt,
      async () => {
        // Display only, so a file that cannot be removed does not stop sign-out.
        if (forget) await this.dependencies.signInMethods?.remove().catch(() => {});
        const saved = { hostId: this.saved!.hostId, projectUrl: this.saved!.projectUrl };
        this.saved = saved;
        await this.dependencies.storage.write(saved);
        // A newer sign-in must not cancel the prior explicit sign-out's cleanup.
        if (revoke && access) await this.client!.logout(access, new AbortController().signal);
      },
      true,
    );
  }
  /** Abort pending work and release memory; retains already committed refresh credentials for restart. */
  async dispose(): Promise<void> {
    this.invalidate();
    this.closed = true;
    await this.operations;
    this.session = null;
    this.saved = null;
    this.state = publicAccountStatus({ phase: this.client ? "signed-out" : "unconfigured" });
  }
}
