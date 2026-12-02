import { expect, test, vi } from "vitest";
import type { AgentPromptInput } from "../../../server/agent/agent-sdk-types.js";
import { HostImageValidator } from "./validation.js";
import { ImageInputError } from "./errors.js";
import type { InputImage } from "./preflight.js";

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";
const prompt = (): AgentPromptInput => [
  { type: "text", text: "Keep this text" },
  { type: "image", data: png, mimeType: "image/png" },
];

function heldWorker() {
  let finish!: () => void;
  let signal: AbortSignal | undefined;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const validate = vi.fn(async (_images: readonly InputImage[], incoming: AbortSignal) => {
    signal = incoming;
    await pending;
  });
  return {
    validate,
    finish,
    get signal() {
      return signal;
    },
  };
}

test("image validation preserves text-only prompts without requiring a decoder", async () => {
  const worker = { validate: vi.fn() };
  const owner = new HostImageValidator(worker);
  expect(await owner.validate("text")).toBe("text");
  expect(worker.validate).not.toHaveBeenCalled();
});

test("image validation rejects the whole mixed prompt before decoding malformed members", async () => {
  const worker = { validate: vi.fn() };
  const owner = new HostImageValidator(worker);
  const original = prompt();
  if (Array.isArray(original))
    original.push({ type: "image", data: "!!!!", mimeType: "image/png" });
  await expect(owner.validate(original)).rejects.toThrow("IMAGE_ATTACHMENT_INVALID");
  expect(worker.validate).not.toHaveBeenCalled();
  expect(original).toHaveLength(3);
});

test("image validation snapshots every block before awaiting and reuses only its frozen byte receipt", async () => {
  const worker = heldWorker();
  const owner = new HostImageValidator(worker);
  const original = prompt();
  const pending = owner.validate(original);
  if (Array.isArray(original) && original[1]?.type === "image") original[1].data = "changed";
  worker.finish();
  const validated = await pending;
  expect(validated).toEqual(prompt());
  expect(Object.isFrozen(validated)).toBe(true);
  if (Array.isArray(validated)) expect(validated.every(Object.isFrozen)).toBe(true);
  const auth = vi.fn();
  expect(await owner.validate(validated, { assertCanRun: auth })).toBe(validated);
  expect(worker.validate).toHaveBeenCalledTimes(1);
  expect(auth).toHaveBeenCalledOnce();
});

test("image validation rechecks authority after native completion", async () => {
  const worker = heldWorker();
  const owner = new HostImageValidator(worker);
  let authorized = true;
  const pending = owner.validate(prompt(), {
    assertCanRun: () => {
      if (!authorized) throw new Error("REVOKED");
    },
  });
  authorized = false;
  worker.finish();
  await expect(pending).rejects.toThrow("REVOKED");
});

test.each(["request", "owner"])(
  "image validation cancels %s and ignores late native success",
  async (kind) => {
    const worker = heldWorker();
    const owner = new HostImageValidator(worker);
    const request = new AbortController();
    const pending = owner.validate(prompt(), { signal: request.signal });
    if (kind === "request") request.abort();
    else owner.dispose();
    expect(worker.signal?.aborted).toBe(true);
    worker.finish();
    await expect(pending).rejects.toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  },
);

test("image validation admits concurrent requests without a host-wide busy rejection", async () => {
  const worker = heldWorker();
  const owner = new HostImageValidator(worker);
  const first = owner.validate(prompt());
  const second = owner.validate(prompt());
  expect(worker.validate).toHaveBeenCalledTimes(2);
  worker.finish();
  await expect(Promise.all([first, second])).resolves.toEqual([prompt(), prompt()]);
});

test("image validation never returns a partial receipt after decoder denial", async () => {
  const owner = new HostImageValidator({
    validate: async () => {
      throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
    },
  });
  const original = prompt();
  await expect(owner.validate(original)).rejects.toThrow("IMAGE_ATTACHMENT_INVALID");
  expect(original).toEqual(prompt());
});
