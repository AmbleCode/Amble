import { describe, expect, it, vi } from "vitest";
import { createMermaidRuntimeLoader } from "./load-html";

describe("Mermaid desktop runtime loading", () => {
  it("waits for first use and shares the local payload across diagrams and fullscreen", async () => {
    let resolve!: (html: string) => void;
    const fetchPayload = vi.fn(() => new Promise<string>((done) => (resolve = done)));
    const load = createMermaidRuntimeLoader(fetchPayload);
    expect(fetchPayload).not.toHaveBeenCalled();

    const first = load();
    const second = load();
    expect(fetchPayload).toHaveBeenCalledTimes(1);
    resolve("<html>local diagram runtime</html>");
    expect(await first).toBe(await second);
    expect(await load()).toBe("<html>local diagram runtime</html>");
    expect(fetchPayload).toHaveBeenCalledTimes(1);
  });

  it("does not retain a failed chunk and allows a real load on retry", async () => {
    const failure = new Error("Local chunk unavailable");
    const fetchPayload = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue("<html>recovered runtime</html>");
    const load = createMermaidRuntimeLoader(fetchPayload);
    await expect(load()).rejects.toBe(failure);
    await expect(load()).resolves.toBe("<html>recovered runtime</html>");
    expect(fetchPayload).toHaveBeenCalledTimes(2);
  });
});
