/// <reference types="vite/client" />
// The desktop app's renderer content policy, for browser tests that must behave as the packaged app
// does. The policy builder runs in Electron's main process (it imports node:crypto), so its
// directives are read from its source text, exactly as written there.
// oxlint-disable-next-line import/default -- Vite's ?raw suffix supplies the default export.
import policySource from "../../../desktop/src/features/safety/renderer-security/index.ts?raw";

/** One directive exactly as the desktop app serves it, such as "connect-src ...". */
export function packagedDirective(name: string): string {
  const match = new RegExp(`"(${name} [^"]*)"`).exec(policySource);
  if (!match) throw new Error(`The packaged renderer policy has no ${name} directive`);
  return match[1]!;
}

/**
 * The packaged script-src without its per-page nonce and inline-script hashes, which admit only
 * the app's own boot scripts. What is left is what any other code must satisfy.
 */
export function packagedScriptSource(): string {
  const match = /`(script-src [^`$]*)/.exec(policySource);
  if (!match) throw new Error("The packaged renderer policy has no script-src directive");
  return match[1]!.trim();
}

/**
 * Applies the named directives to this document. A policy cannot be lifted once a document has
 * it, so a test file that calls this keeps it for all its tests. `extra` adds whole directives,
 * such as packagedScriptSource(), for tests that load nothing else afterwards.
 */
export function applyPackagedRendererPolicy(
  names: readonly string[],
  extra: readonly string[] = [],
): void {
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = [...names.map(packagedDirective), ...extra].join("; ");
  document.head.append(policy);
}
