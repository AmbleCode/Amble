import { expect, test } from "vitest";
import { ACCOUNT_RETURN_LINK, createAccountBrowserFlow } from "./browser-flow.js";
import { isAccountReturnDeepLink } from "../../../account-deep-link.js";

const project = "https://abcdefghijklmnopqrst.supabase.co";
const code = "550e8400-e29b-41d4-a716-446655440000";

test("OAuth receiver rejects wrong state and accepts only its exact loopback callback", async () => {
  const abort = new AbortController();
  const flow = await createAccountBrowserFlow(project, async (authorizationUrl) => {
    const redirect = new URL(new URL(authorizationUrl).searchParams.get("redirect_to")!);
    const wrong = new URL(redirect);
    wrong.searchParams.set("state", "wrong");
    wrong.searchParams.set("code", code);
    const denial = await fetch(wrong);
    expect(denial.status).toBe(400);
    expect(await denial.text()).not.toContain(code);
    const missingCode = new URL(redirect);
    expect((await fetch(missingCode)).status).toBe(400);
    const wrongPath = new URL(redirect);
    wrongPath.pathname += "-other";
    wrongPath.searchParams.set("code", code);
    expect((await fetch(wrongPath)).status).toBe(400);
    const extraParameter = new URL(redirect);
    extraParameter.searchParams.set("code", code);
    extraParameter.searchParams.set("access_token", "forbidden");
    expect((await fetch(extraParameter)).status).toBe(400);
    redirect.searchParams.set("code", code);
    const accepted = await fetch(redirect);
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("cache-control")).toBe("no-store");
    expect(accepted.headers.get("referrer-policy")).toBe("no-referrer");
    expect(accepted.headers.get("x-content-type-options")).toBe("nosniff");
    expect(accepted.headers.get("content-type")).toBe("text/html; charset=utf-8");
    // The return page is a fixed document: it hands the browser back through the
    // app scheme and never echoes the callback or its code.
    expect(isAccountReturnDeepLink(ACCOUNT_RETURN_LINK)).toBe(true);
    const page = await accepted.text();
    expect(page).not.toContain(code);
    expect(page).not.toContain(redirect.searchParams.get("state")!);
    expect(page).toContain(`<a href="${ACCOUNT_RETURN_LINK}">Open Amble</a>`);
    expect(page).toContain(`window.location.href = "${ACCOUNT_RETURN_LINK}"`);
    expect(page).toContain("Amble is checking your sign-in");
    expect(page).not.toContain("Signed in to Amble");
    expect((await fetch(redirect)).status).toBe(400);
  }).prepare(abort.signal);
  const redirect = new URL(flow.redirectUrl);
  redirect.searchParams.set("state", "fixture-nonce");
  const authorization = new URL("/auth/v1/authorize", project);
  authorization.searchParams.set("redirect_to", redirect.href);
  try {
    const result = await flow.complete({
      redirectUrl: redirect.href,
      authorizationUrl: authorization.href,
      signal: abort.signal,
    });
    expect(new URL(result).searchParams.get("code")).toBe(code);
  } finally {
    await flow.dispose();
  }
  await expect(fetch(flow.redirectUrl)).rejects.toThrow();
});

test("cancel closes the receiver and unexpected authorization origins never open", async () => {
  const abort = new AbortController();
  let opens = 0;
  const flow = await createAccountBrowserFlow(project, async () => {
    opens++;
  }).prepare(abort.signal);
  const redirect = new URL(flow.redirectUrl);
  redirect.searchParams.set("state", "fixture-nonce");
  try {
    await expect(
      flow.complete({
        redirectUrl: redirect.href,
        authorizationUrl: "https://attacker.test/auth/v1/authorize",
        signal: abort.signal,
      }),
    ).rejects.toThrow("ACCOUNT_AUTH_FAILED");
    expect(opens).toBe(0);
  } finally {
    await flow.dispose();
  }
  const second = await createAccountBrowserFlow(project, async () => {}).prepare(abort.signal);
  const target = new URL(second.redirectUrl);
  target.searchParams.set("state", "fixture-nonce");
  const authorization = new URL("/auth/v1/authorize", project);
  authorization.searchParams.set("redirect_to", target.href);
  const pending = second.complete({
    redirectUrl: target.href,
    authorizationUrl: authorization.href,
    signal: abort.signal,
  });
  abort.abort();
  try {
    await expect(pending).rejects.toThrow("ACCOUNT_AUTH_FAILED");
  } finally {
    await second.dispose();
  }
});
