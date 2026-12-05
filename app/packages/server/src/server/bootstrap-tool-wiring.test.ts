import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

/**
 * Source-level guard. `createAgentToolHostDependencies` is a closure inside the daemon bootstrap, so it cannot be
 * called from a test. The catalog tests inject a fake `computerUse` straight into the tool options, which let the
 * host forget to pass the real one (the desktop_* tools never registered in the running daemon). This checks the
 * host's own dependency builder passes each service that gates an agent tool family.
 */
function dependencyBuilderSource(): string {
  const source = readFileSync(new URL("./bootstrap.ts", import.meta.url), "utf8").replace(
    /\r\n/g,
    "\n",
  );
  const start = source.indexOf("const createAgentToolHostDependencies = (");
  expect(start, "createAgentToolHostDependencies not found").toBeGreaterThan(-1);
  const end = source.indexOf("\n  });\n", start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("the host passes Computer use to the agent tool catalog so desktop_* tools can register", () => {
  expect(dependencyBuilderSource()).toMatch(/^ {4}computerUse,$/m);
});

test("the host passes the agent viewing service and its caller resolver (ADR-0158)", () => {
  const block = dependencyBuilderSource();
  expect(block).toMatch(/agentRemoteDesktop:/);
  expect(block).toMatch(/resolveCaller: createAgentCallerResolver\(/);
});
