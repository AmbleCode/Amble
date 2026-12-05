import { expect, test, vi } from "vitest";
import { ExistingOllamaModels } from "./existing-ollama.js";

test("probes only the fixed local Ollama endpoint without installing or launching it", async () => {
  const fetcher = vi.fn(async (url: string | URL | Request) =>
    String(url).endsWith("/api/version")
      ? new Response('{"version":"0.34.3"}')
      : new Response('{"models":[]}'),
  );
  const service = new ExistingOllamaModels({ fetcher, availableBytes: async () => null });
  expect(await service.endpoint()).toBe("http://127.0.0.1:11434");
  expect(fetcher.mock.calls.map(([url]) => String(url))).toContain(
    "http://127.0.0.1:11434/api/tags",
  );
  expect(service.models.get("owner")).toBeNull();
  await service.close();
});

test("does not mistake an unrelated local server for Ollama", async () => {
  const service = new ExistingOllamaModels({
    fetcher: vi.fn(async () => new Response('{"name":"other"}')),
  });
  expect(await service.endpoint()).toBeNull();
  await service.close();
});

test("recognizes a previously verified model without pulling again", async () => {
  const fetcher = vi.fn(async (url: string | URL | Request) =>
    String(url).endsWith("/api/version")
      ? new Response('{"version":"0.34.3"}')
      : new Response(
          JSON.stringify({
            models: [
              {
                name: "granite4.2:3b-q4_K_M",
                digest: "40577dc168a3a9ad34e9a1234e0c2570be86097fa75a236d4574ae985705d3c4",
              },
            ],
          }),
        ),
  );
  const service = new ExistingOllamaModels({ fetcher });
  expect(await service.installed()).toBe(true);
  expect(
    fetcher.mock.calls.every(([url]) => String(url).startsWith("http://127.0.0.1:11434/")),
  ).toBe(true);
  await service.close();
});
