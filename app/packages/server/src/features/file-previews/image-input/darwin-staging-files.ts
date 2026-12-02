import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ImageInputError } from "./errors.js";
import { imageFileExtension, preflightImages } from "./preflight.js";
import type { ImageStagingFileStore, StagedImageRequest } from "./staging-files.js";

interface DarwinStagingOptions {
  rootDirectory?: string;
  helper?: string;
}

function unavailable(): never {
  throw new ImageInputError("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
}

function helperPath(): string {
  const feature = path.dirname(fileURLToPath(import.meta.url));
  const compiled = feature.includes(`${path.sep}src${path.sep}`)
    ? path.resolve(feature, "../../../../dist/server/features/file-previews/image-input")
    : feature;
  return path
    .join(compiled, "native/macos/ImageInputFiles")
    .replace(/([\\/])app\.asar([\\/])/i, "$1app.asar.unpacked$2");
}

/** Descriptor-relative private storage; no project path or ambient home is accepted. */
export class DarwinImageStagingFiles implements ImageStagingFileStore {
  private readonly owner = `owner-${randomUUID().replaceAll("-", "")}`;
  private readonly requests = new Set<DarwinStagedRequest>();
  private ready = false;

  constructor(private readonly options: DarwinStagingOptions = {}) {}

  async initialize(): Promise<void> {
    if (this.ready) return;
    try {
      this.invoke("initialize");
    } catch {
      unavailable();
    }
    this.ready = true;
  }

  createRequest(): StagedImageRequest {
    if (!this.ready || !this.options.rootDirectory) unavailable();
    const name = `request-${randomUUID().replaceAll("-", "")}`;
    this.invoke("create-request", name);
    const request = new DarwinStagedRequest(
      path.join(this.options.rootDirectory, this.owner, name),
      () => this.invoke("verify-request", name),
      (filename, bytes) => this.invoke("publish", name, filename, bytes),
      () => {
        this.invoke("remove-request", name);
        this.requests.delete(request);
      },
    );
    this.requests.add(request);
    return request;
  }

  dispose(): void {
    if (!this.ready) return;
    try {
      for (const request of this.requests) request.dispose();
      this.invoke("dispose");
      this.ready = false;
    } catch {
      throw new ImageInputError("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    }
  }

  private invoke(operation: string, request?: string, filename?: string, bytes?: Buffer): void {
    try {
      this.execute(operation, request, filename, bytes);
    } catch {
      unavailable();
    }
  }

  private execute(operation: string, request?: string, filename?: string, bytes?: Buffer): void {
    if (
      process.platform !== "darwin" ||
      !["arm64", "x64"].includes(process.arch) ||
      !this.options.rootDirectory
    )
      unavailable();
    const executable = this.options.helper ?? helperPath();
    let component = executable;
    while (component !== path.dirname(component)) {
      if (fs.lstatSync(component).isSymbolicLink()) unavailable();
      component = path.dirname(component);
    }
    const result = spawnSync(
      executable,
      [
        operation,
        path.resolve(this.options.rootDirectory),
        this.owner,
        String(process.pid),
        ...(request ? [request] : []),
        ...(filename ? [filename] : []),
      ],
      { input: bytes, timeout: 10_000, maxBuffer: 4096, env: {}, stdio: ["pipe", "pipe", "pipe"] },
    );
    if (
      result.status !== 0 ||
      result.stdout.toString() !== "IMAGE_INPUT_FILES_OK\n" ||
      result.stderr.length
    )
      unavailable();
  }
}

class DarwinStagedRequest implements StagedImageRequest {
  private readonly files = new Set<string>();
  private closed = false;
  private removed = false;

  constructor(
    private readonly directory: string,
    private readonly verify: () => void,
    private readonly publish: (filename: string, bytes: Buffer) => void,
    private readonly remove: () => void,
  ) {}

  materialize(image: { data: string; mimeType: string }): { path: string } {
    if (this.closed) unavailable();
    try {
      preflightImages([image]);
      const bytes = Buffer.from(image.data, "base64");
      const hash = createHash("sha256").update(bytes).digest("hex");
      const name = `${hash}.${imageFileExtension(image.mimeType)}`;
      const final = path.join(this.directory, name);
      this.verify();
      if (!this.files.has(name)) this.publish(name, bytes);
      const metadata = fs.lstatSync(final);
      if (
        !metadata.isFile() ||
        metadata.nlink !== 1 ||
        metadata.size !== bytes.length ||
        !fs.readFileSync(final).equals(bytes)
      )
        unavailable();
      this.verify();
      this.files.add(name);
      return { path: final };
    } catch {
      unavailable();
    }
  }

  dispose(): void {
    this.closed = true;
    if (this.removed) return;
    try {
      this.remove();
      this.removed = true;
      this.files.clear();
    } catch {
      throw new ImageInputError("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    }
  }
}
