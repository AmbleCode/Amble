import type { ChildProcess } from "node:child_process";
import { stripVTControlCharacters } from "node:util";

export interface DeviceChallenge {
  verificationUrl: string;
  userCode: string;
}

const verificationUrls = {
  codex: "https://auth.openai.com/codex/device",
  copilot: "https://github.com/login/device",
} as const;

/** Extract only the provider's fixed URL and user-facing code. Never return raw output. */
export function parseDeviceChallenge(
  provider: keyof typeof verificationUrls,
  output: string,
): DeviceChallenge | undefined {
  const plain = stripVTControlCharacters(output);
  const verificationUrl = verificationUrls[provider];
  const code =
    provider === "codex"
      ? /one-time code[^\r\n]*\r?\n\s*([A-Z0-9]{4}-[A-Z0-9]{4,5})(?=[\s.,])/i.exec(plain)?.[1]
      : /\benter code\s+([A-Z0-9]{4}-[A-Z0-9]{4})(?=[\s.,])/i.exec(plain)?.[1];
  if (!code || !plain.split(/\s+/).includes(verificationUrl)) return undefined;
  return { verificationUrl, userCode: code.toUpperCase() };
}

export function observeDeviceChallenge(
  child: ChildProcess,
  provider: keyof typeof verificationUrls,
  onChallenge: (challenge: DeviceChallenge) => void,
): void {
  observeOutput(child, (plain) => parseDeviceChallenge(provider, plain), onChallenge);
}

function observeOutput<T>(
  child: ChildProcess,
  parse: (plain: string) => T | undefined,
  receive: (value: T) => void,
): void {
  for (const stream of [child.stdout, child.stderr]) {
    let output = "";
    let finished = false;
    stream?.on("data", (chunk: Buffer) => {
      if (finished) return;
      output = (output + chunk.toString("utf8")).slice(-8192);
      const challenge = parse(output);
      if (!challenge) return;
      finished = true;
      output = "";
      receive(challenge);
    });
    stream?.once("close", () => {
      finished = true;
      output = "";
    });
  }
}

/** The CLI prints its authorization URL and a separate stdin paste prompt. */
export function observeClaudeAuthorization(
  child: ChildProcess,
  onUrl: (url: string) => void,
): void {
  observeOutput(
    child,
    (plain) => {
      if (!plain.includes("Paste code here")) return undefined;
      const candidate = /https:\/\/claude\.ai\/oauth\/authorize\?[^\s]+/.exec(plain)?.[0];
      if (!candidate || candidate.length > 2048) return undefined;
      return candidate;
    },
    onUrl,
  );
}
