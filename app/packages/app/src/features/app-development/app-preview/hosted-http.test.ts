import { describe, expect, it, vi } from "vitest";
import { streamHostedHttp, type HostedByteChannel } from "./hosted-http";

const encode = (value: string) => new TextEncoder().encode(value).buffer;

function channelFixture(response: readonly string[], closeAfter = false) {
  const sent: (string | ArrayBuffer)[] = [];
  let onMessage: (data: string | ArrayBuffer) => void = () => {};
  let onClose: (code: number) => void = () => {};
  let replied = false;
  const channel: HostedByteChannel = {
    async send(data) {
      sent.push(data);
      if (typeof data === "string" || replied) return;
      replied = true;
      queueMicrotask(() => {
        onMessage(JSON.stringify({ type: "amble.preview.credit", bytes: data.byteLength }));
        for (const fragment of response) onMessage(encode(fragment));
        if (closeAfter) onClose(1000);
      });
    },
    message(listener) {
      onMessage = listener;
      return () => {
        onMessage = () => {};
      };
    },
    closed(listener) {
      onClose = listener;
      return () => {
        onClose = () => {};
      };
    },
    close: vi.fn(),
  };
  return { channel, sent };
}

describe("hosted HTTP over a private preview stream", () => {
  it("streams chunked app bytes and preserves distinct Set-Cookie headers for the private jar", async () => {
    const fixture = channelFixture([
      "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nSet-Cookie: sid=secret; HttpOnly\r\nSet-Cookie: theme=dark\r\n\r\n5\r\nhe",
      "llo\r\n6\r\n world\r\n0\r\n\r\n",
    ]);
    const heads: unknown[] = [];
    const chunks: string[] = [];
    await streamHostedHttp(
      fixture.channel,
      { method: "GET", path: "/app?view=1", headers: [["accept", "text/html"]] },
      {
        head: (value) => {
          heads.push(value);
        },
        data: (bytes) => {
          chunks.push(new TextDecoder().decode(bytes));
        },
      },
    );
    expect(heads).toEqual([
      {
        status: 200,
        headers: [
          ["transfer-encoding", "chunked"],
          ["set-cookie", "sid=secret; HttpOnly"],
          ["set-cookie", "theme=dark"],
        ],
      },
    ]);
    expect(chunks.join("")).toBe("hello world");
    expect(new TextDecoder().decode(fixture.sent[0] as ArrayBuffer)).toContain(
      "GET /app?view=1 HTTP/1.1\r\n",
    );
    expect(fixture.sent.filter((item) => typeof item === "string").length).toBeGreaterThan(0);
    expect(fixture.channel.close).toHaveBeenCalledOnce();
  });

  it("strips app-supplied Host and Cookie authority while forwarding a POST body", async () => {
    const fixture = channelFixture(["HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n\r\n"]);
    await streamHostedHttp(
      fixture.channel,
      {
        method: "POST",
        path: "/api/save",
        headers: [
          ["Host", "evil.invalid"],
          ["Cookie", "owner=stolen"],
          ["Accept-Encoding", "gzip"],
          ["Content-Type", "text/plain"],
        ],
        body: new TextEncoder().encode("saved"),
        cookie: "sid=trusted",
      },
      { head: () => {}, data: () => {} },
    );
    const request = new TextDecoder().decode(fixture.sent[0] as ArrayBuffer);
    expect(request).toContain("host: localhost\r\n");
    expect(request).toContain("content-length: 5\r\n");
    expect(request).toContain("cookie: sid=trusted\r\n");
    expect(request).toContain("accept-encoding: identity\r\n");
    expect(request).toContain("\r\n\r\nsaved");
    expect(request).not.toContain("evil.invalid");
    expect(request).not.toContain("owner=stolen");
    expect(request).not.toContain("gzip");
  });

  it("fails closed on a truncated content-length and closes the stream", async () => {
    const fixture = channelFixture(["HTTP/1.1 200 OK\r\nContent-Length: 8\r\n\r\nshort"], true);
    await expect(
      streamHostedHttp(
        fixture.channel,
        { method: "GET", path: "/", headers: [] },
        { head: () => {}, data: () => {} },
      ),
    ).rejects.toThrow("PREVIEW_DISCONNECTED");
    expect(fixture.channel.close).toHaveBeenCalledOnce();
  });
});
