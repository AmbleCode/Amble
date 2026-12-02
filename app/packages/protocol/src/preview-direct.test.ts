import { expect, test } from "vitest";
import { PreviewDirectFrames } from "./preview-direct.js";
test("fresh connection, direction and exact sequence are authenticated before dispatch", () => {
  const client = new PreviewDirectFrames("ab".repeat(32), "client");
  const server = new PreviewDirectFrames("ab".repeat(32), "server");
  const first = client.encode("request");
  expect(server.decode(first)).toBe("request");
  expect(() => server.decode(first)).toThrow();
  expect(() => new PreviewDirectFrames("cd".repeat(32), "server").decode(first)).toThrow();
  const reply = server.encode("response");
  expect(client.decode(reply)).toBe("response");
  expect(() => new PreviewDirectFrames("ab".repeat(32), "server").decode(reply)).toThrow();
  const sequenceTwo = client.encode(new Uint8Array([1, 2, 3]).buffer);
  expect(() => new PreviewDirectFrames("ab".repeat(32), "server").decode(sequenceTwo)).toThrow();
  expect(new Uint8Array(server.decode(sequenceTwo) as ArrayBuffer)).toEqual(
    new Uint8Array([1, 2, 3]),
  );
});
test("unknown/malformed framing and oversized payloads fail closed", () => {
  const client = new PreviewDirectFrames("ab".repeat(32), "client");
  expect(() => client.encode(new ArrayBuffer(65537))).toThrow();
  for (const data of ["plaintext", new ArrayBuffer(0), new ArrayBuffer(70000)])
    expect(() => client.decode(data)).toThrow();
  expect(() => new PreviewDirectFrames("bad", "client")).toThrow();
});
