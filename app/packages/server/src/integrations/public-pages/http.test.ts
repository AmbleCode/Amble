import { expect, it, vi } from "vitest";
const mocked = vi.hoisted(() => ({ http: vi.fn(), https: vi.fn() }));
vi.mock("node:http", () => ({ request: mocked.http }));
vi.mock("node:https", () => ({ request: mocked.https }));
import { requestPublicPage } from "./http.js";

it("actual Node adapter pins lookup while preserving original TLS URL and ordinary certificate validation", async () => {
  const destroyed = vi.fn();
  const incoming = {
    statusCode: 200,
    headers: { "content-type": "text/plain" },
    destroy: destroyed,
  };
  const request = { once: vi.fn(), end: () => {}, destroy: vi.fn() };
  mocked.https.mockImplementationOnce((_url, _options, respond) => {
    request.end = () => respond(incoming);
    return request;
  });
  const signal = new AbortController().signal;
  const response = await requestPublicPage(
    { url: new URL("https://public.example.org/path"), address: "8.8.8.8" },
    signal,
  );
  const [url, options] = mocked.https.mock.calls.at(-1)!;
  expect(url.href).toBe("https://public.example.org/path");
  expect(options).toMatchObject({
    method: "GET",
    agent: false,
    signal,
    maxHeaderSize: 16384,
    headers: { "Accept-Encoding": "identity" },
  });
  expect(options).not.toHaveProperty("rejectUnauthorized");
  expect(options.headers).not.toHaveProperty("Cookie");
  expect(options.headers).not.toHaveProperty("Authorization");
  const address = vi.fn();
  options.lookup("public.example.org", {}, address);
  expect(address).toHaveBeenLastCalledWith(null, "8.8.8.8", 4);
  options.lookup("public.example.org", { all: true }, address);
  expect(address).toHaveBeenLastCalledWith(null, [{ address: "8.8.8.8", family: 4 }], 4);
  response.close();
  expect(destroyed).toHaveBeenCalledOnce();
  expect(request.destroy).toHaveBeenCalledOnce();
});

it("transport errors expose only diagnostic codes, including cancellation", async () => {
  for (const cancelled of [false, true]) {
    const controller = new AbortController();
    if (cancelled) controller.abort();
    const request = {
      once: (_event: string, handler: () => void) => {
        queueMicrotask(handler);
      },
      end: vi.fn(),
    };
    mocked.http.mockReturnValueOnce(request);
    await expect(
      requestPublicPage(
        { url: new URL("http://public.example.org/"), address: "8.8.8.8" },
        controller.signal,
      ),
    ).rejects.toThrow(cancelled ? "SONG_RESEARCH_CANCELLED" : "SONG_RESEARCH_UNAVAILABLE");
  }
});
