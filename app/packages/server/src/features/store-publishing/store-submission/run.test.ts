import { expect, test } from "vitest";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import { planStoreSubmission } from "./plan.js";
import { runStoreSubmission, type StoreSubmissionRunner } from "./run.js";
import type { StoreSubmissionFacts } from "./types.js";

const ready: StoreSubmissionFacts = {
  platform: "android",
  appIdentifier: "net.example.app",
  artifactPath: "/builds/app.aab",
  artifactExists: true,
  fastlaneInstalled: true,
  credentialsPath: "/secrets/play.json",
  hostPlatform: "linux",
};

test("runs the planned command with the credential environment", async () => {
  const calls: { command: string; args: string[]; env: Record<string, string> }[] = [];
  const runner: StoreSubmissionRunner = async (command, args, options) => {
    calls.push({ command, args, env: options.env });
    return { stdout: "uploaded", stderr: "" };
  };
  const result = await runStoreSubmission({ plan: planStoreSubmission(ready), runner });
  expect(result.stdout).toBe("uploaded");
  expect(calls).toHaveLength(1);
  expect(calls[0]?.env).toEqual({ SUPPLY_JSON_KEY: "/secrets/play.json" });
});

test("refuses to run a plan that is not ready", async () => {
  const runner: StoreSubmissionRunner = async () => ({ stdout: "", stderr: "" });
  await expect(
    runStoreSubmission({
      plan: planStoreSubmission({ ...ready, credentialsPath: null }),
      runner,
    }),
  ).rejects.toMatchObject({ code: STORE_SUBMISSION_CODES.notReady });
});

test("wraps a tool failure as a store-specific error", async () => {
  const runner: StoreSubmissionRunner = async () => {
    throw new Error("exit status 1");
  };
  const error = await runStoreSubmission({ plan: planStoreSubmission(ready), runner }).catch(
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(StoreSubmissionError);
  expect(error).toMatchObject({
    code: STORE_SUBMISSION_CODES.fastlaneFailed,
    message: expect.stringContaining("Google Play"),
    hint: expect.stringContaining("signed"),
  });
});
