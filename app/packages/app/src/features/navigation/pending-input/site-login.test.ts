import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { buildSiteLoginSubmit, parseSiteLoginCredentialsPrompt } from "./site-login";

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
});
