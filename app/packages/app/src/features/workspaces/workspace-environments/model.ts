import {
  EnvironmentRecipeFileSchema,
  type EnvironmentAction,
  type EnvironmentConnectTarget,
  type EnvironmentData,
  type EnvironmentErrorCode,
  type EnvironmentReview,
  type EnvironmentScope,
  type EnvironmentSnapshot,
  type WorkspaceEnvironmentsRequest,
} from "@getpaseo/protocol/workspace-environments";

export interface WorkspaceEnvironmentClient {
  request(
    scope: EnvironmentScope,
    command: WorkspaceEnvironmentsRequest["command"],
  ): Promise<EnvironmentData>;
}
type LoadState =
  | { status: "loading"; snapshot: EnvironmentSnapshot | null }
  | { status: "loaded"; snapshot: EnvironmentSnapshot }
  | { status: "failed"; snapshot: EnvironmentSnapshot | null };
export interface EnvironmentPanelState {
  load: LoadState;
  connected: boolean;
  pending: string | null;
  draft: { text: string; baseHash: string | null; dirty: boolean; error: string | null };
  review: EnvironmentReview | null;
  error: { code: EnvironmentErrorCode; message: string } | null;
  uncertainDelivery: { reviewId: string; operationId: string } | null;
}
const DEFAULT_DRAFT = JSON.stringify({ version: 1, recipes: [] }, null, 2);
const errorMessages: Partial<Record<EnvironmentErrorCode, string>> = {
  ENVIRONMENT_DENIED: "Access to this environment was denied.",
  ENVIRONMENT_CONFLICT:
    "The recipe or runtime changed. Refresh and review again. Your draft is preserved.",
  ENVIRONMENT_REVIEW_EXPIRED: "The review expired. Review the action again.",
  ENVIRONMENT_BUSY: "An environment action is still running. Refresh or cancel it first.",
  ENVIRONMENT_STORAGE: "Environment state could not be saved. Check host storage.",
  ENVIRONMENT_CONNECTION_FAILED:
    "The connection could not be opened. Check its saved connection and try again.",
};

/** Retain one model per host/project/workspace with the workspace draft owner. No owned polling. */
export class WorkspaceEnvironmentsModel {
  private state: EnvironmentPanelState = {
    load: { status: "loading", snapshot: null },
    connected: true,
    pending: null,
    draft: { text: DEFAULT_DRAFT, baseHash: null, dirty: false, error: null },
    review: null,
    error: null,
    uncertainDelivery: null,
  };
  private listeners = new Set<() => void>();
  private generation = 0;
  private alive = true;
  private active = true;
  readonly scope: EnvironmentScope;

  constructor(
    private readonly options: {
      scope: EnvironmentScope;
      client: WorkspaceEnvironmentClient;
      openConnection(target: EnvironmentConnectTarget): void | Promise<void>;
      operationId?: () => string;
    },
  ) {
    this.scope = Object.freeze({ ...options.scope });
  }

  getSnapshot = (): EnvironmentPanelState => this.state;
  /** Rebind retained UI models to the current host runtime generation and mounted connection owner. */
  bindPorts = (ports: {
    client: WorkspaceEnvironmentClient;
    openConnection(target: EnvironmentConnectTarget): void | Promise<void>;
    operationId?: () => string;
  }): void => {
    this.options.client = ports.client;
    this.options.openConnection = ports.openConnection;
    this.options.operationId = ports.operationId;
  };
  detachPorts = (): void => {
    ++this.generation;
    this.active = false;
    this.options.client = {
      request: async () => {
        throw { code: "ENVIRONMENT_DISPOSED" };
      },
    };
    this.options.openConnection = () => {
      throw { code: "ENVIRONMENT_DISPOSED" };
    };
    this.options.operationId = undefined;
    this.set({ pending: null, review: null });
  };
  revokeAccess = (): void => {
    this.detachPorts();
    this.set({
      connected: false,
      load: { status: "failed", snapshot: null },
      error: { code: "ENVIRONMENT_DENIED", message: "Access to this environment was revoked." },
    });
  };
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private set(patch: Partial<EnvironmentPanelState>) {
    if (!this.alive) return;
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  private error(error: unknown) {
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string" &&
      Object.hasOwn(errorMessages, error.code)
        ? (error.code as EnvironmentErrorCode)
        : "ENVIRONMENT_UNKNOWN";
    // Never display arbitrary transport errors, recipe output, credentials or host paths.
    return {
      code,
      message:
        errorMessages[code] ??
        "The result could not be confirmed. Refresh to check the host before trying again.",
    };
  }
  private async request(
    command: WorkspaceEnvironmentsRequest["command"],
    accept: (data: EnvironmentData) => void,
  ): Promise<boolean> {
    if (!this.alive || !this.active || !this.state.connected || this.state.pending) return false;
    const generation = ++this.generation;
    this.set({ pending: command.kind, error: null });
    try {
      const data = await this.options.client.request(this.scope, command);
      if (!this.alive || generation !== this.generation) return false;
      accept(data);
      return true;
    } catch (error) {
      if (this.alive && generation === this.generation) this.set({ error: this.error(error) });
      return false;
    } finally {
      if (this.alive && generation === this.generation) this.set({ pending: null });
    }
  }
  private acceptSnapshot(data: EnvironmentData) {
    if (data.kind !== "snapshot") throw new Error("Unexpected environment response");
    const draft = this.state.draft;
    this.set({
      load: { status: "loaded", snapshot: data },
      review: null,
      draft: draft.dirty
        ? draft
        : { text: data.contents, baseHash: data.catalogHash, dirty: false, error: null },
      uncertainDelivery: data.runtime ? null : this.state.uncertainDelivery,
    });
  }
  refresh = async (): Promise<void> => {
    if (!this.alive || !this.active || !this.state.connected || this.state.pending) return;
    // request claims its generation synchronously. Its obsolete false result
    // must not mark a newer foreground refresh's successful snapshot failed.
    const requestGeneration = this.generation + 1;
    const ok = await this.request({ kind: "list" }, (data) => this.acceptSnapshot(data));
    if (
      !ok &&
      requestGeneration === this.generation &&
      this.alive &&
      this.state.connected &&
      !this.state.pending
    )
      this.set({ load: { status: "failed", snapshot: this.state.load.snapshot } });
  };
  setDraft = (text: string): void => {
    this.set({ draft: { ...this.state.draft, text, dirty: true, error: null }, review: null });
  };
  /** Caller uses the existing confirmation dialog before discarding a dirty draft. */
  reloadDraft = (): void => {
    if (!this.alive || !this.active) return;
    const snapshot = this.state.load.snapshot;
    if (snapshot)
      this.set({
        draft: {
          text: snapshot.contents,
          baseHash: snapshot.catalogHash,
          dirty: false,
          error: null,
        },
        review: null,
      });
  };
  save = async (): Promise<void> => {
    const draft = this.state.draft;
    try {
      EnvironmentRecipeFileSchema.parse(JSON.parse(draft.text));
    } catch {
      this.set({
        draft: {
          ...draft,
          error:
            "Enter valid recipe JSON with unique IDs, create and destroy commands, and paired suspend/resume commands.",
        },
      });
      return;
    }
    if (!draft.baseHash) return;
    await this.request(
      { kind: "save", expectedHash: draft.baseHash, contents: draft.text },
      (data) => {
        // An edit typed while the save was in flight belongs to the user and must survive.
        if (this.state.draft.text === draft.text) this.set({ draft: { ...draft, dirty: false } });
        this.acceptSnapshot(data);
      },
    );
  };
  review = async (action: EnvironmentAction, recipeId?: string): Promise<void> => {
    if (this.state.uncertainDelivery) {
      this.set({
        error: {
          code: "ENVIRONMENT_UNKNOWN",
          message:
            "Command delivery is unconfirmed. Refresh the host state before reviewing another action.",
        },
      });
      return;
    }
    if (this.state.draft.dirty) {
      this.set({
        error: {
          code: "ENVIRONMENT_CONFLICT",
          message: "Save or reload the recipe draft before reviewing a command.",
        },
      });
      return;
    }
    await this.request({ kind: "review", action, ...(recipeId ? { recipeId } : {}) }, (data) => {
      if (data.kind !== "review") throw new Error("Unexpected environment response");
      this.set({ review: data.review });
    });
  };
  closeReview = (): void => this.set({ review: null });
  execute = async (expectedReviewId = this.state.review?.reviewId): Promise<void> => {
    if (!this.alive || !this.active || !this.state.connected || this.state.pending) return;
    const review = this.state.review;
    if (!review || review.reviewId !== expectedReviewId || this.state.draft.dirty) return;
    const delivery = this.state.uncertainDelivery ?? {
      reviewId: review.reviewId,
      operationId: this.options.operationId?.() ?? globalThis.crypto.randomUUID(),
    };
    this.set({ uncertainDelivery: delivery });
    const ok = await this.request({ kind: "execute", ...delivery }, (data) => {
      if (data.kind !== "runtime" || !this.state.load.snapshot)
        throw new Error("Unexpected environment response");
      this.set({
        load: {
          status: "loaded",
          snapshot: { ...this.state.load.snapshot, runtime: data.runtime },
        },
        review: null,
        uncertainDelivery: null,
      });
    });
    if (!ok) {
      const rejected = [
        "ENVIRONMENT_DENIED",
        "ENVIRONMENT_CONFLICT",
        "ENVIRONMENT_REVIEW_EXPIRED",
      ].includes(this.state.error?.code ?? "");
      this.set({ review: null, uncertainDelivery: rejected ? null : this.state.uncertainDelivery });
    }
  };
  /** Explicit retry of the SAME reviewed operation. Never creates a replacement operation ID. */
  retryDelivery = async (): Promise<void> => {
    const delivery = this.state.uncertainDelivery;
    if (!delivery || !this.alive || !this.active || !this.state.connected || this.state.pending)
      return;
    const ok = await this.request({ kind: "execute", ...delivery }, (data) => {
      if (data.kind !== "runtime" || !this.state.load.snapshot)
        throw new Error("Unexpected environment response");
      this.set({
        load: {
          status: "loaded",
          snapshot: { ...this.state.load.snapshot, runtime: data.runtime },
        },
        uncertainDelivery: null,
        review: null,
      });
    });
    if (
      !ok &&
      ["ENVIRONMENT_DENIED", "ENVIRONMENT_CONFLICT", "ENVIRONMENT_REVIEW_EXPIRED"].includes(
        this.state.error?.code ?? "",
      )
    )
      this.set({ uncertainDelivery: null });
  };
  cancel = async (): Promise<void> => {
    const operationId = this.state.load.snapshot?.runtime?.operationId;
    if (!operationId) return;
    await this.request({ kind: "cancel", operationId }, (data) => {
      if (data.kind !== "runtime" || !this.state.load.snapshot)
        throw new Error("Unexpected environment response");
      this.set({
        load: {
          status: "loaded",
          snapshot: { ...this.state.load.snapshot, runtime: data.runtime },
        },
        review: null,
      });
    });
  };
  connect = async (): Promise<void> => {
    let target: EnvironmentConnectTarget | undefined;
    await this.request({ kind: "connect" }, (data) => {
      if (data.kind !== "connection") throw new Error("Unexpected environment response");
      if (
        data.target.scope.projectId !== this.scope.projectId ||
        data.target.scope.workspaceId !== this.scope.workspaceId
      )
        throw new Error("Unexpected environment scope");
      target = data.target;
    });
    if (this.alive && this.active && this.state.connected && target) {
      try {
        await this.options.openConnection(target);
      } catch {
        this.set({ error: this.error({ code: "ENVIRONMENT_CONNECTION_FAILED" }) });
      }
    }
  };
  /** Host runtime owner calls this on disconnect/reconnect. Drafts remain in this model. */
  setConnected = (connected: boolean): void => {
    ++this.generation;
    this.set({ connected, pending: null, review: null });
    if (connected) void this.refresh();
  };
  /** Retained hidden panels must be inactive; discard late replies without discarding their draft. */
  setActive = (active: boolean): void => {
    this.active = active;
    ++this.generation;
    this.set({ pending: null, review: null });
    if (active && this.state.connected) void this.refresh();
  };
  /** Host composition updates connection/visibility together, issuing at most one foreground refresh. */
  setAvailability = (connected: boolean, active: boolean): void => {
    const changed = this.active !== active || this.state.connected !== connected;
    this.active = active;
    if (changed) {
      ++this.generation;
      this.set({ connected, pending: null, review: null });
    }
    if (active && connected && (changed || this.state.load.status === "loading"))
      void this.refresh();
  };
  dispose = (): void => {
    this.alive = false;
    ++this.generation;
    this.listeners.clear();
  };
}
