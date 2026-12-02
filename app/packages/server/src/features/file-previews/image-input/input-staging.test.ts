import { expect, test, vi } from "vitest";
import { InputImageStaging, selectImageStagingPlatform } from "./input-staging.js";
import type { ImageStagingFileStore } from "./staging-files.js";
import { ImageInputError } from "./errors.js";

const image = {
  type: "image" as const,
  data: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
  mimeType: "image/png",
};

function fixture() {
  const retained = new Set<number>();
  let next = 0;
  let failRemoval = false;
  const files: ImageStagingFileStore = {
    initialize: vi.fn(async () => undefined),
    createRequest: vi.fn(() => {
      const id = next++;
      retained.add(id);
      return {
        materialize: vi.fn(() => ({ path: `private-request-${id}/image.png` })),
        dispose: vi.fn(() => {
          if (failRemoval) throw new Error("secret filesystem path");
          retained.delete(id);
        }),
      };
    }),
    dispose: vi.fn(),
  };
  const onCleanupError = vi.fn();
  const owner = new InputImageStaging({ files, onCleanupError });
  return {
    owner,
    files,
    retained,
    onCleanupError,
    failRemoval: (value: boolean) => {
      failRemoval = value;
    },
  };
}

test("direct-image dispatch owns no disk files until a converter requires one", () => {
  const { owner, files } = fixture();
  const lease = owner.open([image]);
  lease.admit();
  expect(files.createRequest).not.toHaveBeenCalled();
  lease.dispose();
  owner.dispose();
});

test("the file capability captures exact input bytes and MIME before caller mutation", () => {
  const { owner, files } = fixture();
  const changed = { ...image };
  const lease = owner.open([changed]);
  changed.data = "changed after review";
  expect(() => lease.materialize(changed)).toThrow("IMAGE_ATTACHMENT_INVALID");
  expect(() => lease.materialize({ ...image, mimeType: "image/jpeg" })).toThrow(
    "IMAGE_ATTACHMENT_INVALID",
  );
  expect(files.createRequest).not.toHaveBeenCalled();
  expect(lease.materialize(image).path).toBe("private-request-0/image.png");
  owner.dispose();
});

test("a corrupt middle image creates no request and exposes no partial image", () => {
  const { owner, files } = fixture();
  expect(() => owner.open([image, { ...image, data: "!!!!" }, image])).toThrow(
    "IMAGE_ATTACHMENT_INVALID",
  );
  expect(files.createRequest).not.toHaveBeenCalled();
  owner.dispose();
});

test("delivery cancellation during admission removes its files and closes the capability", () => {
  const { owner, retained } = fixture();
  const delivery = new AbortController();
  const lease = owner.open([image], { signal: delivery.signal });
  lease.materialize(image);
  delivery.abort();
  expect(retained.size).toBe(0);
  expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  owner.dispose();
});

test("image final write keeps a held ACK unknown while delivery disappears", () => {
  const { owner, retained } = fixture();
  const delivery = new AbortController();
  const ownership = new AbortController();
  const lease = owner.open([image], { signal: delivery.signal, ownershipSignal: ownership.signal });
  lease.materialize(image);
  const write = vi.fn(() => delivery.abort());
  lease.finalWrite!.write("turn-one", write);
  expect(write).toHaveBeenCalledOnce();
  expect(lease.admission).toBe("dispatched");
  expect(lease.dispatchedTurnId).toBe("turn-one");
  expect(retained.size).toBe(1);
  expect(() => lease.assertActive()).not.toThrow();
  lease.finalWrite!.acknowledge();
  expect(lease.admission).toBe("accepted");
  ownership.abort();
  expect(retained.size).toBe(0);
  expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  owner.dispose();
});

test("image final write denies a preparing source abort with zero writes", () => {
  const { owner, retained } = fixture();
  const delivery = new AbortController();
  const lease = owner.open([image], { signal: delivery.signal });
  lease.materialize(image);
  delivery.abort();
  const write = vi.fn();
  expect(() => lease.finalWrite!.write("turn-one", write)).toThrow(
    "IMAGE_ATTACHMENT_VALIDATION_CANCELED",
  );
  expect(write).not.toHaveBeenCalled();
  expect(() => lease.admit()).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  expect(retained.size).toBe(0);
  owner.dispose();
});

test("image final write treats a possibly partial write throw as unknown", () => {
  const { owner, retained } = fixture();
  const delivery = new AbortController();
  const lease = owner.open([image], { signal: delivery.signal });
  lease.materialize(image);
  expect(() =>
    lease.finalWrite!.write("turn-one", () => {
      throw new Error("partial write");
    }),
  ).toThrow("partial write");
  delivery.abort();
  expect(lease.admission).toBe("dispatched");
  expect(retained.size).toBe(1);
  lease.dispose();
  expect(retained.size).toBe(0);
  owner.dispose();
});

test("image final write records a late verified ACK without reviving revoked input", () => {
  const { owner, retained } = fixture();
  const ownership = new AbortController();
  const lease = owner.open([image], { ownershipSignal: ownership.signal });
  lease.materialize(image);
  lease.finalWrite!.write("turn-one", () => undefined);
  ownership.abort();
  lease.finalWrite!.acknowledge();
  expect(lease.admission).toBe("accepted");
  expect(retained.size).toBe(0);
  expect(() => lease.assertActive()).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  owner.dispose();
});

test("image final write keeps identical-image siblings independently owned", () => {
  const { owner, retained } = fixture();
  const firstSource = new AbortController();
  const first = owner.open([image], { signal: firstSource.signal });
  const second = owner.open([image]);
  first.materialize(image);
  second.materialize(image);
  first.finalWrite!.write("turn-one", () => undefined);
  second.finalWrite!.write("turn-two", () => undefined);
  firstSource.abort();
  first.dispose();
  expect([...retained]).toEqual([1]);
  expect(second.dispatchedTurnId).toBe("turn-two");
  expect(() => second.assertActive()).not.toThrow();
  second.finalWrite!.reject();
  expect(second.admission).toBe("denied");
  expect(() => second.materialize(image)).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  owner.dispose();
});

test("an admitted turn survives delivery loss but session/revocation still removes its files", () => {
  const { owner, retained } = fixture();
  const delivery = new AbortController();
  const ownership = new AbortController();
  const lease = owner.open([image], { signal: delivery.signal, ownershipSignal: ownership.signal });
  lease.materialize(image);
  lease.admit();
  delivery.abort();
  expect(retained.size).toBe(1);
  expect(() => lease.assertActive()).not.toThrow();
  ownership.abort();
  expect(retained.size).toBe(0);
  expect(() => lease.assertActive()).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  owner.dispose();
});

test("a canceled sibling cannot remove an admitted request with identical input", () => {
  const { owner, retained } = fixture();
  const first = owner.open([image]);
  const second = owner.open([image]);
  const firstPath = first.materialize(image).path;
  expect(second.materialize(image).path).not.toBe(firstPath);
  first.admit();
  second.dispose();
  expect([...retained]).toEqual([0]);
  expect(first.materialize(image).path).toBe(firstPath);
  owner.dispose();
  expect(retained.size).toBe(0);
});

test("authorization is rechecked at materialization, egress and admission", () => {
  const { owner, retained } = fixture();
  let allowed = true;
  const assertCanRun = () => {
    if (!allowed) throw new Error("REVOKED");
  };
  const lease = owner.open([image], { assertCanRun });
  lease.materialize(image);
  allowed = false;
  expect(() => lease.assertActive()).toThrow("REVOKED");
  expect(() => lease.admit()).toThrow("REVOKED");
  lease.dispose();
  expect(retained.size).toBe(0);
});

test("failed abort cleanup stays owned, denies new materialization and retries without resending", () => {
  const { owner, retained, failRemoval, onCleanupError } = fixture();
  const ownership = new AbortController();
  const lease = owner.open([image], { ownershipSignal: ownership.signal });
  lease.materialize(image);
  lease.admit();
  failRemoval(true);
  ownership.abort();
  expect(retained.size).toBe(1);
  expect(onCleanupError).toHaveBeenCalledWith(expect.any(ImageInputError));
  expect(onCleanupError.mock.calls[0][0].message).not.toContain("secret");
  expect(() => owner.open([image])).toThrow("IMAGE_ATTACHMENT_CLEANUP_FAILED");
  failRemoval(false);
  const next = owner.open([image]);
  expect(retained.size).toBe(0);
  next.dispose();
  owner.dispose();
});

test("private staging activates the macOS runner only on darwin and Windows only on win32", () => {
  expect(selectImageStagingPlatform("darwin")).toBe("darwin");
  expect(selectImageStagingPlatform("win32")).toBe("windows");
  expect(selectImageStagingPlatform("linux")).toBe("unsupported");
  expect(selectImageStagingPlatform("freebsd")).toBe("unsupported");
});

test("shutdown closes pending and admitted capabilities, and no root means file staging unavailable", () => {
  const owner = new InputImageStaging();
  const lease = owner.open([image]);
  expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
  owner.dispose();
  expect(() => lease.assertActive()).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  expect(() => owner.open([image])).toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
});
