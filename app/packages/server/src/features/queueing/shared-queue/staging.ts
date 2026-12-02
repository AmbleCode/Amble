import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_BYTES,
  imageFileExtension,
  preflightImages,
} from "../../file-previews/image-input/preflight.js";
import { AgentAttachmentSchema } from "@getpaseo/protocol/messages";

export interface StagedQueueImage {
  data: string;
  mimeType: string;
}

export interface StagedQueuePayload {
  text: string;
  attachments: unknown[];
  images: StagedQueueImage[];
}

export interface SharedQueueStagingInput {
  text: string;
  images?: StagedQueueImage[];
  attachments?: unknown[];
}

interface ManifestImage {
  mimeType: string;
  byteSize: number;
  sha256: string;
  file: string;
}

interface Manifest {
  text: string;
  attachments: unknown[];
  images: ManifestImage[];
}

const MAX_STAGED_ITEMS = 128;
const MAX_STAGED_BYTES = 64 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;

export function sharedQueueKey(entry: { sourceId: string; agentId: string; id: string }): string {
  return createHash("sha256")
    .update(JSON.stringify([entry.sourceId, entry.agentId, entry.id]))
    .digest("hex");
}

/**
 * Host-owned staging for queued attachments. Bytes are validated by the same
 * synchronous envelope/container preflight the send path uses, then written under a
 * private daemon directory so the host can dispatch them after the client leaves.
 * The provider turn still runs the ordinary image validator; this store never grants
 * consent and refuses images outright when a destination review is required.
 */
export class SharedQueueStaging {
  private readonly sizes = new Map<string, number>();
  private readonly keyOperations = new Map<string, Promise<void>>();
  private totalBytes = 0;
  private closed = false;
  constructor(
    private readonly options: {
      rootDirectory: string;
      reviewRequired?: boolean;
      onError?: (error: unknown) => void;
    },
  ) {}

  /** Non-image attachments always stage; only images are held back when a review is required. */
  get available(): boolean {
    return !this.closed;
  }

  get imagesAvailable(): boolean {
    return !this.closed && this.options.reviewRequired !== true;
  }

  async initialize(expectedKeys?: ReadonlySet<string>): Promise<void> {
    mkdirSync(this.options.rootDirectory, { recursive: true, mode: 0o700 });
    this.sizes.clear();
    this.totalBytes = 0;
    // Only Amble-generated key directories and image names are admitted. Existing
    // staged requests survive a daemon restart; queue metadata decides reachability.
    const keys = expectedKeys
      ? [...expectedKeys]
      : readdirSync(this.options.rootDirectory, { withFileTypes: true })
          .filter((directory) => directory.isDirectory())
          .map((directory) => directory.name);
    for (const key of keys.slice(0, MAX_STAGED_ITEMS)) {
      if (!/^[a-f0-9]{64}$/.test(key)) continue;
      try {
        const path = join(this.options.rootDirectory, key, "manifest.json");
        const manifestBytes = statSync(path).size;
        if (manifestBytes > MAX_MANIFEST_BYTES) continue;
        const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
        if (
          typeof manifest.text !== "string" ||
          manifest.text.length > 100_000 ||
          !Array.isArray(manifest.attachments) ||
          manifest.attachments.length > 50 ||
          manifest.attachments.some(
            (attachment) => !AgentAttachmentSchema.safeParse(attachment).success,
          ) ||
          !Array.isArray(manifest.images) ||
          manifest.images.length > 20 ||
          manifest.images.some(
            (image, index) =>
              // Checked first: naming the file for an unknown type would throw.
              !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(image.mimeType) ||
              !new RegExp(
                `^image-${index}(?:-[a-f0-9]{32})?\\.${imageFileExtension(image.mimeType)}$`,
              ).test(image.file) ||
              !Number.isSafeInteger(image.byteSize) ||
              image.byteSize < 0 ||
              image.byteSize > MAX_IMAGE_BYTES ||
              !/^[a-f0-9]{64}$/.test(image.sha256),
          )
        )
          continue;
        const size = manifest.images.reduce((total, image) => {
          const imagePath = join(this.options.rootDirectory, key, image.file);
          const actual = statSync(imagePath).size;
          if (actual !== image.byteSize) throw new Error("SHARED_QUEUE_STAGING_INVALID");
          if (createHash("sha256").update(readFileSync(imagePath)).digest("hex") !== image.sha256)
            throw new Error("SHARED_QUEUE_STAGING_INVALID");
          return total + actual;
        }, manifestBytes);
        if (
          size - manifestBytes > MAX_IMAGES_BYTES ||
          this.sizes.size >= MAX_STAGED_ITEMS ||
          this.totalBytes + size > MAX_STAGED_BYTES
        )
          continue;
        this.sizes.set(key, size);
        this.totalBytes += size;
      } catch (error) {
        this.options.onError?.(error);
      }
    }
  }

  has(key: string): boolean {
    return this.sizes.has(key);
  }

  async stage(key: string, input: SharedQueueStagingInput): Promise<void> {
    return this.withKeyOperation(key, () => this.stageUnlocked(key, input));
  }

  private async stageUnlocked(key: string, input: SharedQueueStagingInput): Promise<void> {
    if (!this.available) throw new Error("SHARED_QUEUE_ATTACHMENTS_UNAVAILABLE");
    if (
      !/^[a-f0-9]{64}$/.test(key) ||
      input.text.length > 100_000 ||
      (input.attachments?.length ?? 0) > 50 ||
      input.attachments?.some((attachment) => !AgentAttachmentSchema.safeParse(attachment).success)
    )
      throw new Error("SHARED_QUEUE_STAGING_INVALID");
    const images = input.images ?? [];
    if (images.length > 0 && !this.imagesAvailable)
      throw new Error("SHARED_QUEUE_IMAGES_UNAVAILABLE");
    let decoded: Array<{ bytes: Buffer; mimeType: string }> = [];
    if (images.length > 0) {
      decoded = preflightImages(
        images.map((image) => ({ data: image.data, mimeType: image.mimeType })),
      ).map((image, index) => ({ bytes: image.bytes, mimeType: images[index].mimeType }));
    }
    const previous = this.sizes.get(key) ?? 0;
    if (this.sizes.size >= MAX_STAGED_ITEMS && !this.sizes.has(key))
      throw new Error("SHARED_QUEUE_STAGING_LIMIT");
    const version = randomUUID().replace(/-/g, "");
    const manifestImages: ManifestImage[] = decoded.map((image, index) => ({
      mimeType: image.mimeType,
      byteSize: image.bytes.byteLength,
      sha256: createHash("sha256").update(image.bytes).digest("hex"),
      file: `image-${index}-${version}.${imageFileExtension(image.mimeType)}`,
    }));
    const manifest: Manifest = {
      text: input.text,
      attachments: input.attachments ?? [],
      images: manifestImages,
    };
    const manifestData = JSON.stringify(manifest);
    const manifestBytes = Buffer.byteLength(manifestData);
    const itemBytes = decoded.reduce(
      (total, image) => total + image.bytes.byteLength,
      manifestBytes,
    );
    if (
      manifestBytes > MAX_MANIFEST_BYTES ||
      this.totalBytes - previous + itemBytes > MAX_STAGED_BYTES
    )
      throw new Error("SHARED_QUEUE_STAGING_LIMIT");
    const directory = join(this.options.rootDirectory, key);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporaryManifest = join(directory, `manifest-${version}.tmp`);
    try {
      for (const [index, image] of decoded.entries())
        await writeFile(join(directory, manifestImages[index].file), image.bytes, { mode: 0o600 });
      await writeFile(temporaryManifest, manifestData, { mode: 0o600 });
      await rename(temporaryManifest, join(directory, "manifest.json"));
    } catch (error) {
      await Promise.all([
        rm(temporaryManifest, { force: true }),
        ...manifestImages.map((image) => rm(join(directory, image.file), { force: true })),
      ]);
      throw error;
    }
    this.sizes.set(key, itemBytes);
    this.totalBytes += itemBytes - previous;
    // The committed manifest is the authority. Old versioned files can now go.
    try {
      for (const file of await readdir(directory)) {
        if (
          /^image-\d+(?:-[a-f0-9]{32})?\.(png|jpg)$/.test(file) &&
          !manifestImages.some((image) => image.file === file)
        )
          await rm(join(directory, file), { force: true });
      }
    } catch (error) {
      this.options.onError?.(error);
    }
  }

  async read(key: string): Promise<StagedQueuePayload | null> {
    return this.withKeyOperation(key, () => this.readUnlocked(key));
  }

  private async readUnlocked(key: string): Promise<StagedQueuePayload | null> {
    if (!this.sizes.has(key)) return null;
    const directory = join(this.options.rootDirectory, key);
    let manifest: Manifest;
    try {
      const manifestPath = join(directory, "manifest.json");
      if ((await stat(manifestPath)).size > MAX_MANIFEST_BYTES)
        throw new Error("SHARED_QUEUE_STAGING_INVALID");
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
    } catch (error) {
      this.options.onError?.(error);
      await this.releaseUnlocked(key);
      return null;
    }
    try {
      const images: StagedQueueImage[] = [];
      for (const image of manifest.images) {
        const imagePath = join(directory, image.file);
        const bytes = await this.readImageBytes(imagePath, image);
        images.push({ data: bytes.toString("base64"), mimeType: image.mimeType });
      }
      return { text: manifest.text, attachments: manifest.attachments, images };
    } catch (error) {
      this.options.onError?.(error);
      await this.releaseUnlocked(key);
      return null;
    }
  }

  private async readImageBytes(imagePath: string, image: ManifestImage): Promise<Buffer> {
    if ((await stat(imagePath)).size !== image.byteSize)
      throw new Error("SHARED_QUEUE_STAGING_INVALID");
    const bytes = await readFile(imagePath);
    if (createHash("sha256").update(bytes).digest("hex") !== image.sha256)
      throw new Error("SHARED_QUEUE_STAGING_INVALID");
    return bytes;
  }

  async release(key: string): Promise<void> {
    return this.withKeyOperation(key, () => this.releaseUnlocked(key));
  }

  private async releaseUnlocked(key: string): Promise<void> {
    if (!this.sizes.has(key)) return;
    const size = this.sizes.get(key) ?? 0;
    this.sizes.delete(key);
    this.totalBytes -= size;
    await rm(join(this.options.rootDirectory, key), { recursive: true, force: true }).catch(
      (error) => this.options.onError?.(error),
    );
  }

  private async withKeyOperation<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.keyOperations.get(key);
    let finish!: () => void;
    const completed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    this.keyOperations.set(key, completed);
    if (previous) await previous;
    try {
      return await operation();
    } finally {
      finish();
      if (this.keyOperations.get(key) === completed) this.keyOperations.delete(key);
    }
  }

  dispose(): void {
    this.closed = true;
    this.sizes.clear();
    this.totalBytes = 0;
  }
}
