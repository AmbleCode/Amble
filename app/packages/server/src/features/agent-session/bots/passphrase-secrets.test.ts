import { describe, expect, test } from "vitest";
import { redactBotsSecrets } from "../../../integrations/song-mcp/validation.js";
import { mcpConfigSecrets } from "../../safety/mcp-network-admission/index.js";
import { offerCheckIn } from "./agent-tools/check-in-offer.js";
import {
  classifyBotsActionKind,
  classifyBotsComputerAction,
} from "./approval-order/action-kind.js";
import { redactReviewText } from "./auto-review/request.js";
import { applyTrackerOperations } from "./coordinator/tracker.js";
import { trackingUrl } from "./page-tracking/service.js";
import { redactAuditText } from "./run-audit/redact.js";
import { collectorSource } from "./teach-recorder/collector.js";
import { isSensitiveField, looksCredential } from "./teach-recorder/redaction.js";

/** Passphrases are treated as passwords are. Fixtures only; none of these is a real secret. */
const SECRET = "hunter2-fixture";
const COMMANDS = [
  `BORG_PASSPHRASE=${SECRET} borg create repo::a .`,
  `gpg --passphrase ${SECRET} -c notes.txt`,
  `ssh-keygen -N ${SECRET} -f ./key`,
];

describe("Bot passphrases", () => {
  test.each(COMMANDS)("stay out of the activity log: %s", (command) => {
    expect(redactAuditText(command)).not.toContain(SECRET);
  });

  test.each(COMMANDS)("never reach the approval reviewer: %s", (command) => {
    expect(redactReviewText(command)).not.toContain(SECRET);
  });

  test("stay out of connection results", () => {
    const config = { type: "http" as const, url: "https://mcp.example.test/mcp" };
    expect(redactBotsSecrets(`gpg --passphrase ${SECRET}`, config)).not.toContain(SECRET);
  });

  test("in a configured header are masked as known values", () => {
    expect(mcpConfigSecrets({ headers: { "X-Passphrase": SECRET } })).toContain(SECRET);
  });

  test("typed into a field is a credential change, which always asks", () => {
    for (const elementName of ["Passphrase", "Key pass phrase", "Backup passphrases"])
      expect(
        classifyBotsComputerAction({ action: "type", elementRole: "textbox", elementName }),
      ).toBe("credential_change");
    expect(
      classifyBotsComputerAction({
        action: "type",
        elementRole: "textbox",
        elementName: "Boarding pass number",
      }),
    ).toBe("other");
  });

  test("named by a tool is a credential change, as a password is", () => {
    expect(classifyBotsActionKind("update_password")).toBe("credential_change");
    expect(classifyBotsActionKind("update_passphrase")).toBe("credential_change");
  });

  test("fields are never recorded while teaching", () => {
    expect(isSensitiveField({ label: "Passphrase" })).toBe(true);
    expect(isSensitiveField({ fieldName: "key_pass_phrase" })).toBe(true);
    expect(isSensitiveField({ label: "Boarding pass number" })).toBe(false);
    expect(looksCredential(`BORG_PASSPHRASE=${SECRET}`)).toBe(true);
    expect(looksCredential(`gpg --passphrase ${SECRET}`)).toBe(true);
  });

  test("fields are withheld by the page collector too", () => {
    const source = collectorSource("passphraseFixture", "poll");
    const rule = /const SENS = \/(.*)\/i;/.exec(source);
    expect(rule).not.toBeNull();
    const sensitive = new RegExp(rule![1]!, "i");
    expect(sensitive.test("Passphrase")).toBe(true);
    expect(sensitive.test("key_pass_phrase")).toBe(true);
    expect(sensitive.test("Boarding pass number")).toBe(false);
  });

  test.each(COMMANDS)("are refused in a check-in offer: %s", (command) => {
    expect(() => offerCheckIn({ subject: "Backups", focus: command })).toThrow(
      "SONG_CHECK_IN_OFFER_INVALID",
    );
  });

  test.each(COMMANDS)("are refused in the project tracker: %s", (command) => {
    expect(() =>
      applyTrackerOperations([], [{ op: "upsert", title: "Backups", note: command }], {
        now: () => "2026-11-29T00:00:00.000Z",
        newId: () => "piece-1",
        member: () => null,
        botOfAgent: () => null,
        agentOfBot: () => null,
      }),
    ).toThrow("CHORDS_TRACKER_INVALID");
  });

  test("in an address are refused for page tracking", () => {
    expect(() => trackingUrl("https://example.com/page?passphrase=abc")).toThrow(
      "SONG_TRACKING_INVALID",
    );
  });
});
