import { describe, expect, test } from "vitest";
import type { BrowserToolsExecuteInput } from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { fillLogin } from "./fill.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const ORIGIN = "https://crm.acme.com";
const SECRET = "hunter2-very-secret";
const FORM = '- textbox "Email or username" [ref=@e1]\n- textbox "Password" [ref=@e2]';

function ok(result: object): BrowserToolsResponsePayload {
  return { requestId: "r", ok: true, result } as BrowserToolsResponsePayload;
}

function run(options: {
  username?: string;
  /** Called for each read-back; returns the JSON the page answers with. */
  readBack?: (n: number) => string;
  /** The URL each successive snapshot reports. */
  urls?: string[];
  verdict?: string;
}) {
  let snapshots = 0;
  let reads = 0;
  const filled: string[] = [];
  const broker = {
    async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
      const c = input.command;
      if (c.command === "snapshot") {
        const urls = options.urls ?? [`${ORIGIN}/login`];
        const url = urls[Math.min(snapshots, urls.length - 1)]!;
        snapshots += 1;
        return ok({ command: "snapshot", browserId: BROWSER_ID, url, snapshot: FORM });
      }
      if (c.command === "evaluate") {
        const source = (c.args as { function: string }).function;
        const ref = (c.args as { ref: string }).ref;
        if (source.includes(".length")) {
          reads += 1;
          return ok({
            command: "evaluate",
            browserId: BROWSER_ID,
            resultJson: (options.readBack ?? (() => "0"))(reads),
            truncated: false,
          });
        }
        return ok({
          command: "evaluate",
          browserId: BROWSER_ID,
          resultJson: options.verdict ?? (ref === "@e2" ? "true" : "false"),
          truncated: false,
        });
      }
      if (c.command === "fill") filled.push(`${c.args.ref}=${c.args.value}`);
      return ok({ command: c.command, browserId: BROWSER_ID });
    },
  };
  const outcome = fillLogin({
    broker,
    context: { agentId: "a", browserId: BROWSER_ID },
    origin: ORIGIN,
    username: options.username ?? "a@b.co",
    password: SECRET,
  });
  return { outcome, filled };
}

describe("fillLogin hardening", () => {
  test("reports the identifier as filled once the read-back is stable and matches", async () => {
    const h = run({ readBack: (n) => (n === 1 ? "3" : "6") });
    await expect(h.outcome).resolves.toEqual({ ok: true, identifierFilled: true });
  });

  test("reports the identifier as not filled when the page keeps changing it", async () => {
    const h = run({ readBack: (n) => String(n) });
    await expect(h.outcome).resolves.toEqual({ ok: true, identifierFilled: false });
    expect(h.filled).toContain(`@e2=${SECRET}`);
  });

  test("a phone number regrouped by a mask still counts by its digits", async () => {
    const h = run({ username: "+48 600 100 200", readBack: () => "11" });
    await expect(h.outcome).resolves.toEqual({ ok: true, identifierFilled: true });
  });

  test("an unreadable read-back is not claimed as filled", async () => {
    const h = run({ readBack: () => '{"then":1}' });
    await expect(h.outcome).resolves.toEqual({ ok: true, identifierFilled: false });
  });

  test("the secret never reaches a tab that moved after the first check", async () => {
    // Snapshots: pass start, before username write, before password write (moved).
    const h = run({
      readBack: () => "6",
      urls: [`${ORIGIN}/login`, `${ORIGIN}/login`, "https://evil.test/"],
    });
    await expect(h.outcome).resolves.toEqual({ ok: false, reason: "origin_mismatch" });
    expect(h.filled.join("\n")).not.toContain(SECRET);
  });

  test("a page-forged verdict object is never a password field", async () => {
    const h = run({ verdict: '{"then":{}}' });
    await expect(h.outcome).resolves.toEqual({ ok: false, reason: "no_login_form" });
    expect(h.filled.join("\n")).not.toContain(SECRET);
  });
});
