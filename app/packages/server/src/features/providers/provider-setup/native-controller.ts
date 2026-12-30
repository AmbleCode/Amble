import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { ProviderSetupStateSchema } from "@getpaseo/protocol/provider-setup";
import type { NativeAccountSetup, NativeAccountSetupStatus } from "./native-account.js";

interface Job {
  setup: NativeAccountSetup;
  running: boolean;
  method?: "browser" | "code";
  failed: boolean;
  authenticated?: NativeAccountSetupStatus;
  challenge?: Pick<NativeAccountSetupStatus, "verificationUrl" | "userCode">;
  timer?: ReturnType<typeof setTimeout>;
}

/** Owns native login lifetimes and retains only validated device challenges. */
export class NativeAccountController {
  private readonly jobs = new Map<string, Job>();

  cancel(provider: string): void {
    const job = this.jobs.get(provider);
    this.jobs.delete(provider);
    if (!job) return;
    clearTimeout(job.timer);
    job.challenge = undefined;
    void job.setup.cancel().catch(() => undefined);
  }

  dispose(): void {
    for (const provider of this.jobs.keys()) this.cancel(provider);
  }

  async check(input: {
    provider: string;
    action: "check" | "login" | "login-browser" | "login-code";
    state: ProviderSetupState;
    create: () => NativeAccountSetup | undefined;
    requireCurrent: () => void;
    onAuthenticated: () => void;
  }): Promise<ProviderSetupState | undefined> {
    const { provider } = input;
    let job = this.jobs.get(provider);
    if (!job) {
      const setup = input.create();
      if (!setup) return undefined;
      job = { setup, running: false, failed: false };
      this.jobs.set(provider, job);
    }
    const status = job.authenticated ?? (await job.setup.check());
    input.requireCurrent();
    const parsed = ProviderSetupStateSchema.safeParse({ ...input.state, ...status });
    if (!parsed.success) throw new Error("PROVIDER_SETUP_FAILED");
    const safe = parsed.data;
    const canLogin = nativeCanLogin(safe);
    if (input.action === "login-code" && !safe.canLoginWithCode)
      throw new Error("PROVIDER_SETUP_FAILED");
    if (input.action !== "check" && safe.auth === "required" && canLogin && !job.running)
      this.start(
        provider,
        job,
        input.action === "login-code"
          ? "code"
          : input.action === "login-browser"
            ? "browser"
            : undefined,
        input,
      );
    return nativeJobState(job, safe, canLogin);
  }

  private start(
    provider: string,
    job: Job,
    method: "browser" | "code" | undefined,
    input: { requireCurrent: () => void; onAuthenticated: () => void },
  ): void {
    job.running = true;
    job.method = method;
    job.failed = false;
    const current = () => this.jobs.get(provider) === job;
    job.timer = setTimeout(() => {
      if (!current()) return;
      job.running = false;
      job.failed = true;
      job.challenge = undefined;
      void job.setup.cancel().catch(() => undefined);
    }, 180_000);
    job.timer.unref();
    void job.setup
      .login(method)
      .then((result) => {
        if (!current() || !job.running) return;
        input.requireCurrent();
        if (result.auth === "authenticated") {
          input.onAuthenticated();
          job.authenticated = { ...result, verificationUrl: undefined, userCode: undefined };
        }
        job.running = false;
        job.failed = result.auth !== "authenticated";
        job.challenge = undefined;
        clearTimeout(job.timer);
        return undefined;
      })
      .catch(() => {
        if (!current()) return;
        job.running = false;
        job.failed = true;
        job.challenge = undefined;
        clearTimeout(job.timer);
        return undefined;
      });
  }
}

function nativeCanLogin(safe: ProviderSetupState): boolean {
  if (safe.auth === "unknown") return false;
  if (!safe.accountServices) return true;
  return (
    !!safe.accountService &&
    safe.accountServices.some((service) => service.id === safe.accountService)
  );
}
function nativeInstructions(
  auth: ProviderSetupState["auth"],
  login: ProviderSetupState["login"],
): string {
  if (auth === "authenticated")
    return "Account connected. Next, Amble will refresh this provider's models.";
  if (login === "running")
    return "Finish signing in in the browser. Amble will check again automatically.";
  if (auth === "unknown")
    return "The installed CLI cannot verify this account. Complete sign-in on the host computer; the account stays inactive until native verification is supported.";
  return "Sign in with the provider CLI on the host computer, then check again.";
}
function nativeJobState(job: Job, safe: ProviderSetupState, canLogin: boolean): ProviderSetupState {
  if (job.running && (safe.verificationUrl || safe.userCode))
    job.challenge = { verificationUrl: safe.verificationUrl, userCode: safe.userCode };
  // Login completion and its host proof callback must precede authenticated status.
  const auth = job.running && safe.auth === "authenticated" ? "required" : safe.auth;
  let login: ProviderSetupState["login"] = "idle";
  if (auth !== "authenticated") {
    if (job.running) login = "running";
    else if (job.failed) login = "failed";
  }
  const challenge = login === "running" ? job.challenge : undefined;
  return {
    ...safe,
    auth,
    login,
    canLogin,
    verificationUrl: challenge?.verificationUrl,
    userCode: challenge?.userCode,
    instructions:
      login === "running" && job.method === "code"
        ? challenge?.userCode
          ? "Enter the one-time code on the provider's sign-in page."
          : "Requesting a sign-in code."
        : nativeInstructions(auth, login),
  };
}
