import {
  TemporaryContainerImageSchema,
  TemporaryContainerNameSchema,
  type TemporaryContainerRuntimeStatus,
  type TemporaryContainerStatus,
} from "@getpaseo/protocol/temporary-containers";

export interface TemporaryContainersClient {
  listTemporaryContainers(): Promise<{
    runtime: TemporaryContainerRuntimeStatus;
    containers: TemporaryContainerStatus[];
    diagnostic?: { code: string; message: string };
  }>;
  createTemporaryContainer(input: {
    image: string;
    name?: string;
    ttlMinutes: number;
  }): Promise<{ container: TemporaryContainerStatus }>;
  removeTemporaryContainer(input: {
    containerId: string;
  }): Promise<{ containerId: string; removed: boolean }>;
}

export type TemporaryContainersErrorCode = "load" | "create" | "remove" | "unavailable";
export type TemporaryContainerField = "image" | "name";
export type TemporaryContainerFieldError = "required" | "invalid";

export type TemporaryContainersPhase = "idle" | "loading" | "ready" | "failed";

export interface TemporaryContainersState {
  phase: TemporaryContainersPhase;
  runtime: TemporaryContainerRuntimeStatus | null;
  containers: TemporaryContainerStatus[];
  image: string;
  name: string;
  /** Bumped when the owning host changes or the name clears, so fields resync. */
  formResetKey: number;
  ttlMinutes: number;
  isCreating: boolean;
  removingContainerId: string | null;
  fieldErrors: Partial<Record<TemporaryContainerField, TemporaryContainerFieldError>>;
  error: TemporaryContainersErrorCode | null;
}

export const TEMPORARY_CONTAINER_TTL_OPTIONS = [15, 60, 240, 1440] as const;
export const TEMPORARY_CONTAINER_DEFAULT_TTL_MINUTES = 60;
export const TEMPORARY_CONTAINER_DEFAULT_IMAGE = "alpine:latest";

function createInitialState(formResetKey: number): TemporaryContainersState {
  return {
    phase: "idle",
    runtime: null,
    containers: [],
    image: TEMPORARY_CONTAINER_DEFAULT_IMAGE,
    name: "",
    formResetKey,
    ttlMinutes: TEMPORARY_CONTAINER_DEFAULT_TTL_MINUTES,
    isCreating: false,
    removingContainerId: null,
    fieldErrors: {},
    error: null,
  };
}

function validateImage(image: string): TemporaryContainerFieldError | null {
  if (image.trim().length === 0) return "required";
  return TemporaryContainerImageSchema.safeParse(image.trim()).success ? null : "invalid";
}

function validateName(name: string): TemporaryContainerFieldError | null {
  if (name.trim().length === 0) return null;
  return TemporaryContainerNameSchema.safeParse(name.trim()).success ? null : "invalid";
}

export function createTemporaryContainersModel() {
  let state = createInitialState(0);
  let client: TemporaryContainersClient | null = null;
  let attempt = 0;
  let formResetKey = 0;
  const listeners = new Set<() => void>();

  function update(patch: Partial<TemporaryContainersState>) {
    state = { ...state, ...patch };
    listeners.forEach((notify) => notify());
  }

  function isBusy(): boolean {
    return state.isCreating || state.removingContainerId !== null;
  }

  async function refresh(): Promise<void> {
    if (!client) {
      update({ phase: "failed", error: "load" });
      return;
    }
    const current = ++attempt;
    update({ phase: "loading", error: null });
    try {
      const result = await client.listTemporaryContainers();
      if (current !== attempt) return;
      update({
        phase: "ready",
        runtime: result.runtime,
        containers: [...result.containers],
        error: null,
      });
    } catch {
      if (current !== attempt) return;
      update({ phase: "failed", error: "load" });
    }
  }

  async function create(): Promise<void> {
    if (isBusy()) return;
    const image = state.image.trim();
    const name = state.name.trim();
    const fieldErrors: TemporaryContainersState["fieldErrors"] = {};
    const imageError = validateImage(image);
    if (imageError) fieldErrors.image = imageError;
    const nameError = validateName(name);
    if (nameError) fieldErrors.name = nameError;
    if (imageError || nameError) {
      update({ fieldErrors, error: null });
      return;
    }
    if (state.runtime && !state.runtime.available) {
      update({ error: "unavailable" });
      return;
    }
    if (!client) {
      update({ error: "load" });
      return;
    }
    const current = ++attempt;
    update({ isCreating: true, error: null, fieldErrors: {} });
    try {
      await client.createTemporaryContainer({
        image,
        ...(name.length > 0 ? { name } : {}),
        ttlMinutes: state.ttlMinutes,
      });
      if (current !== attempt) return;
      formResetKey += 1;
      update({ isCreating: false, name: "", formResetKey });
      await refresh();
    } catch {
      if (current !== attempt) return;
      update({ isCreating: false, error: "create" });
    }
  }

  async function remove(containerId: string): Promise<void> {
    if (isBusy() || !client) return;
    const current = ++attempt;
    update({ removingContainerId: containerId, error: null });
    try {
      await client.removeTemporaryContainer({ containerId });
      if (current !== attempt) return;
      update({
        removingContainerId: null,
        containers: state.containers.filter((container) => container.id !== containerId),
      });
    } catch {
      if (current !== attempt) return;
      update({ removingContainerId: null, error: "remove" });
    }
  }

  return {
    getState: () => state,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    connect(next: TemporaryContainersClient | null) {
      client = next;
      attempt++;
      formResetKey += 1;
      update(createInitialState(formResetKey));
    },
    setImage(image: string) {
      const fieldErrors = { ...state.fieldErrors };
      delete fieldErrors.image;
      update({ image, fieldErrors });
    },
    setName(name: string) {
      const fieldErrors = { ...state.fieldErrors };
      delete fieldErrors.name;
      update({ name, fieldErrors });
    },
    setTtlMinutes(ttlMinutes: number) {
      update({ ttlMinutes });
    },
    refresh,
    create,
    remove,
  };
}

export type TemporaryContainersModel = ReturnType<typeof createTemporaryContainersModel>;
