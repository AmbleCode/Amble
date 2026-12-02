import { expect, test, vi } from "vitest";
import { openFileMediaGateway } from "./gateway.js";

test("loopback playback opens small ranges, seeks and retires the URL on close", async () => {
  const read = vi.fn(async (offset, length) => new Uint8Array(length).fill(offset % 251));
  const gateway = await openFileMediaGateway({ size: 8_000_000, mimeType: "video/mp4", read });
  try {
    const response = await fetch(gateway.uri, { headers: { Range: "bytes=7999990-" } });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 7999990-7999999/8000000");
    expect((await response.arrayBuffer()).byteLength).toBe(10);
    expect(read).toHaveBeenCalledExactlyOnceWith(7_999_990, 10);
    expect((await fetch(gateway.uri, { method: "HEAD" })).headers.get("accept-ranges")).toBe(
      "bytes",
    );
    expect(read).toHaveBeenCalledTimes(1);
    expect((await fetch(gateway.uri.replace(/\/[a-f0-9]{48}$/, "/wrong"))).status).toBe(403);
    expect((await fetch(gateway.uri, { headers: { Range: "bytes=0-1,5-6" } })).status).toBe(416);
  } finally {
    gateway.close();
  }
  await expect(fetch(gateway.uri)).rejects.toThrow();
});
