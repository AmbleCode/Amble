import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Named, so that their trace lines can be told apart from jobs Node queued while starting.
const HOT_LOOP = `
const fns = [];
for (let i = 0; i < 100; i++) fns.push(new Function("return function cliHot" + i + "(a){let t=0;for(let j=0;j<60;j++){t+=a+j}return t}")());
for (let r = 0; r < 600; r++) for (const f of fns) f(r);
`;

const OPTIMIZING = /for (concurrent )?(TURBOFAN|MAGLEV)|Concurrent Sparkplug Off Thread/;

// The trace lines that show an optimizing or background compile of a hot function.
function traceHotLoop(imports: string[]): string {
  const source = `${imports.map((url) => `(await import(${JSON.stringify(url)})).disableBackgroundCompiles();`).join("")}${HOT_LOOP}`;
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "--trace-opt", "--trace-baseline", "--input-type=module", "-e", source],
    { cwd: new URL("..", import.meta.url), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return output
    .split("\n")
    .filter((line) => line.includes("cliHot") && OPTIMIZING.test(line))
    .slice(0, 5)
    .join("\n");
}

describe("CLI background compiles", { timeout: 30_000 }, () => {
  it("are started by hot code in a plain Node process", () => {
    expect(traceHotLoop([])).not.toBe("");
  });

  it("are not started once the CLI entry's setting is loaded", () => {
    const setting = new URL("./no-background-compile.ts", import.meta.url).href;
    expect(traceHotLoop([setting])).toBe("");
  });
});
