import { expect, test, vi } from "vitest";
import { createManagedVoiceServiceClient } from "./managed-voice.js";

const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const token = "lv1_" + "ab".repeat(32);

test("reads eight-digit five-hour daily headers while preserving strict v1 usage", async () => {
  const client = createManagedVoiceServiceClient(
    { projectUrl },
    vi.fn().mockResolvedValue(
      response({
        "X-Amble-Voice-Tier": "pro",
        "X-Amble-Voice-Remaining-Ms": "unlimited",
        "X-Amble-Voice-Daily-Limit-Ms": "18000000",
        "X-Amble-Voice-Daily-Remaining-Ms": "18000000",
      }),
    ),
  );
  const result = await client.transcribe(token, Buffer.alloc(48), {}, new AbortController().signal);
  expect(result.usage).toMatchObject({ tier: "pro", remainingMs: null, allowed: true });
  expect(result.daily).toMatchObject({ limitMs: 18000000, remainingMs: 18000000, allowed: true });
});
function response(headers: Record<string, string> = {}) {
  return Response.json(
    { text: "synthetic" },
    {
      headers: {
        "X-Amble-Voice-Tier": "free",
        "X-Amble-Voice-Remaining-Ms": "299000",
        "X-Amble-Voice-Reset-At": "2026-09-15T00:00:00Z",
        "X-Amble-Voice-Expires-At": "2026-09-14T12:01:30Z",
        ...headers,
      },
    },
  );
}
test("sends only the scoped token and canonical Groq-compatible fields to the fixed service", async () => {
  const fetcher = vi.fn().mockResolvedValue(response());
  const client = createManagedVoiceServiceClient({ projectUrl }, fetcher);
  const result = await client.transcribe(
    token,
    Buffer.alloc(48),
    { language: "en", prompt: "synthetic prompt" },
    new AbortController().signal,
  );
  expect(result).toMatchObject({ text: "synthetic", usage: { remainingMs: 299000, tier: "free" } });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, request] = fetcher.mock.calls[0]!;
  expect(url).toBe(projectUrl + "/functions/v1/amble-voice/audio/transcriptions");
  expect(request.headers).toEqual({ Authorization: "Bearer " + token });
  expect(request.redirect).toBe("error");
  expect([...request.body.keys()]).toEqual([
    "file",
    "model",
    "response_format",
    "language",
    "prompt",
  ]);
  expect(request.body.get("model")).toBe("whisper-large-v3-turbo");
});
test.each([
  { "X-Amble-Voice-Tier": "pro" },
  { "X-Amble-Voice-Remaining-Ms": "300001" },
  { "X-Amble-Voice-Remaining-Ms": "unlimited" },
  { "X-Amble-Voice-Expires-At": "unknown" },
])("rejects inconsistent usage headers without replay: %j", async (headers) => {
  const fetcher = vi.fn().mockResolvedValue(response(headers));
  const client = createManagedVoiceServiceClient({ projectUrl }, fetcher);
  await expect(
    client.transcribe(token, Buffer.alloc(48), {}, new AbortController().signal),
  ).rejects.toThrow("VOICE_UNAVAILABLE");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test("transcribes audio for the managed voice provider", async () => {
  const fetcher = vi.fn().mockResolvedValue(response());
  const client = createManagedVoiceServiceClient({ projectUrl }, fetcher);
  const result = await client.transcribe(token, Buffer.alloc(48), {}, new AbortController().signal);
  expect(result.text).toBe("synthetic");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("preserves verification denial without retrying or forwarding upstream details", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      Response.json(
        { code: "VOICE_VERIFICATION_REQUIRED", detail: "private upstream content" },
        { status: 403 },
      ),
    );
  const client = createManagedVoiceServiceClient({ projectUrl }, fetcher);
  await expect(
    client.transcribe(token, Buffer.alloc(48), {}, new AbortController().signal),
  ).rejects.toThrow("VOICE_VERIFICATION_REQUIRED");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("rejects caller-selected hosts and arbitrary provider error content", async () => {
  expect(() => createManagedVoiceServiceClient({ projectUrl: "http://localhost" })).toThrow(
    "VOICE_SETUP_REQUIRED",
  );
  const fetcher = vi
    .fn()
    .mockResolvedValue(Response.json({ code: "provider secret error" }, { status: 500 }));
  const client = createManagedVoiceServiceClient({ projectUrl }, fetcher);
  await expect(client.status(token, new AbortController().signal)).rejects.toThrow(
    "VOICE_UNAVAILABLE",
  );
});

const hostId = "11111111-1111-4111-8111-111111111111";
const accountToken = "a".repeat(24);
const publishableKey = "sb_publishable_" + "a".repeat(20);
function lease() {
  return {
    tier: "pro",
    remainingMs: null,
    resetAt: new Date(Date.now() + 86_400_000).toISOString(),
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
    maxAudioMs: 120_000,
    allowed: true,
    leaseId: "22222222-2222-4222-8222-222222222222",
    hostId,
    token,
  };
}

test("mints a host-bound lease with the account bearer and the public key", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json(lease()));
  const client = createManagedVoiceServiceClient({ projectUrl, publishableKey }, fetcher);
  const result = await client.issue(hostId, accountToken, new AbortController().signal);
  expect(result.leaseId).toBe(lease().leaseId);
  const [url, request] = fetcher.mock.calls[0]!;
  expect(url).toBe(projectUrl + "/functions/v1/amble-voice/lease");
  expect(request.headers).toMatchObject({
    apikey: publishableKey,
    Authorization: "Bearer " + accountToken,
  });
  expect(JSON.parse(request.body)).toEqual({ hostId });
});

test("a lease route without a configured public key fails closed", async () => {
  const client = createManagedVoiceServiceClient({ projectUrl }, vi.fn());
  await expect(client.issue(hostId, accountToken, new AbortController().signal)).rejects.toThrow(
    "VOICE_SETUP_REQUIRED",
  );
});

test("revokes only a canonical lease id", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ revoked: true }));
  const client = createManagedVoiceServiceClient({ projectUrl, publishableKey }, fetcher);
  await client.revoke(lease().leaseId, accountToken, new AbortController().signal);
  expect(fetcher.mock.calls[0]![0]).toBe(projectUrl + "/functions/v1/amble-voice/revoke");
  expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ leaseId: lease().leaseId });
  await expect(
    client.revoke("not-a-uuid", accountToken, new AbortController().signal),
  ).rejects.toThrow("VOICE_REQUEST_INVALID");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
