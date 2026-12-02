import { expect, test, vi } from "vitest";
import { serveVideoStream } from "./stream-http";

test("answers Safari's two-byte probe before serving tail and backward ranges", async () => {
  const read = vi.fn(async (offset, length) =>
    Uint8Array.from({ length }, (_, index) => (offset + index) % 256),
  );
  for (const [range, start, length] of [
    ["0-1", 0, 2],
    ["999900-", 999900, 100],
    ["100-199", 100, 100],
  ] as const) {
    const chunks: Uint8Array[] = [];
    await serveVideoStream({
      request: `GET /opaque HTTP/1.1\r\nHost: localhost:1234\r\nRange: bytes=${range}\r\n\r\n`,
      uri: "http://localhost:1234/opaque",
      source: { size: 1_000_000, mimeType: "video/quicktime", read, close() {} },
      active: () => true,
      write: async (bytes) => {
        chunks.push(bytes);
      },
    });
    const header = Buffer.from(chunks[0]).toString();
    expect(header).toContain("HTTP/1.1 206 Partial Content");
    expect(header).toContain(`Content-Length: ${length}\r\n`);
    expect(header).toContain(`Content-Range: bytes ${start}-${start + length - 1}/1000000\r\n`);
    expect(header).toContain("Accept-Ranges: bytes\r\n");
    expect(read).toHaveBeenLastCalledWith(start, length);
    expect(chunks[1]).toEqual(Uint8Array.from({ length }, (_, index) => (start + index) % 256));
  }
});

test("native HTTP serves exact tail ranges and HEAD without reading the whole video", async () => {
  const read = vi.fn(async (_offset, length) => new Uint8Array(length));
  const chunks: Uint8Array[] = [];
  const input = {
    uri: "http://localhost:1234/opaque",
    source: { size: 1_000_000, mimeType: "video/mp4", read, close() {} },
    active: () => true,
    write: async (bytes: Uint8Array) => {
      chunks.push(bytes);
    },
  };
  await serveVideoStream({
    ...input,
    request: "GET /opaque HTTP/1.1\r\nHost: localhost:1234\r\nRange: bytes=999900-\r\n\r\n",
  });
  expect(Buffer.from(chunks[0]).toString()).toContain("Content-Range: bytes 999900-999999/1000000");
  expect(read).toHaveBeenCalledExactlyOnceWith(999_900, 100);
  await serveVideoStream({
    ...input,
    request: "HEAD /opaque HTTP/1.1\r\nHost: localhost:1234\r\n\r\n",
  });
  expect(read).toHaveBeenCalledTimes(1);
});
test.each([
  "GET /other HTTP/1.1\r\nHost: localhost:1234\r\n\r\n",
  "GET /opaque HTTP/1.1\r\nHost: evil.test:1234\r\n\r\n",
  "POST /opaque HTTP/1.1\r\nHost: localhost:1234\r\n\r\n",
  "GET /opaque HTTP/1.1\r\nHost: localhost:1234\r\nHost: localhost:1234\r\n\r\n",
])("denies an unbound native HTTP request", async (request) => {
  const read = vi.fn();
  const write = vi.fn();
  await expect(
    serveVideoStream({
      request,
      uri: "http://localhost:1234/opaque",
      source: { size: 100, mimeType: "video/mp4", read, close() {} },
      active: () => true,
      write,
    }),
  ).rejects.toThrow("DOWNLOAD_DENIED");
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
