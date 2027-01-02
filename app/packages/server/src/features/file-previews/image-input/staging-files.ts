import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ImageInputError } from "./errors.js";
import { imageFileExtension, preflightImages } from "./preflight.js";

export interface StagedImageRequest {
  materialize(image: { data: string; mimeType: string }): { path: string };
  dispose(): void;
}

export interface ImageStagingFileStore {
  /** True where this host has no private-file helper. */
  readonly unavailable?: boolean;
  initialize(): Promise<void>;
  createRequest(): StagedImageRequest;
  dispose(): void;
}

function stagingUnavailable(): never {
  throw new ImageInputError("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
}

/**
 * Non-native platforms have no private-staging helper. Initialization is a no-op so daemon startup
 * stays clean and no helper is tried. A provider that needs a file writes it as Paseo does.
 */
export const unsupportedImageStagingFiles: ImageStagingFileStore = {
  unavailable: true,
  async initialize(): Promise<void> {},
  createRequest(): StagedImageRequest {
    stagingUnavailable();
  },
  dispose(): void {},
};

function helperPath(): string {
  const feature = path.dirname(fileURLToPath(import.meta.url));
  const compiled = feature.includes(`${path.sep}src${path.sep}`)
    ? path.resolve(feature, "../../../../dist/server/features/file-previews/image-input")
    : feature;
  return path
    .join(compiled, "native/windows/ImageInputFiles.exe")
    .replace(/([\\/])app\.asar([\\/])/i, "$1app.asar.unpacked$2");
}

function assertUnlinkedFilePath(file: string): void {
  let current = file;
  while (current !== path.dirname(current)) {
    try {
      if (fs.lstatSync(current).isSymbolicLink()) stagingUnavailable();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    current = path.dirname(current);
  }
}

/** Windows private ACL and exact-process recovery implementation. No ambient root. */
export class WindowsImageStagingFiles implements ImageStagingFileStore {
  private readonly owner = `owner-${randomUUID().replaceAll("-", "")}`;
  private readonly requests = new Set<WindowsStagedRequest>();
  private ready = false;

  constructor(private readonly options: { rootDirectory?: string; helper?: string } = {}) {}

  async initialize(): Promise<void> {
    if (this.ready) return;
    this.invoke("initialize");
    this.ready = true;
  }

  createRequest(): StagedImageRequest {
    if (!this.ready) stagingUnavailable();
    const name = `request-${randomUUID().replaceAll("-", "")}`;
    this.invoke("create-request", name);
    const request = new WindowsStagedRequest(
      path.join(this.options.rootDirectory!, this.owner, name),
      () => this.invoke("verify-request", name),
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

  private invoke(operation: string, request?: string): void {
    if (process.platform !== "win32" || process.arch !== "x64" || !this.options.rootDirectory)
      stagingUnavailable();
    const executable = this.options.helper ?? helperPath();
    assertUnlinkedFilePath(executable);
    if (!fs.existsSync(executable)) stagingUnavailable();
    const result = spawnSync(
      executable,
      [
        operation,
        path.resolve(this.options.rootDirectory),
        this.owner,
        String(process.pid),
        ...(request ? [request] : []),
      ],
      {
        windowsHide: true,
        timeout: 10_000,
        maxBuffer: 4096,
        encoding: "utf8",
        env: { SystemRoot: process.env.SystemRoot },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    if (result.status !== 0 || result.stdout !== "IMAGE_INPUT_FILES_OK\n" || result.stderr)
      stagingUnavailable();
  }
}

class WindowsStagedRequest implements StagedImageRequest {
  private readonly files = new Map<string, string>();
  private closed = false;
  private removed = false;

  constructor(
    private readonly directory: string,
    private readonly verify: () => void,
    private readonly remove: () => void,
  ) {}

  materialize(image: { data: string; mimeType: string }): { path: string } {
    if (this.closed) stagingUnavailable();
    try {
      preflightImages([image]);
      const bytes = Buffer.from(image.data, "base64");
      const hash = createHash("sha256").update(bytes).digest("hex");
      const name = `${hash}.${imageFileExtension(image.mimeType)}`;
      const final = path.join(this.directory, name);
      this.verify();
      if (!this.files.has(name)) this.writeAtomically(final, bytes);
      // Verify original bytes even when an identical image reuses this request's file.
      const stat = fs.lstatSync(final);
      if (
        !stat.isFile() ||
        stat.nlink !== 1 ||
        stat.size !== bytes.length ||
        !fs.readFileSync(final).equals(bytes)
      )
        stagingUnavailable();
      this.verify();
      this.files.set(name, final);
      return { path: final };
    } catch {
      stagingUnavailable();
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

  private writeAtomically(final: string, bytes: Buffer): void {
    const temporary = `${final}.part`;
    assertUnlinkedFilePath(temporary);
    const descriptor = fs.openSync(temporary, "wx", 0o600);
    try {
      fs.writeFileSync(descriptor, bytes);
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    assertUnlinkedFilePath(final);
    if (fs.existsSync(final)) stagingUnavailable();
    fs.renameSync(temporary, final);
  }
}
