import { describe, expect, it, vi } from "vitest";
import {
  createPublicPageReader,
  isPublicPageAddress,
  publicPageUrl,
  resolvePublicPage,
  type PublicPageResponse,
  type PublicPageTransport,
} from "./index.js";

const response = (
  body = "Public source",
  headers: PublicPageResponse["headers"] = { "content-type": "text/plain" },
  status = 200,
) => ({
  status,
  headers,
  body: (async function* () {
    yield Buffer.from(body);
  })(),
  close: vi.fn(),
});
const setup = (transport: PublicPageTransport = async () => response()) => {
  const resolver = vi.fn(async () => ["8.8.8.8"]);
  return {
    resolver,
    read: createPublicPageReader({ resolver, transport, now: () => 123 }),
    options: { authorize: vi.fn(async () => true) },
  };
};

describe("public-page network and extraction bounds", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "127.0.0.1",
    "169.254.169.254",
    "172.31.0.1",
    "192.168.0.1",
    "100.100.100.100",
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "198.18.0.1",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::ffff:8.8.8.8",
  ])("blocks special address %s", (address) => {
    expect(isPublicPageAddress(address)).toBe(false);
  });
  it("accepts public IPv4 and normalizes alternate numeric localhost before rejection", async () => {
    expect(isPublicPageAddress("8.8.8.8")).toBe(true);
    expect(isPublicPageAddress("1.1.1.1")).toBe(true);
    await expect(
      resolvePublicPage("http://2130706433/", new AbortController().signal),
    ).rejects.toThrow("NETWORK_DENIED");
  });
  it.each([
    "file:///etc/passwd",
    "https://user:secret@example.org/",
    "http://example.org:1234/",
    "https://localhost/",
    "https://host.local/",
    "http://intranet/",
    "https://[2606:4700:4700::1111]/",
  ])("rejects URL %s", (url) => {
    expect(() => publicPageUrl(url)).toThrow();
  });
  it("rejects a mixed public/private DNS answer before transport", async () => {
    const transport = vi.fn();
    const read = createPublicPageReader({
      resolver: async () => ["8.8.8.8", "10.0.0.1"],
      transport,
    });
    await expect(
      read("https://public.example.org/", { authorize: async () => true }),
    ).rejects.toThrow("NETWORK_DENIED");
    expect(transport).not.toHaveBeenCalled();
  });
  it("passes only the reviewed DNS pin and original TLS hostname to transport", async () => {
    const transport = vi.fn<PublicPageTransport>(async () => response());
    const { read, resolver, options } = setup(transport);
    expect(await read("https://public.example.org/a#fragment", options)).toMatchObject({
      url: "https://public.example.org/a",
      capturedAt: 123,
      text: "Public source",
    });
    expect(resolver).toHaveBeenCalledOnce();
    expect(transport.mock.calls[0]?.[0]).toMatchObject({
      address: "8.8.8.8",
      url: new URL("https://public.example.org/a"),
    });
  });
  it("revalidates a redirect to a private destination and closes the response", async () => {
    const redirect = response("", { location: "http://127.0.0.1/private" }, 302);
    const transport = vi.fn(async () => redirect);
    const { read, options } = setup(transport);
    await expect(read("https://public.example.org", options)).rejects.toThrow("NETWORK_DENIED");
    expect(transport).toHaveBeenCalledOnce();
    expect(redirect.close).toHaveBeenCalledOnce();
  });
  it("bounds redirect loops without another request", async () => {
    const transport = vi.fn(async () => response("", { location: "/" }, 302));
    const { read, options } = setup(transport);
    await expect(read("https://public.example.org/", options)).rejects.toThrow("LIMIT");
    expect(transport).toHaveBeenCalledOnce();
  });
  it("extracts static text and title without scripts/subresources", async () => {
    const transport = vi.fn(async () =>
      response(
        '<title>A &amp; B</title><script>secret()</script><style>hidden</style><p>Hello &lt;world&gt;</p><img src="http://127.0.0.1">',
        { "content-type": "text/html; charset=utf-8" },
      ),
    );
    const { read, options } = setup(transport);
    expect(await read("https://public.example.org/", options)).toMatchObject({
      title: "A & B",
      text: "Hello <world>",
    });
    expect(transport).toHaveBeenCalledOnce();
  });
  it.each([
    { "content-type": "application/pdf" },
    { "content-type": "text/plain; charset=iso-8859-1" },
    { "content-type": "text/plain", "content-encoding": "gzip" },
  ])("rejects unsupported content %j", async (headers) => {
    const { read, options } = setup(async () => response("data", headers));
    await expect(read("https://public.example.org/", options)).rejects.toThrow(
      "UNSUPPORTED_CONTENT",
    );
  });
  it("bounds streamed bytes even when Content-Length is absent", async () => {
    const value = response("x".repeat(2 * 1024 * 1024 + 1));
    const { read, options } = setup(async () => value);
    await expect(read("https://public.example.org/", options)).rejects.toThrow("LIMIT");
    expect(value.close).toHaveBeenCalledOnce();
  });
  it("returns explicit truncation and no fabricated evidence for empty text", async () => {
    const large = setup(async () => response("x".repeat(25000)));
    const source = await large.read("https://public.example.org/", large.options);
    expect(source.text).toHaveLength(24000);
    expect(source.limitations.join(" ")).toContain("truncated");
    const empty = setup(async () =>
      response("<script>only script</script>", { "content-type": "text/html" }),
    );
    await expect(empty.read("https://public.example.org/", empty.options)).rejects.toThrow(
      "EMPTY_SOURCE",
    );
  });
  it("denies before DNS and after an in-flight authority revocation", async () => {
    const denied = setup();
    await expect(
      denied.read("https://public.example.org/", { authorize: async () => false }),
    ).rejects.toThrow("NETWORK_DENIED");
    expect(denied.resolver).not.toHaveBeenCalled();
    let allowed = true;
    const value = response();
    const late = setup(async () => {
      allowed = false;
      return value;
    });
    await expect(
      late.read("https://public.example.org/", { authorize: async () => allowed }),
    ).rejects.toThrow("NETWORK_DENIED");
    expect(value.close).toHaveBeenCalledOnce();
  });
  it("cancels a pending DNS wait without starting transport later", async () => {
    let release!: (value: string[]) => void;
    let entered!: () => void;
    const resolving = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const transport = vi.fn();
    const controller = new AbortController();
    const read = createPublicPageReader({
      resolver: () =>
        new Promise((resolve) => {
          release = resolve;
          entered();
        }),
      transport,
    });
    const pending = read("https://public.example.org/", {
      signal: controller.signal,
      authorize: async () => true,
    });
    await resolving;
    controller.abort();
    await expect(pending).rejects.toThrow("CANCELLED");
    release(["8.8.8.8"]);
    await Promise.resolve();
    expect(transport).not.toHaveBeenCalled();
  });
  it("bounds concurrent host reads without queueing or replay", async () => {
    const releases: Array<(addresses: string[]) => void> = [];
    let entered!: () => void;
    const bothResolving = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const read = createPublicPageReader({
      resolver: () =>
        new Promise((resolve) => {
          releases.push(resolve);
          if (releases.length === 2) entered();
        }),
      transport: async () => response(),
    });
    const options = { authorize: async () => true };
    const pending = [
      read("https://first.example.org/", options),
      read("https://second.example.org/", options),
    ];
    await bothResolving;
    await expect(read("https://third.example.org/", options)).rejects.toThrow("LIMIT");
    expect(releases).toHaveLength(2);
    for (const release of releases) release(["8.8.8.8"]);
    expect(await Promise.all(pending)).toHaveLength(2);
  });
});
