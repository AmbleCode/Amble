export interface DeclaredTestCommand {
  /** The package.json script that runs. */
  script: "test";
  /** The package manager executable that resolves the script. */
  command: "npm";
  /** Arguments passed to the executable. */
  args: ["test"];
}

/** `npm init` leaves this placeholder; it is not a real test script. */
const PLACEHOLDER = /^echo\s+"?Error: no test specified/i;

/**
 * Read the project's declared `test` script from its package.json bytes. The
 * command stays `npm test`: npm ships with the host's Node and runs the declared
 * script regardless of which package manager authored it. A missing, empty,
 * placeholder or malformed script returns null so the caller can keep the action
 * hidden instead of opening a terminal that exits immediately.
 */
export function detectTestCommand(packageJson: Uint8Array | string): DeclaredTestCommand | null {
  const text = typeof packageJson === "string" ? packageJson : decodeUtf8(packageJson);
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof manifest !== "object" || manifest === null) return null;
  const scripts = (manifest as { scripts?: unknown }).scripts;
  if (typeof scripts !== "object" || scripts === null) return null;
  const test = (scripts as Record<string, unknown>).test;
  if (typeof test !== "string") return null;
  const trimmed = test.trim();
  if (!trimmed || PLACEHOLDER.test(trimmed)) return null;
  return { script: "test", command: "npm", args: ["test"] };
}

/** Hermes has no TextDecoder; the ASCII fallback keeps package.json parsing exact. */
function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder === "function") return new TextDecoder().decode(bytes);
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}
