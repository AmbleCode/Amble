import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHostAccountAuthorization } from "./authorization.js";
import {
  HOST_ACCOUNT_AUTH_REQUIRED,
  type HostAccountPlan,
  type HostAccountTokens,
} from "../../../integrations/supabase/host-account.js";
import { createHostCloudEntitlementGate } from "../../account-billing/entitlements/index.js";
import type { CloudSubscriptionEntitlement } from "../../account-billing/entitlements/index.js";
import { mountHostAccount } from "./mount.js";

const JWT = `${"a".repeat(20)}.${"b".repeat(20)}.${"c".repeat(20)}`;
const env = { LYRE_HOST_ACCOUNT_EMAIL: "host@example.com", LYRE_HOST_ACCOUNT_PASSWORD: "pw" };
const accountAccess = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "pk",
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tokens(): HostAccountTokens {
  return {
    access: JWT,
    refresh: "r".repeat(16),
    accessExpiresAt: Date.now() + 3_600_000,
    subject: "11111111-1111-4111-8111-111111111111",
  };
}
const free = (): HostAccountPlan => ({
  tier: "free",
  expiresAt: new Date(Date.now() + 90_000).toISOString(),
  membershipExpiresAt: null,
});

function setup(options: {
  signIn?: () => Promise<HostAccountTokens>;
  tier?: string | null;
  entitlement?: CloudSubscriptionEntitlement;
  env?: NodeJS.ProcessEnv;
  accountAccess?: typeof accountAccess;
}) {
  const home = mkdtempSync(path.join(os.tmpdir(), "mount-host-account-"));
  dirs.push(home);
  const authorization = createHostAccountAuthorization();
  const read = vi.fn(
    async (): Promise<CloudSubscriptionEntitlement> =>
      options.entitlement ?? {
        active: true,
        source: "addon",
        validUntil: Date.now() + 86_400_000,
      },
  );
  const refresher = mountHostAccount({
    env: options.env ?? env,
    paseoHome: home,
    accountAccess: "accountAccess" in options ? options.accountAccess : accountAccess,
    applyLease: vi.fn(),
    tokens: authorization,
    createClient: () => ({
      signIn: options.signIn ?? (async () => tokens()),
      refresh: async () => tokens(),
      claim: async () => free(),
    }),
  });
  const gate = createHostCloudEntitlementGate({
    tier: () => options.tier ?? "free",
    tokens: authorization,
    read,
  });
  return { refresher, authorization, gate, read };
}

describe("host account token source for the Cloud entitlement gate", () => {
  it("qualifies an active add-on read with the signed-in host account's token", async () => {
    const { refresher, gate, read } = setup({});
    await flush();
    expect(await gate()).toBe(true);
    expect(read).toHaveBeenCalledWith(JWT);
    refresher?.close();
  });

  it("denies an inactive add-on", async () => {
    const { refresher, gate } = setup({
      entitlement: { active: false, source: null, validUntil: null },
    });
    await flush();
    expect(await gate()).toBe(false);
    refresher?.close();
  });

  it("denies when signed out: a rejected sign-in installs no token and nothing is read", async () => {
    const { refresher, authorization, gate, read } = setup({
      signIn: async () => {
        throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      },
    });
    await flush();
    expect(authorization.hasToken()).toBe(false);
    expect(await gate()).toBe(false);
    expect(read).not.toHaveBeenCalled();
    refresher?.close();
  });

  it("denies after the session closes: the bearer is cleared", async () => {
    const { refresher, authorization, gate } = setup({});
    await flush();
    expect(await gate()).toBe(true);
    refresher?.close();
    expect(authorization.hasToken()).toBe(false);
    // A fresh gate (no cached positive) sees no token.
    const after = createHostCloudEntitlementGate({
      tier: () => "free",
      tokens: authorization,
      read: async () => ({ active: true, source: "addon", validUntil: Date.now() + 1000 }),
    });
    expect(await after()).toBe(false);
  });

  it("clears a bearer the authorization refuses (not JWT-shaped) rather than keeping it", async () => {
    const { refresher, authorization } = setup({
      signIn: async () => ({ ...tokens(), access: "not-a-jwt-but-long-enough-token" }),
    });
    await flush();
    expect(authorization.hasToken()).toBe(false);
    refresher?.close();
  });

  it("admits the ai tier without any account session", async () => {
    const { refresher, gate, read } = setup({
      tier: "ai",
      signIn: async () => {
        throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      },
    });
    await flush();
    expect(await gate()).toBe(true);
    expect(read).not.toHaveBeenCalled();
    refresher?.close();
  });

  it("is inert without launch credentials or account access", () => {
    expect(setup({ env: {} }).refresher).toBeNull();
    expect(setup({ accountAccess: undefined }).refresher).toBeNull();
  });
});
