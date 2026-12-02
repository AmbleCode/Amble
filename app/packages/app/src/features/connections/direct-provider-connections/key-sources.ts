import {
  DIRECT_KEY_SOURCES,
  directKeySource,
  type DirectKeySource,
} from "@getpaseo/protocol/direct-key-sources";

export type KeySetupAgent = DirectKeySource["agent"];

/** Restrict row actions and the picker to sources advertised by this host. */
export function keySourcesForAgent(agent: string, supported: readonly string[]) {
  return DIRECT_KEY_SOURCES.filter(
    (source) => source.agent === agent && supported.includes(source.id),
  );
}

export function keySourceAgent(source: string): KeySetupAgent | undefined {
  return directKeySource(source)?.agent;
}

/** Keep labels aligned with the host's explicit credential-only probe allowlist. */
export function checksKeyCredentials(source: string): boolean {
  return (
    source === "claude" ||
    source === "codex" ||
    ["openrouter", "huggingface", "deepseek"].includes(directKeySource(source)?.modelProvider ?? "")
  );
}

export type KeySetupOutcome = void | "unverified";
