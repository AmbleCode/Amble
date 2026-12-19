import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import {
  buildSiteLoginRemember,
  buildSiteLoginSubmit,
  parseSiteLoginCredentialsPrompt,
  parseSiteLoginRememberPrompt,
} from "./site-login";

function request(step: string, actions = true): AgentPermissionRequest {
  return {
    id: "r1",
    provider: "claude" as AgentPermissionRequest["provider"],
    name: "site_login",
    kind: "other",
    metadata: {
      ambleSiteLogin: { step, host: "crm.acme.com", notice: "Only crm.acme.com gets this." },
    },
    actions: actions
      ? [
          { id: "submit", label: "Continue", behavior: "allow" },
          { id: "page", label: "Sign in on the page", behavior: "allow" },
          { id: "dismiss", label: "Dismiss", behavior: "deny" },
        ]
      : [],
  };
}

describe("site login prompt", () => {
  it("recognises only the credentials step with a submit action", () => {
    expect(parseSiteLoginCredentialsPrompt(request("credentials"))).toMatchObject({
      host: "crm.acme.com",
      page: { id: "page" },
      dismiss: { id: "dismiss" },
    });
    expect(parseSiteLoginCredentialsPrompt(request("remember"))).toBeNull();
    expect(parseSiteLoginRememberPrompt(request("remember"))).toBeNull();
    expect(parseSiteLoginRememberPrompt(request("credentials"))).toBeNull();
    expect(parseSiteLoginCredentialsPrompt(request("credentials", false))).toBeNull();
    expect(
      parseSiteLoginCredentialsPrompt({ ...request("credentials"), metadata: undefined }),
    ).toBeNull();
  });

  it("builds a submit only when both fields are filled", () => {
    expect(buildSiteLoginSubmit({ username: " ", password: "x" })).toBeNull();
    expect(buildSiteLoginSubmit({ username: "a@b.co", password: "" })).toBeNull();
    expect(buildSiteLoginSubmit({ username: " a@b.co ", password: " pw " })).toEqual({
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { username: "a@b.co", password: " pw " },
    });
  });

  it("recognises the remember step and carries an optional authenticator setup key", () => {
    const remember = {
      ...request("remember"),
      actions: [
        { id: "remember", label: "Remember", behavior: "allow" as const },
        { id: "not_now", label: "Not now", behavior: "deny" as const },
      ],
    };
    expect(parseSiteLoginRememberPrompt(remember)).toMatchObject({
      host: "crm.acme.com",
      remember: { id: "remember" },
      notNow: { id: "not_now" },
    });
    expect(parseSiteLoginRememberPrompt({ ...remember, actions: [] })).toBeNull();
    expect(buildSiteLoginRemember({})).toEqual({ behavior: "allow", selectedActionId: "remember" });
    expect(buildSiteLoginRemember({ totpSecret: "  GEZDGNBVGY3TQOJQ  " })).toEqual({
      behavior: "allow",
      selectedActionId: "remember",
      updatedInput: { totpSecret: "GEZDGNBVGY3TQOJQ" },
    });
  });
});
