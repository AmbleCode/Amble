export type ProjectScriptEntries = Record<
  string,
  { command: string; type?: "service"; port?: number }
>;
export type PackageRunner = "npm" | "pnpm" | "yarn" | "bun";
export type ScriptCollector = (source: string, name: string, command: string) => void;

export const validScriptName = (name: string): boolean =>
  name.length <= 160 && /^[a-zA-Z0-9_][a-zA-Z0-9_.:/-]*$/.test(name);
export const commandText = (value: unknown): value is string => {
  if (typeof value !== "string" || !value.trim()) return false;
  return ![...value].some((char) => {
    const code = char.charCodeAt(0);
    return code === 127 || (code < 32 && code !== 9 && code !== 10);
  });
};
