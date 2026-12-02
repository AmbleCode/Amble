// Public command names only. This deliberately does not attempt general secret
// sanitization or claim which executable the operating system resolved.
const names = new Set([
  "node",
  "npm",
  "npx",
  "pnpm",
  "yarn",
  "bun",
  "deno",
  "python",
  "python3",
  "bash",
  "sh",
  "pwsh",
  "powershell",
  "git",
  "cargo",
  "go",
  "dotnet",
  "ruby",
  "java",
  "make",
]);
export function knownCommandName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  const match = /^\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s;&|<>`$]+))/.exec(value);
  const token = match?.[1] ?? match?.[2] ?? match?.[3];
  if (!token) return null;
  const name = token
    .split(/[\\/]/)
    .at(-1)
    ?.replace(/\.(?:exe|cmd|bat)$/i, "")
    .toLowerCase();
  return name && names.has(name) ? name : null;
}
export function backgroundDisplayLabel(value: string, id: string): string {
  return `${names.has(value) ? value : "Shell command"} · ${id.slice(0, 8)}`;
}
