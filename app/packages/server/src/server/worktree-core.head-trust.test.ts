import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import type { ForgeService } from "../services/forge-service.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";
import { validateBeforeRequest, validateBeforeResult } from "./plugins/lifecycle/index.js";
import { withUntrustedPullRefHead } from "./test-utils/untrusted-pull-ref-forge.js";
import { createWorktreeCore } from "./worktree-core.js";

const cleanupPaths: string[] = [];

afterEach(() => {
  for (const target of cleanupPaths.splice(0)) removeTempDirSync(target);
});

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });
}

/** A clone whose origin serves pull request 123 from its own head. */
function createRepo(): { repoDir: string; paseoHome: string } {
  const tempDir = realpathSync(createTempDirSync("worktree-head-trust-", { cleanup: "manual" }));
  cleanupPaths.push(tempDir);
  const repoDir = path.join(tempDir, "repo");
  const remoteDir = path.join(tempDir, "origin.git");
  mkdirSync(repoDir);
  git(repoDir, "init", "-b", "main");
  git(repoDir, "config", "user.email", "test@test.com");
  git(repoDir, "config", "user.name", "Test");
  writeFileSync(path.join(repoDir, "README.md"), "hello\n");
  git(repoDir, "add", "README.md");
  git(repoDir, "commit", "-m", "initial");
  git(tempDir, "clone", "--bare", repoDir, remoteDir);
  git(remoteDir, "update-ref", "refs/pull/123/head", "refs/heads/main");
  git(repoDir, "remote", "add", "origin", remoteDir);
  git(repoDir, "fetch", "origin");
  return { repoDir, paseoHome: path.join(tempDir, ".paseo") };
}

/** A forge that trusts the pull request's head. */
function createTrustingForge(): ForgeService {
  const forge = withUntrustedPullRefHead({
    getPullRequest: async () => ({
      number: 123,
      title: "PR 123",
      url: "https://github.com/acme/repo/pull/123",
      state: "OPEN",
      body: null,
      baseRefName: "main",
      headRefName: "review",
      labels: [],
    }),
    getPullRequestHeadRef: async () => "review",
    defaultCheckoutRefs: () => [{ remoteName: "origin", remoteRef: "refs/pull/123/head" }],
    supportsCrossRepoCheckoutWithoutRefs: true,
  } as unknown as ForgeService);
  return {
    ...forge,
    getPullRequestCheckoutTarget: async (input) => ({
      ...(await forge.getPullRequestCheckoutTarget(input)),
      headTrust: { trusted: true },
    }),
  };
}

async function checkOut(headRepository?: string) {
  const { repoDir, paseoHome } = createRepo();
  return createWorktreeCore(
    { cwd: repoDir, action: "checkout", githubPrNumber: 123, paseoHome },
    {
      github: createTrustingForge(),
      workspaceGitService: {
        resolveRepoRoot: async (cwd: string) => cwd,
        resolveForge: async () => null,
      },
      lifecycle: {
        before: async (name, request) =>
          validateBeforeResult(name, validateBeforeRequest(name, request), {
            ...request,
            ...(headRepository ? { headRepository } : {}),
          }),
      },
    },
  );
}

test("a trusted change request stays trusted through a before hook", async () => {
  expect((await checkOut()).untrustedSource).toBeUndefined();
});

test("a head repository added by a before hook gates the checkout", async () => {
  expect((await checkOut("fork/repo")).untrustedSource).toEqual({
    kind: "change_request",
    forge: "github",
    number: 123,
    headRepository: "fork/repo",
  });
});
