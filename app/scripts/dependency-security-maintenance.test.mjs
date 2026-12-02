import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";

const require = createRequire(import.meta.url);
const yaml = createRequire(require.resolve("eas-cli/package.json"))("yaml");
const { copy } = require("fast-copy");
const redirects = require("follow-redirects");

test(
  "redirects strip array-form credentials across origins and retain ordinary headers",
  { timeout: 10_000 },
  async () => {
    let initialHeaders;
    let redirectedHeaders;
    const target = createServer((request, response) => {
      redirectedHeaders = request.headers;
      response.end("done");
    });
    const source = createServer((request, response) => {
      initialHeaders = request.headers;
      response.writeHead(302, { Location: `http://127.0.0.1:${target.address().port}/` });
      response.end();
    });
    target.listen(0, "127.0.0.1");
    source.listen(0, "127.0.0.1");
    await Promise.all([once(target, "listening"), once(source, "listening")]);
    try {
      const body = await new Promise((resolve, reject) => {
        const request = redirects.http.get(
          `http://127.0.0.1:${source.address().port}/`,
          {
            headers: [
              "Authorization",
              "Bearer fixture",
              "Cookie",
              "fixture=1",
              "X-Safe",
              "retained",
            ],
          },
          (response) => {
            let text = "";
            response.setEncoding("utf8");
            response.on("data", (chunk) => {
              text += chunk;
            });
            response.on("end", () => resolve(text));
            response.on("error", reject);
          },
        );
        request.setTimeout(5_000, () => request.destroy(new Error("Redirect probe timed out")));
        request.on("error", reject);
      });
      assert.equal(body, "done");
      assert.equal(initialHeaders.authorization, "Bearer fixture");
      assert.equal(initialHeaders.cookie, "fixture=1");
      assert.equal(redirectedHeaders.authorization, undefined);
      assert.equal(redirectedHeaders.cookie, undefined);
      assert.equal(redirectedHeaders["x-safe"], "retained");
    } finally {
      await Promise.all([
        new Promise((resolve) => source.close(resolve)),
        new Promise((resolve) => target.close(resolve)),
      ]);
    }
  },
);

test("EAS YAML rejects deeply nested input with a YAML error", () => {
  const input = "[".repeat(5000) + "1" + "]".repeat(5000);
  assert.throws(
    () => yaml.parse(input),
    (error) => {
      assert.equal(error.name, "YAMLParseError");
      assert.notEqual(error.name, "RangeError");
      return true;
    },
  );
  assert.deepEqual(yaml.parse("build:\n  profile: production\n"), {
    build: { profile: "production" },
  });
});

test("log metadata copying rejects excessive depth with a bounded diagnostic", () => {
  const input = {};
  let current = input;
  for (let depth = 0; depth < 15000; depth++) {
    current.child = {};
    current = current.child;
  }
  current.value = "retained";
  assert.throws(
    () => copy(input),
    (error) => {
      assert.equal(error.name, "MaxDepthExceededError");
      assert.match(error.message, /Maximum copy depth/);
      return true;
    },
  );
});

test("log metadata copying preserves cycles and ordinary mutable values", () => {
  const input = { nested: { values: [1, 2, 3] }, time: new Date(0) };
  input.self = input;
  const output = copy(input);
  assert.equal(output.self, output);
  assert.notEqual(output.nested.values, input.nested.values);
  assert.deepEqual(output.nested.values, [1, 2, 3]);
  assert.equal(output.time.getTime(), 0);
});
