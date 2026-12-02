import { expect, test, vi } from 'vitest';
import { pullPinnedOllamaModel, type PinnedOllamaModel } from './managed-ollama-pull.js';

const model: PinnedOllamaModel = {
  id: 'fixture',
  name: 'granite4.2:3b-q4_K_M',
  digest: `sha256:${'a'.repeat(64)}`,
  downloadBytes: 2_200_000_000,
  license: 'Apache-2.0',
};
const pull = (lines: string) => new Response(lines, { status: 200 });
const tags = (digest = model.digest.slice("sha256:".length)) =>
  new Response(JSON.stringify({ models: [{ name: model.name, digest }] }), { status: 200 });

test('pulls only the fixed loopback API and verifies the full digest', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      pull('{"status":"pulling","completed":1,"total":2}\n{"status":"success"}\n'),
    )
    .mockResolvedValueOnce(tags());
  const progress = vi.fn();
  await pullPinnedOllamaModel(model, {
    endpoint: 'http://127.0.0.1:11434',
    signal: new AbortController().signal,
    fetcher,
    onProgress: progress,
  });
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    'http://127.0.0.1:11434/api/pull',
    'http://127.0.0.1:11434/api/tags',
  ]);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ model: model.name, stream: true });
  expect(progress).toHaveBeenCalledWith({
    status: 'Preparing model…',
    completedBytes: 1,
    totalBytes: 2,
  });
});

test('rejects changed tags, incomplete pulls, malformed pins, and oversized progress', async () => {
  const endpoint = 'http://127.0.0.1:11434';
  await expect(
    pullPinnedOllamaModel(model, {
      endpoint,
      signal: new AbortController().signal,
      fetcher: vi
        .fn()
        .mockResolvedValueOnce(pull('{"status":"success"}\n'))
        .mockResolvedValueOnce(tags(`sha256:${'b'.repeat(64)}`)),
    }),
  ).rejects.toThrow('LOCAL_MODEL_DIGEST_MISMATCH');
  await expect(
    pullPinnedOllamaModel(model, {
      endpoint,
      signal: new AbortController().signal,
      fetcher: vi.fn().mockResolvedValue(pull('{"status":"pulling"}\n')),
    }),
  ).rejects.toThrow('LOCAL_MODEL_PULL_INCOMPLETE');
  await expect(
    pullPinnedOllamaModel(
      { ...model, digest: 'sha256:short' },
      { endpoint, signal: new AbortController().signal, fetcher: vi.fn() },
    ),
  ).rejects.toThrow('LOCAL_MODEL_PIN_INVALID');
  await expect(
    pullPinnedOllamaModel(model, {
      endpoint,
      signal: new AbortController().signal,
      fetcher: vi.fn().mockResolvedValue(pull('x'.repeat(20_000))),
    }),
  ).rejects.toThrow('LOCAL_MODEL_PULL_RESPONSE');
  await expect(
    pullPinnedOllamaModel(model, {
      endpoint: 'http://remote.example:11434',
      signal: new AbortController().signal,
      fetcher: vi.fn(),
    }),
  ).rejects.toThrow('LOCAL_MODEL_ENDPOINT_INVALID');
});
