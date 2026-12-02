import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { redactSessionPayload } from "@/features/conversations/session-bundles/format";
import { inspectPendingRequests } from "@/features/cross-host/cross-host-orchestration/agent-pending-requests";
import { looksLikeSecret, maskForDisplay } from "./model";

/** Fixtures only; none of these is a real secret. */
const SECRET = "hunter2-fixture";
const COMMANDS = [
  `BORG_PASSPHRASE=${SECRET} borg create repo::a .`,
  `gpg --passphrase ${SECRET} -c notes.txt`,
  `openssl rsa -passin pass:${SECRET} -in k.pem`,
  `ssh-keygen -N ${SECRET} -f ./key`,
];

describe("passphrases in the app", () => {
  it.each(COMMANDS)("are refused and masked in a check-in: %s", (command) => {
    expect(looksLikeSecret(command)).toBe(true);
    expect(maskForDisplay(command)).not.toContain(SECRET);
  });

  it.each(COMMANDS)("stay out of an exported conversation: %s", (command) => {
    const { value } = redactSessionPayload({ output: command });
    expect(JSON.stringify(value)).not.toContain(SECRET);
  });

  it.each([
    "gpg --passphrase-fd=0 -c notes.txt",
    "gpg --passphrase-file=/run/gpg-key -c notes.txt",
  ])("does not treat a passphrase source as a secret: %s", (command) => {
    expect(looksLikeSecret(command)).toBe(false);
    expect(maskForDisplay(command)).toBe(command);
  });

  it.each([
    `gpg --passphrase "correct ${SECRET} staple" -c notes.txt`,
    `ssh-keygen -N "${SECRET}" -f ./key`,
    `openssl rsa -passin pass:"two ${SECRET} words" -in k.pem`,
    `openssl rsa -passout "pass:two ${SECRET} words" -in k.pem`,
  ])("masks a quoted secret inside JSON text: %s", (command) => {
    expect(maskForDisplay(JSON.stringify({ command }))).not.toContain(SECRET);
  });

  it("stays out of an exported tool argument named for one", () => {
    const { value } = redactSessionPayload({ input: JSON.stringify({ passphrase: SECRET }) });
    expect(JSON.stringify(value)).not.toContain(SECRET);
  });

  it("stays out of a pending request from another computer", () => {
    const request = {
      id: "request-1",
      provider: "claude",
      name: "Bash",
      kind: "tool",
      input: { passphrase: SECRET, command: COMMANDS[1] },
    } as unknown as AgentPermissionRequest;
    expect(JSON.stringify(inspectPendingRequests([request]))).not.toContain(SECRET);
  });
});
