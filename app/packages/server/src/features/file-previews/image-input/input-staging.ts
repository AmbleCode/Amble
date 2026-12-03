import type {
  AgentImageInputFiles,
  AgentPromptInput,
} from "../../../server/agent/agent-sdk-types.js";
import { ImageInputError } from "./errors.js";
import { preflightImages } from "./preflight.js";
import { DarwinImageStagingFiles } from "./darwin-staging-files.js";
import {
  unsupportedImageStagingFiles,
  WindowsImageStagingFiles,
  type ImageStagingFileStore,
  type StagedImageRequest,
} from "./staging-files.js";

/**
 * Which private-staging implementation a host may use. The macOS implementation is
 * activated only on darwin; Windows keeps its own; everything else stays unsupported
 * rather than reaching for another platform's helper.
 */
export function selectImageStagingPlatform(
  platform: NodeJS.Platform,
): "darwin" | "windows" | "unsupported" {
  if (platform === "darwin") return "darwin";
  if (platform === "win32") return "windows";
  return "unsupported";
}

function createPlatformImageStagingFiles(rootDirectory?: string): ImageStagingFileStore {
  switch (selectImageStagingPlatform(process.platform)) {
    case "darwin":
      return new DarwinImageStagingFiles({ rootDirectory });
    case "windows":
      return new WindowsImageStagingFiles({ rootDirectory });
    default:
      return unsupportedImageStagingFiles;
  }
}

export interface ImageInputLease extends AgentImageInputFiles {
  readonly admission?: "preparing" | "dispatched" | "accepted" | "denied" | "legacy-admitted";
  readonly dispatchedTurnId?: string;
  /** Provider admission succeeded; delivery loss no longer owns the running turn. */
  admit(): void;
  /** Idempotent on success; a failed cleanup remains owned and can be retried. */
  dispose(): void;
}

export interface ImageInputLeaseOptions {
  signal?: AbortSignal;
  ownershipSignal?: AbortSignal;
  assertCanRun?: () => void;
}

export interface ImageInputStagingOwner {
  open(prompt: AgentPromptInput, options?: ImageInputLeaseOptions): ImageInputLease;
  dispose(): void;
}

/** Input lifetime only. Never issues consent, validation or retry receipts. */
export class InputImageStaging implements ImageInputStagingOwner {
  private readonly files: ImageStagingFileStore;
  private readonly leases = new Set<InputLease>();
  private readonly failedCleanup = new Set<InputLease>();
  private closed = false;

  constructor(
    private readonly options: {
      rootDirectory?: string;
      files?: ImageStagingFileStore;
      onCleanupError?: (error: ImageInputError) => void;
    } = {},
  ) {
    this.files = options.files ?? createPlatformImageStagingFiles(options.rootDirectory);
  }

  async initialize(): Promise<void> {
    await this.files.initialize();
  }

  open(prompt: AgentPromptInput, options: ImageInputLeaseOptions = {}): ImageInputLease {
    if (this.closed) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    this.retryCleanup();
    const images =
      typeof prompt === "string" ? [] : prompt.filter((block) => block.type === "image");
    preflightImages(images);
    const lease = new InputLease(images, options, () => this.files.createRequest(), {
      removed: () => {
        this.leases.delete(lease);
        this.failedCleanup.delete(lease);
      },
      failed: () => {
        this.failedCleanup.add(lease);
        this.options.onCleanupError?.(new ImageInputError("IMAGE_ATTACHMENT_CLEANUP_FAILED"));
      },
    });
    this.leases.add(lease);
    try {
      lease.assertActive();
    } catch (error) {
      lease.dispose();
      throw error;
    }
    return lease;
  }

  dispose(): void {
    this.closed = true;
    let failed = false;
    for (const lease of this.leases) {
      try {
        lease.dispose();
      } catch {
        failed = true;
      }
    }
    if (failed) throw new ImageInputError("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    this.files.dispose();
  }

  private retryCleanup(): void {
    for (const lease of this.failedCleanup) lease.dispose();
  }
}

class InputLease implements ImageInputLease {
  private readonly images: ReadonlyMap<string, ReadonlySet<string>>;
  private request: StagedImageRequest | null = null;
  private closed = false;
  private state: NonNullable<ImageInputLease["admission"]> = "preparing";
  private writtenTurnId: string | undefined;

  get admission(): NonNullable<ImageInputLease["admission"]> {
    return this.state;
  }

  get dispatchedTurnId(): string | undefined {
    return this.writtenTurnId;
  }

  readonly finalWrite: NonNullable<AgentImageInputFiles["finalWrite"]> = {
    write: (turnId, write) => {
      this.assertActive();
      if (this.state !== "preparing" || !turnId)
        throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
      // This callback is the synchronous, guarded irreversible write itself.
      // A throw may follow a partial write; it remains unknown, never unsent.
      this.writtenTurnId = turnId;
      this.state = "dispatched";
      this.options.signal?.removeEventListener("abort", this.cancel);
      write();
    },
    acknowledge: () => {
      if (this.state !== "dispatched") throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
      // Evidence only: a revoked/closed lease stays closed and grants no reads.
      this.state = "accepted";
    },
    reject: () => {
      if (this.state === "accepted") throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
      this.state = "denied";
    },
    isDispatched: () => this.state === "dispatched",
  };

  private readonly cancel = (): void => {
    // Abort listeners cannot surface an exception to a request that already settled.
    // The owner retains a failed cleanup and reports its fixed diagnostic instead.
    try {
      this.dispose();
    } catch {
      /* retained by failed() for checked retry */
    }
  };

  constructor(
    images: ReadonlyArray<{ data: string; mimeType: string }>,
    private readonly options: ImageInputLeaseOptions,
    private readonly createRequest: () => StagedImageRequest,
    private readonly owner: { removed: () => void; failed: () => void },
  ) {
    const captured = new Map<string, Set<string>>();
    for (const image of images) {
      const data = captured.get(image.mimeType) ?? new Set<string>();
      data.add(image.data);
      captured.set(image.mimeType, data);
    }
    this.images = captured;
    options.signal?.addEventListener("abort", this.cancel, { once: true });
    options.ownershipSignal?.addEventListener("abort", this.cancel, { once: true });
  }

  assertActive(): void {
    if (
      this.closed ||
      this.options.ownershipSignal?.aborted ||
      this.state === "denied" ||
      (this.state === "preparing" && this.options.signal?.aborted)
    ) {
      this.cancel();
      throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    }
    this.options.assertCanRun?.();
  }

  materialize(image: { data: string; mimeType: string }): { path: string } {
    this.assertActive();
    if (!this.images.get(image.mimeType)?.has(image.data))
      throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
    this.request ??= this.createRequest();
    const result = this.request.materialize(image);
    this.assertActive();
    return result;
  }

  admit(): void {
    this.assertActive();
    this.state = "legacy-admitted";
    this.options.signal?.removeEventListener("abort", this.cancel);
  }

  dispose(): void {
    this.closed = true;
    this.options.signal?.removeEventListener("abort", this.cancel);
    this.options.ownershipSignal?.removeEventListener("abort", this.cancel);
    try {
      this.request?.dispose();
      this.owner.removed();
    } catch {
      this.owner.failed();
      throw new ImageInputError("IMAGE_ATTACHMENT_CLEANUP_FAILED");
    }
  }
}
