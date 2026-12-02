export interface AppSize {
  width: number;
  height: number;
}

export type AppSizeRequest = ({ kind: "resize" } & AppSize) | { kind: "restore" };
export type AppSizeResult = ({ status: "applied" } & AppSize) | { status: "denied"; code: string };
export type ApplyAppSize = (request: AppSizeRequest) => Promise<AppSizeResult>;

export const APP_SIZE_MIN = 160;
export const APP_SIZE_MAX = 7680;

export const APP_SIZE_OPTIONS = [
  { value: "360p", label: "360p" },
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p" },
  { value: "4k", label: "4K" },
  { value: "safe", label: "Safe Area" },
  { value: "full", label: "Full" },
  { value: "custom", label: "Custom" },
] as const;

export type AppSizeOption = (typeof APP_SIZE_OPTIONS)[number]["value"];
export interface AppSizeDraft {
  width: string;
  height: string;
}

const PRESET_SIZES: Record<"360p" | "720p" | "1080p" | "4k", AppSize> = {
  "360p": { width: 640, height: 360 },
  "720p": { width: 1280, height: 720 },
  "1080p": { width: 1920, height: 1080 },
  "4k": { width: 3840, height: 2160 },
};

const DIMENSION_ERROR = `Use a whole number from ${APP_SIZE_MIN} to ${APP_SIZE_MAX}`;

interface AppSizeInputs {
  safeSize: AppSize;
  fullSize: AppSize;
  disabledReason?: string;
}

export interface AppSizeResolution {
  size: AppSize | null;
  widthError: string | null;
  heightError: string | null;
  unavailableReason: string | null;
}

function validDimension(value: number): boolean {
  return Number.isInteger(value) && value >= APP_SIZE_MIN && value <= APP_SIZE_MAX;
}

function parseDimension(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return validDimension(parsed) ? parsed : null;
}

/** Client layout measurements may have fractional logical pixels; the host takes integers. */
function roundedSize(size: AppSize): AppSize | null {
  const width = Math.round(size.width);
  const height = Math.round(size.height);
  return validDimension(width) && validDimension(height) ? { width, height } : null;
}

export function resolveAppSize(
  option: AppSizeOption,
  inputs: Pick<AppSizeInputs, "safeSize" | "fullSize">,
  draft: AppSizeDraft,
): AppSizeResolution {
  if (option === "custom") {
    const width = parseDimension(draft.width);
    const height = parseDimension(draft.height);
    return {
      size: width !== null && height !== null ? { width, height } : null,
      widthError: width === null ? DIMENSION_ERROR : null,
      heightError: height === null ? DIMENSION_ERROR : null,
      unavailableReason: null,
    };
  }

  let size: AppSize | null;
  if (option === "safe" || option === "full") {
    size = roundedSize(option === "safe" ? inputs.safeSize : inputs.fullSize);
  } else {
    const preset = PRESET_SIZES[option];
    size =
      inputs.safeSize.height > inputs.safeSize.width
        ? { width: preset.height, height: preset.width }
        : preset;
  }
  return {
    size,
    widthError: null,
    heightError: null,
    unavailableReason: size
      ? null
      : "This screen size is unavailable. Choose a preset or enter a custom size.",
  };
}

/** Never display provider errors, paths, or unknown diagnostic text from the host. */
export function appSizeFailureMessage(code: string): string {
  switch (code) {
    case "STREAM_RESIZE_UNSUPPORTED":
      return "This app or computer does not support changing the app size.";
    case "STREAM_RESIZE_BUSY":
      return "Another view or size request is using this app. Wait or close the other view, then reconnect and try again.";
    case "STREAM_RESIZE_CHANGED":
      return "The app window changed on the computer. Reconnect to the app, then try again.";
    case "STREAM_INPUT_DENIED":
      return "Unlock the computer and check that this view has control access, then try again.";
    case "STREAM_REVOKED":
      return "This app session ended. Reconnect to the app, then try again.";
    case "STREAM_UNAVAILABLE":
      return "This app is unavailable. Reconnect to the app, then try again.";
    case "STREAM_RESIZE_FAILED":
    default:
      return "The computer could not confirm the app size. Try again.";
  }
}

export interface AppSizeFormState extends AppSizeResolution {
  option: AppSizeOption;
  draft: AppSizeDraft;
  disabledReason?: string;
  pending: AppSizeRequest["kind"] | null;
  error: string | null;
  confirmedSize: AppSize | null;
  confirmedKind: AppSizeRequest["kind"] | null;
  canApply: boolean;
  canRestore: boolean;
}

/**
 * One instance belongs to one source/session. Hiding the sheet retains this model;
 * changing its scope or unmounting closes it and invalidates outstanding requests.
 */
export function openAppSizeForm(initialInputs: AppSizeInputs) {
  let inputs = initialInputs;
  let closed = false;
  let operation = 0;
  const listeners = new Set<() => void>();
  const initialSize = roundedSize(initialInputs.safeSize);
  let state: AppSizeFormState = derive({
    option: "safe",
    draft: {
      width: initialSize ? String(initialSize.width) : "",
      height: initialSize ? String(initialSize.height) : "",
    },
    pending: null,
    error: null,
    confirmedSize: null,
    confirmedKind: null,
  });

  function derive(
    next: Pick<
      AppSizeFormState,
      "option" | "draft" | "pending" | "error" | "confirmedSize" | "confirmedKind"
    >,
  ): AppSizeFormState {
    const resolution = resolveAppSize(next.option, inputs, next.draft);
    const allowed = !inputs.disabledReason && !next.pending;
    return {
      ...next,
      ...resolution,
      disabledReason: inputs.disabledReason,
      canApply: allowed && resolution.size !== null,
      canRestore: allowed,
    };
  }

  function publish(next: typeof state) {
    if (closed) return;
    state = next;
    for (const listener of listeners) listener();
  }

  async function submit(kind: AppSizeRequest["kind"], apply: ApplyAppSize): Promise<void> {
    if (closed || state.pending || inputs.disabledReason) return;
    // Resolve from the current raw edits, never a cached last-valid size.
    const size = resolveAppSize(state.option, inputs, state.draft).size;
    if (kind === "resize" && !size) return;
    const request: AppSizeRequest = kind === "resize" ? { kind, ...size! } : { kind };
    const ticket = ++operation;
    publish(derive({ ...state, pending: kind, error: null }));
    try {
      const result = await apply(request);
      if (closed || ticket !== operation) return;
      if (result.status === "denied") {
        publish(derive({ ...state, pending: null, error: appSizeFailureMessage(result.code) }));
        return;
      }
      if (
        !Number.isInteger(result.width) ||
        !Number.isInteger(result.height) ||
        result.width <= 0 ||
        result.height <= 0
      ) {
        publish(
          derive({ ...state, pending: null, error: appSizeFailureMessage("STREAM_RESIZE_FAILED") }),
        );
        return;
      }
      publish(
        derive({
          ...state,
          pending: null,
          error: null,
          confirmedSize: { width: result.width, height: result.height },
          confirmedKind: kind,
        }),
      );
    } catch {
      if (closed || ticket !== operation) return;
      publish(
        derive({ ...state, pending: null, error: appSizeFailureMessage("STREAM_RESIZE_FAILED") }),
      );
    }
  }

  return {
    getState: () => state,
    attach() {
      // React may replay a mount effect while retaining its model. Reattach the
      // same draft, but never revive a request invalidated by the prior cleanup.
      closed = false;
      if (state.pending) publish(derive({ ...state, pending: null }));
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    applyInputs(next: AppSizeInputs) {
      if (closed) return;
      if (
        inputs.safeSize.width === next.safeSize.width &&
        inputs.safeSize.height === next.safeSize.height &&
        inputs.fullSize.width === next.fullSize.width &&
        inputs.fullSize.height === next.fullSize.height &&
        inputs.disabledReason === next.disabledReason
      )
        return;
      inputs = next;
      // Permission loss must also suppress a late confirmation of the former session.
      if (next.disabledReason) operation += 1;
      publish(derive({ ...state, pending: next.disabledReason ? null : state.pending }));
    },
    select(option: AppSizeOption) {
      if (closed || state.pending) return;
      publish(derive({ ...state, option, error: null }));
    },
    setDimension(dimension: keyof AppSizeDraft, value: string) {
      if (closed || state.pending) return;
      publish(derive({ ...state, draft: { ...state.draft, [dimension]: value }, error: null }));
    },
    submit,
    close() {
      closed = true;
      operation += 1;
      listeners.clear();
    },
  };
}
