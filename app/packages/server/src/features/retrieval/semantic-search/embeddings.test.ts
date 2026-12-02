import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { embedLocal, chunkSource } from "./embeddings.js";

test("local OpenAI-compatible endpoint performs real bounded request/response and cosine vector normalization", async () => {
  let body = "";
  let authorization: string | undefined;
  const server = createServer(async (request, response) => {
    expect(request.url).toBe("/v1/embeddings");
    authorization = request.headers.authorization;
    for await (const chunk of request) body += chunk;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        data: [
          { index: 1, embedding: [0, 3] },
          { index: 0, embedding: [4, 0] },
        ],
      }),
    );
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/embeddings`;
    expect(
      await embedLocal(
        { endpoint, model: "local-fixture" },
        ["canine", "feline"],
        new AbortController().signal,
      ),
    ).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(JSON.parse(body)).toEqual({
      model: "local-fixture",
      input: ["canine", "feline"],
      encoding_format: "float",
    });
    expect(authorization).toBeUndefined();
  } finally {
    await promisify(server.close.bind(server))();
  }
});
test("redirects never forward source and provider error payloads are not surfaced", async () => {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.writeHead(302, { Location: "/private-target" });
    response.end("source-private-error");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/embeddings`;
    await expect(
      embedLocal({ endpoint, model: "local-fixture" }, ["source"], new AbortController().signal),
    ).rejects.toThrow();
    expect(requests).toBe(1);
  } finally {
    await promisify(server.close.bind(server))();
  }
});
test("chunk citations retain exact complete lines and bound oversized lines", () => {
  const text = "first\n" + "x".repeat(3001) + "\nlast";
  expect(chunkSource(text)).toEqual([
    { line: 1, endLine: 1, text: "first" },
    { line: 3, endLine: 3, text: "last" },
  ]);
  for (const chunk of chunkSource(Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n"))) {
    expect(chunk.endLine - chunk.line).toBeLessThan(40);
    expect(chunk.text).toBe(
      Array.from({ length: 100 }, (_, i) => `line ${i}`)
        .slice(chunk.line - 1, chunk.endLine)
        .join("\n"),
    );
  }
});
