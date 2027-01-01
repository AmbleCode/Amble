import type { AgentPromptInput } from "../../../server/agent/agent-sdk-types.js";
import { ImageInputError } from "./errors.js";
import type { InputImage } from "./preflight.js";

/** An extra check a composition may add. The host installs none, as in Paseo. */
export interface ImageDecodeWorker {
  validate(images: readonly InputImage[], signal: AbortSignal): Promise<void>;
}

export interface ImageValidationOptions {
  signal?: AbortSignal;
  assertCanRun?: () => void;
}
export interface ImagePromptValidator {
  validate(prompt: AgentPromptInput, options?: ImageValidationOptions): Promise<AgentPromptInput>;
  dispose(): void;
}

export function hasPromptImages(
  prompt: AgentPromptInput | undefined,
): prompt is Exclude<AgentPromptInput, string> {
  return Array.isArray(prompt) && prompt.some((block) => block.type === "image");
}

/**
 * Freezes the prompt's bytes and rechecks authority before provider dispatch. It does not decode or
 * reject pictures: resizing and size limits belong to `preprocessImages`, and the provider judges
 * the bytes. This receipt concerns bytes only, never consent or authority.
 */
export class HostImageValidator implements ImagePromptValidator {
  private readonly lifetime = new AbortController();
  private readonly validated = new WeakSet<AgentPromptInput & object>();

  constructor(private readonly worker?: ImageDecodeWorker) {}

  async validate(
    prompt: AgentPromptInput,
    options: ImageValidationOptions = {},
  ): Promise<AgentPromptInput> {
    options.assertCanRun?.();
    if (!hasPromptImages(prompt)) return prompt;
    const signal = options.signal
      ? AbortSignal.any([this.lifetime.signal, options.signal])
      : this.lifetime.signal;
    if (signal.aborted) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    // Only this owner creates these frozen arrays and image blocks. A create's
    // immediate dispatch can reuse the exact validated bytes while rechecking auth.
    if (this.validated.has(prompt)) return prompt;
    const images: InputImage[] = [];
    const snapshot = prompt.map((block) => {
      const copy = { ...block };
      if (copy.type === "image") {
        images.push({ data: copy.data, mimeType: copy.mimeType });
      }
      Object.freeze(copy);
      return copy;
    });
    Object.freeze(snapshot);
    await this.worker?.validate(images, signal);
    if (signal.aborted) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    options.assertCanRun?.();
    this.validated.add(snapshot);
    return snapshot;
  }

  dispose(): void {
    this.lifetime.abort();
  }
}
