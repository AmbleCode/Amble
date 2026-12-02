// Shared assertions for the reviewed GHSA-vfj7-8cjw-p6xm backport.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Script } from "node:vm";

export function bracesContext(directory, micromatch) {
  const require = createRequire(path.join(directory, "package.json"));
  const metadata = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
  assert.equal(metadata.name, "braces");
  assert.equal(metadata.version, "3.0.3");
  const braces = require(directory);
  const direct = Object.fromEntries(
    ["compile", "expand", "stringify"].map((name) => [name, require(`./lib/${name}.js`)]),
  );
  const run = (source) =>
    new Script(source).runInNewContext({ braces, micromatch, direct }, { timeout: 1000 });
  const denied = (source, name) =>
    assert.throws(() => run(source), { code: "BRACES_MAX_DEPTH", name });
  return { braces, micromatch, run, denied };
}

export const bracesCases = {
  "ordinary consumer outputs"({ braces, micromatch, run }) {
    const expand = micromatch ? micromatch.braceExpand : braces.expand;
    assert.deepEqual(expand("src/{app,server}/*.{js,ts}"), [
      "src/app/*.js",
      "src/app/*.ts",
      "src/server/*.js",
      "src/server/*.ts",
    ]);
    assert.deepEqual(braces.expand("{01..03}"), ["01", "02", "03"]);
    if (micromatch)
      assert.deepEqual(micromatch(["a.ts", "b.tsx", "c.js"], "*.{ts,tsx}"), ["a.ts", "b.tsx"]);
    assert.equal(typeof run("braces.compile('('.repeat(100)+'x'+')'.repeat(100))"), "string");
  },
  "recognized nesting denies without changing escaped delimiters"({ braces, micromatch, denied }) {
    for (const api of ["parse", "compile", "expand", "stringify", "create"])
      for (const depth of [101, 1000])
        denied(`braces.${api}('{'.repeat(${depth})+'a,b'+'}'.repeat(${depth}))`, "SyntaxError");
    if (micromatch)
      denied("micromatch.braceExpand('{'.repeat(101)+'a,b'+'}'.repeat(101))", "SyntaxError");
    assert.doesNotThrow(() => braces.compile("\\{".repeat(200) + "x" + "\\}".repeat(200)));
    for (const maximum of ["100000", "Infinity", "NaN", "-1", "false", "'5000'"])
      denied(
        `braces.compile('{'.repeat(101)+'a,b'+'}'.repeat(101),{maxDepth:${maximum}})`,
        "SyntaxError",
      );
  },
  "direct AST walkers and cyclic parent chains deny explicitly"({ denied }) {
    for (const api of ["compile", "expand", "stringify"]) {
      denied(
        `let ast={type:'text',value:'x'};
        for(let i=0;i<101;i++) ast={type:'paren',nodes:[ast]};
        direct.${api}({type:'root',nodes:[ast]});`,
        "RangeError",
      );
      denied(
        `const ast={type:'root',nodes:[]}; ast.nodes.push(ast); direct.${api}(ast);`,
        "RangeError",
      );
    }
    denied(
      "const ast={type:'paren',nodes:[{type:'text',value:'x'}]}; ast.parent=ast; direct.expand(ast);",
      "RangeError",
    );
  },
  "lower caps and original type/length validation order remain"({ braces, denied }) {
    denied("braces.parse('{a,b}',{maxDepth:0})", "SyntaxError");
    denied("braces.parse('{{a,b},c}',{maxDepth:1})", "SyntaxError");
    assert.deepEqual(braces.expand("{{a,b},c}", { maxDepth: 2 }), ["a", "b", "c"]);
    const options = {
      get maxDepth() {
        throw new Error("Depth option read before original validation");
      },
    };
    assert.throws(() => braces.parse(42, options), {
      name: "TypeError",
      message: "Expected a string",
    });
    assert.throws(() => braces.parse("a".repeat(10001), options), /exceeds max characters/u);
  },
};

export function probeBraces(directory) {
  const context = bracesContext(directory);
  for (const check of Object.values(bracesCases)) check(context);
}
