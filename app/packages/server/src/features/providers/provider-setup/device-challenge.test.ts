import type { ChildProcess } from "node:child_process";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import {
  observeClaudeAuthorization,
  observeDeviceChallenge,
  parseDeviceChallenge,
} from "./device-challenge.js";

test("extracts a split Codex challenge without retaining surrounding process output", () => {
  const stdout = new PassThrough();
  const child = { stdout } as ChildProcess;
  const receive = vi.fn();
  observeDeviceChallenge(child, "codex", receive);
  stdout.write("https://auth.openai.com/codex/device\nEnter this one-time co");
  expect(receive).not.toHaveBeenCalled();
  stdout.write("de (expires in 15 minutes)\n\n\u001b[1mTEST-12345\u001b[0m\nfixture-secret");
  expect(receive.mock.calls).toEqual([
    [{ verificationUrl: "https://auth.openai.com/codex/device", userCode: "TEST-12345" }],
  ]);
  stdout.destroy();
});

test("requires the fixed verification URL and user-code format", () => {
  expect(
    parseDeviceChallenge(
      "copilot",
      "To authenticate, visit https://github.com/login/device and enter code TEST-1234\n",
    ),
  ).toEqual({ verificationUrl: "https://github.com/login/device", userCode: "TEST-1234" });
  expect(
    parseDeviceChallenge(
      "copilot",
      "https://github.com/login/device?token=fixture-secret and enter code TEST-1234",
    ),
  ).toBeUndefined();
  expect(
    parseDeviceChallenge(
      "codex",
      "https://auth.openai.com/codex/device\nEnter this one-time code\nfixture-secret",
    ),
  ).toBeUndefined();
});

test("Claude publishes only its authorization URL once a paste prompt is ready", () => {
  const stdout = new PassThrough();
  const receive = vi.fn();
  observeClaudeAuthorization({ stdout } as ChildProcess, receive);
  stdout.write("https://other.invalid/oauth/authorize?fixture\n");
  stdout.write("If the browser didn't open, visit:\nhttps://claude.ai/oauth/authorize?fixture\n");
  expect(receive).not.toHaveBeenCalled();
  stdout.write("Paste code here if prompted > ");
  stdout.write("fixture-secret");
  expect(receive.mock.calls).toEqual([["https://claude.ai/oauth/authorize?fixture"]]);
  stdout.destroy();
});
