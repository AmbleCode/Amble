import { describe, expect, it } from "vitest";
import {
  describeNativeCallback,
  readNativeCallback,
  setPendingOAuthAttempt,
  submitOAuthCallback,
} from "./oauth-redirect";

const STATE = "abcdefghijklmnopqrstuvwx";

describe("native OAuth callback reading", () => {
  it("accepts an opaque code and ignores correlation parameters", () => {
    expect(
      readNativeCallback(
        `amble://account/callback?state=${STATE}&flow_id=abc&code=opaque.code_6f1c2d9b`,
        "amble://account/callback",
        STATE,
      ),
    ).toEqual({ kind: "code", code: "opaque.code_6f1c2d9b" });
  });
  it("accepts the amble:// scheme the app registers alongside amble://", () => {
    expect(
      readNativeCallback(
        `amble://account/callback?state=${STATE}&code=opaque.code_6f1c2d9b`,
        "amble://account/callback",
        STATE,
      ),
    ).toEqual({ kind: "code", code: "opaque.code_6f1c2d9b" });
  });
  it("still accepts the amble-foundation:// scheme earlier builds registered", () => {
    expect(
      readNativeCallback(
        `amble-foundation://account/callback?state=${STATE}&code=opaque.code_6f1c2d9b`,
        "amble://account/callback",
        STATE,
      ),
    ).toEqual({ kind: "code", code: "opaque.code_6f1c2d9b" });
  });
  it("treats access_denied as a deliberate cancellation", () => {
    expect(
      readNativeCallback(
        `amble://account/callback?error=access_denied&state=${STATE}`,
        "amble://account/callback",
        STATE,
      ),
    ).toEqual({ kind: "denied" });
  });
  it("keeps an opaque code with a literal percent or colon", () => {
    for (const code of ["ab%ZZcd12", "v1:opaque:code"]) {
      expect(
        readNativeCallback(
          `amble://account/callback?state=${STATE}&code=${encodeURIComponent(code)}`,
          "amble://account/callback",
          STATE,
        ),
      ).toEqual({ kind: "code", code });
    }
  });
  it("accepts a provider redirect with an empty trailing fragment", () => {
    const uuid = "22222222-2222-4222-8222-222222222222";
    expect(
      readNativeCallback(
        `amble://account/callback?state=${STATE}&code=${uuid}#`,
        "amble://account/callback",
        STATE,
      ),
    ).toEqual({ kind: "code", code: uuid });
  });
  it("rejects a fragment that carries values", () => {
    expect(() =>
      readNativeCallback(
        `amble://account/callback?state=${STATE}&code=22222222-2222-4222-8222-222222222222#access_token=x`,
        "amble://account/callback",
        STATE,
      ),
    ).toThrow("ACCOUNT_RESPONSE_INVALID");
  });
  it("rejects a foreign state", () => {
    expect(() =>
      readNativeCallback(
        "amble://account/callback?state=someone-else&code=opaque.code",
        "amble://account/callback",
        STATE,
      ),
    ).toThrow("ACCOUNT_RESPONSE_INVALID");
  });
});

describe("state-bound refusals", () => {
  it("ignores an error callback that carries no state", () => {
    for (const url of [
      "amble://account/callback?error=access_denied",
      "amble://account/callback?error=server_error",
    ]) {
      expect(() => readNativeCallback(url, "amble://account/callback", STATE)).toThrow(
        "ACCOUNT_RESPONSE_INVALID",
      );
    }
  });
  it("tolerates empty pairs and valueless keys", () => {
    for (const query of [
      `state=${STATE}&code=opaque.code_6f1c2d9b&`,
      `flag&&state=${STATE}&code=opaque.code_6f1c2d9b`,
    ]) {
      expect(
        readNativeCallback(`amble://account/callback?${query}`, "amble://account/callback", STATE),
      ).toEqual({ kind: "code", code: "opaque.code_6f1c2d9b" });
    }
  });
  it("lets the route settle a refusal only with the matching state", () => {
    const events: string[] = [];
    const attempt = () =>
      setPendingOAuthAttempt({
        expectedState: STATE,
        generation: 1,
        resolve: () => events.push("resolve"),
        reject: () => events.push("reject"),
        cancel: () => events.push("cancel"),
        fail: (code) => events.push(`fail:${code}`),
      });
    attempt();
    submitOAuthCallback({ error: "access_denied" });
    submitOAuthCallback({ state: "wrong-state-wrong-state", error: "access_denied" });
    expect(events).toEqual([]);
    submitOAuthCallback({ state: STATE, error: "access_denied" });
    expect(events).toEqual(["cancel"]);
    attempt();
    submitOAuthCallback({ state: STATE, error: "server_error" });
    expect(events).toEqual(["cancel", "fail:ACCOUNT_OAUTH_PROVIDER_FAILED"]);
    setPendingOAuthAttempt(null);
  });
});

describe("callback diagnostics", () => {
  it("reports structure without values", () => {
    const shape = describeNativeCallback(
      "amble://account/callback?state=secret-state-value&code=secret-code-value#access_token=leak",
      "different-state",
    );
    expect(shape).toContain("scheme=amble");
    expect(shape).toContain("path=account/callback");
    expect(shape).toContain("query=[code,state]");
    expect(shape).toContain("fragment=[access_token]");
    expect(shape).toContain("state=mismatch");
    expect(shape).toContain("code=64");
    expect(shape).not.toContain("secret");
  });
  it("describes a non-string without throwing", () => {
    expect(describeNativeCallback(null, STATE)).toBe("non-string");
  });
});
