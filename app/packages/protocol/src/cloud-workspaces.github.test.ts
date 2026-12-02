import { describe, expect, it } from "vitest";
import {
  CloudGithubInstallIntentSchema,
  CloudGithubInstallationListSchema,
  CloudGithubRemoveSchema,
  CloudWorkspaceBridgeRequestSchema,
  cloudWorkspaceRequestRoute,
  cloudWorkspaceResponseSchema,
} from "./cloud-workspaces.js";

const expiresAt = "2026-11-16T05:10:00Z";

describe("GitHub install intent", () => {
  it("accepts only a GitHub App install page", () => {
    const ok = "https://github.com/apps/amble-cloud/installations/new?state=gh1.abc.def";
    expect(CloudGithubInstallIntentSchema.parse({ url: ok, expiresAt }).url).toBe(ok);
    for (const url of [
      "http://github.com/apps/amble-cloud/installations/new",
      "https://evil.example/apps/amble-cloud/installations/new",
      "https://github.com.evil.example/apps/amble-cloud/installations/new",
      "https://user:pass@github.com/apps/amble-cloud/installations/new",
      "https://github.com/login/oauth/authorize?client_id=x",
      "https://github.com/apps/amble-cloud",
      "https://github.com/apps/a/b/installations/new",
      "https://github.com/apps/amble-cloud/installations/new/extra",
      "javascript:alert(1)",
      "https://github.com@evil.example/apps/amble-cloud/installations/new",
    ])
      expect(() => CloudGithubInstallIntentSchema.parse({ url, expiresAt }), url).toThrow();
  });

  it("rejects extra fields", () => {
    expect(() =>
      CloudGithubInstallIntentSchema.parse({
        url: "https://github.com/apps/amble-cloud/installations/new",
        expiresAt,
        token: "x",
      }),
    ).toThrow();
  });
});

describe("GitHub bridge actions", () => {
  it("maps to the control routes and validates their replies", () => {
    expect(cloudWorkspaceRequestRoute({ action: "github" })).toEqual({
      method: "GET",
      path: "/v1/cloud-workspaces/github",
    });
    expect(cloudWorkspaceRequestRoute({ action: "github-install", requestId: "r1" })).toMatchObject(
      {
        method: "POST",
        path: "/v1/cloud-workspaces/github/install-intent",
        requestId: "r1",
      },
    );
    expect(
      cloudWorkspaceRequestRoute({
        action: "github-remove",
        requestId: "r2",
        input: { installationId: 42 },
      }),
    ).toMatchObject({
      method: "POST",
      path: "/v1/cloud-workspaces/github/remove",
      body: { installationId: 42 },
    });
    expect(
      cloudWorkspaceResponseSchema({ action: "github" }).safeParse({
        installations: [{ installationId: 42, login: "acme", connectedAt: expiresAt }],
      }).success,
    ).toBe(true);
    expect(
      cloudWorkspaceResponseSchema({
        action: "github-remove",
        requestId: "r",
        input: { installationId: 1 },
      }).safeParse({ removed: false }).success,
    ).toBe(false);
  });

  it("accepts the three requests and refuses malformed ones", () => {
    for (const request of [
      { action: "github" },
      { action: "github-install", requestId: "r1" },
      { action: "github-remove", requestId: "r2", input: { installationId: 42 } },
    ])
      expect(CloudWorkspaceBridgeRequestSchema.safeParse(request).success).toBe(true);
    for (const request of [
      { action: "github-remove", requestId: "r2", input: { installationId: -1 } },
      { action: "github-remove", requestId: "r2", input: { installationId: 1, extra: true } },
      { action: "github-remove", input: { installationId: 1 } },
    ])
      expect(CloudWorkspaceBridgeRequestSchema.safeParse(request).success).toBe(false);
    expect(CloudGithubRemoveSchema.safeParse({ installationId: 1.5 }).success).toBe(false);
  });

  it("bounds the installation list", () => {
    const item = { installationId: 1, login: "a", connectedAt: expiresAt };
    expect(
      CloudGithubInstallationListSchema.safeParse({ installations: Array(20).fill(item) }).success,
    ).toBe(true);
    expect(
      CloudGithubInstallationListSchema.safeParse({ installations: Array(21).fill(item) }).success,
    ).toBe(false);
  });
});
