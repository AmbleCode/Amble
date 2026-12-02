import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { PUBLISH_MESSAGES, publishFailureMessage } from "./publish-errors";
import type {
  ReleaseInstallRecipe,
  ReleaseSourceChoice,
  StorePlatform,
  StoreProjectCodeConsent,
  StoreTarget,
  StoreReleaseInspectResponse,
} from "@getpaseo/protocol/store-submission";

export type { StorePlatform };
export type StoreInstallRecipeId = ReleaseInstallRecipe["recipeId"];

/**
 * Client-side publish targets. `web` is additive and gated by its
 * host capabilities; the protocol's `StoreTarget` stays the mobile form's closed enum.
 */
export type PublishTarget = StoreTarget | "web" | "local";
type PublishClient = Pick<
  DaemonClient,
  | "inspectStoreRelease"
  | "runStoreRelease"
  | "installStoreTool"
  | "saveStoreCredential"
  | "saveStoreAppIdentity"
  | "grantStoreProjectCodeConsent"
>;
type InspectPayload = StoreReleaseInspectResponse["payload"];
export interface AndroidReleaseChoice {
  track: "internal" | "alpha" | "beta" | "production";
  releaseStatus: "draft" | "completed";
}

function releaseChoiceMatches(
  requested: AndroidReleaseChoice,
  confirmed?: AndroidReleaseChoice,
): boolean {
  if (!confirmed) return requested.track === "internal" && requested.releaseStatus === "draft";
  return requested.track === confirmed.track && requested.releaseStatus === confirmed.releaseStatus;
}

export const PLAY_TRACK_LABELS: Record<AndroidReleaseChoice["track"], string> = {
  internal: "Internal testing",
  alpha: "Closed testing",
  beta: "Open testing",
  production: "Production",
};

export function canChoosePublishBranch(source: InspectPayload["source"] | undefined): boolean {
  return source?.githubConnected === true && new Set(source.branches).size > 1;
}
type Phase =
  | "source"
  | "checking"
  | "ready"
  | "blocked"
  | "running"
  | "done"
  | "failed"
  | "uncertain";
interface Choices {
  platform: StorePlatform;
  target: PublishTarget;
  sourceChoice: ReleaseSourceChoice;
  branch: string | null;
  published: boolean;
}
export interface SavedPublishSource {
  sourceChoice: ReleaseSourceChoice;
  branch: string | null;
}
interface Draft {
  identity: string;
  credential: string;
}
interface PublishState extends Choices {
  sourceLock?: "current-tree";
  reviewOpen: boolean;
  androidRelease: AndroidReleaseChoice;
  releaseOptionsSupported: boolean;
  publicReleaseAcknowledged: boolean;
  connected: boolean;
  phase: Phase;
  plan: InspectPayload | null;
  /** Owner consent for executable project configuration (ADR-0051). */
  projectCodeConsent: StoreProjectCodeConsent | null;
  message: string;
  operation: "install" | "credential" | "identity" | "consent" | null;
  operationMessage: string;
  drafts: Record<StorePlatform, Draft>;
}

// Session-only, bounded preferences. Credentials never enter this cache or disk storage.
const remembered = new Map<string, Choices>();

export function identityError(platform: StorePlatform, value: string): string {
  if (!value.trim()) return "";
  const pattern =
    platform === "android"
      ? /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/
      : /^[a-zA-Z0-9][a-zA-Z0-9-]*(\.[a-zA-Z0-9][a-zA-Z0-9-]*)+$/;
  return value.trim().length <= 200 && pattern.test(value.trim())
    ? ""
    : PUBLISH_MESSAGES.appIdInvalid;
}

export function credentialError(platform: StorePlatform, value: string): string {
  if (!value.trim()) return "";
  if (value.length > 20000) return PUBLISH_MESSAGES.keyTooLarge;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return PUBLISH_MESSAGES.keyIncomplete;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return PUBLISH_MESSAGES.keyNotObject;
  }
  const fields =
    platform === "android" ? ["client_email", "private_key"] : ["key_id", "issuer_id", "key"];
  const missing = fields.filter(
    (key) =>
      !(key in parsed) || typeof Reflect.get(parsed, key) !== "string" || !Reflect.get(parsed, key),
  );
  return missing.length ? PUBLISH_MESSAGES.keyNeeds.replace("{{fields}}", missing.join(", ")) : "";
}

export function createStorePublishModel({
  serverId,
  cwd,
  forceTarget,
  onSourceChange,
  sourceLock,
}: {
  serverId: string;
  cwd: string;
  forceTarget?: PublishTarget;
  onSourceChange?: (source: SavedPublishSource) => void;
  sourceLock?: "current-tree";
}) {
  const key = JSON.stringify([serverId, cwd]);
  const hasSessionChoice = remembered.has(key);
  const choices: Choices = {
    ...(remembered.get(key) ?? {
      platform: "android",
      target: "mobile",
      sourceChoice: "current-tree",
      branch: null,
      published: false,
    }),
    ...(forceTarget ? { target: forceTarget } : {}),
    ...(sourceLock ? { sourceChoice: sourceLock, branch: null } : {}),
  };
  let state: PublishState = {
    ...choices,
    ...(sourceLock ? { sourceLock } : {}),
    reviewOpen: false,
    androidRelease: { track: "internal", releaseStatus: "draft" },
    releaseOptionsSupported: false,
    publicReleaseAcknowledged: false,
    connected: false,
    phase: "source",
    plan: null,
    projectCodeConsent: null,
    message: "",
    operation: null,
    operationMessage: "",
    drafts: { android: { identity: "", credential: "" }, ios: { identity: "", credential: "" } },
  };
  let client: PublishClient | null = null;
  let staticInspectionSupported = true;
  let consentSupported = false;
  let visible = false;
  let openingChecked = false;
  let attempt = 0;
  let inspection: { attempt: number; inputKey: string; promise: Promise<void> } | null = null;
  let sourceTouched = false;
  const listeners = new Set<() => void>();
  function update(patch: Partial<PublishState>) {
    state = { ...state, ...patch };
    listeners.forEach((notify) => notify());
  }
  function remember() {
    if (sourceLock) return;
    const { platform, target, sourceChoice, branch, published } = state;
    remembered.delete(key);
    remembered.set(key, { platform, target, sourceChoice, branch, published });
    const oldest = remembered.keys().next().value;
    if (remembered.size > 50 && oldest) remembered.delete(oldest);
  }
  function locked() {
    return state.phase === "running" || state.operation !== null;
  }
  function input(inspecting = false) {
    return {
      cwd,
      platform: state.platform,
      sourceChoice: sourceLock ?? state.sourceChoice,
      ...(!sourceLock && state.sourceChoice === "branch" && state.branch
        ? { branch: state.branch }
        : {}),
      ...(state.platform === "android" &&
      (state.releaseOptionsSupported ||
        (inspecting &&
          (state.androidRelease.track !== "internal" ||
            state.androidRelease.releaseStatus !== "draft")))
        ? { androidRelease: state.androidRelease }
        : {}),
    };
  }
  /** Older hosts have no consent gate; visible opening keeps their previous behavior. */
  function defaultAllowProjectCode(): boolean {
    return visible && (!staticInspectionSupported || !consentSupported);
  }
  function check(allowProjectCode = defaultAllowProjectCode()): Promise<void> {
    if (locked()) return Promise.resolve();
    if (!client) {
      update({
        phase: "failed",
        message: PUBLISH_MESSAGES.connectFirst,
      });
      return Promise.resolve();
    }
    if (!staticInspectionSupported && !allowProjectCode) {
      attempt++;
      update({ phase: "blocked", plan: null, message: "" });
      return Promise.resolve();
    }
    const request = {
      ...input(true),
      ...(allowProjectCode ? { allowProjectCode: true as const } : {}),
    };
    const inputKey = JSON.stringify(request);
    if (inspection?.attempt === attempt && inspection.inputKey === inputKey)
      return inspection.promise;
    const current = ++attempt;
    const inspectingClient = client;
    update({
      phase: "checking",
      message: "",
      publicReleaseAcknowledged: false,
      ...(state.phase === "done" ? { reviewOpen: false } : {}),
    });
    const promise = (async () => {
      try {
        const plan = await inspectingClient.inspectStoreRelease(request);
        if (current !== attempt) return;
        const consent = plan.projectCodeConsent ?? null;
        update({
          projectCodeConsent: consent,
          releaseOptionsSupported: Boolean(plan.release),
        });
        // A stored consent for the same content lets a visible opening read it without
        // asking again. Hidden prefetch stays static because `visible` is false.
        if (!allowProjectCode && consent?.status === "granted" && visible && consentSupported) {
          void check(true);
          return;
        }
        const release = plan.release;
        if (state.platform === "android" && !releaseChoiceMatches(state.androidRelease, release)) {
          update({
            plan,
            phase: "failed",
            message: PUBLISH_MESSAGES.releaseUnconfirmed,
          });
          return;
        }
        if (state.sourceChoice === "branch" && !canChoosePublishBranch(plan.source)) {
          setChoices({ sourceChoice: "current-tree", branch: null });
          return;
        }
        const branchMissing = state.sourceChoice === "branch" && !state.branch;
        update({
          plan,
          phase: plan.status === "ready" && !branchMissing ? "ready" : "blocked",
        });
      } catch {
        if (current !== attempt) return;
        update({
          phase: "failed",
          message: PUBLISH_MESSAGES.checkFailed,
        });
      }
    })();
    inspection = { attempt: current, inputKey, promise };
    void promise.finally(() => {
      if (inspection?.attempt === current) inspection = null;
    });
    return promise;
  }
  function setChoices(patch: Partial<Choices>) {
    if (locked() || state.phase === "uncertain") return;
    if (Object.entries(patch).every(([choice, value]) => state[choice as keyof Choices] === value))
      return;
    const reinspects =
      patch.platform !== undefined ||
      patch.sourceChoice !== undefined ||
      patch.branch !== undefined;
    if (patch.sourceChoice !== undefined || patch.branch !== undefined) sourceTouched = true;
    if (!reinspects) {
      // Destination is presentation, not an inspection input. Keep the plan so the
      // other page renders at once, and refresh it in place behind that content.
      update({ ...patch });
      remember();
      if (state.target === "mobile" && state.phase !== "done" && state.phase !== "failed")
        void check();
      return;
    }
    attempt++;
    update({
      ...patch,
      phase: "source",
      plan: null,
      message: "",
      operationMessage: "",
      publicReleaseAcknowledged: false,
    });
    remember();
    if (!sourceLock && (patch.sourceChoice !== undefined || patch.branch !== undefined)) {
      onSourceChange?.({ sourceChoice: state.sourceChoice, branch: state.branch });
    }
    if (state.target === "mobile") void check();
  }
  function setDraft(field: keyof Draft, value: string) {
    update({
      drafts: {
        ...state.drafts,
        [state.platform]: { ...state.drafts[state.platform], [field]: value },
      },
    });
  }
  async function save(kind: "credential" | "identity", value: string) {
    if (!client || locked()) return;
    const invalid =
      kind === "identity"
        ? identityError(state.platform, value)
        : credentialError(state.platform, value);
    if (!value.trim() || invalid) return;
    const current = ++attempt;
    const platform = state.platform;
    update({ operation: kind, operationMessage: "" });
    try {
      const result =
        kind === "identity"
          ? await client.saveStoreAppIdentity({ cwd, platform, identifier: value.trim() })
          : await client.saveStoreCredential({ cwd, platform, credential: value });
      if (current !== attempt) return;
      update({ operation: null, operationMessage: result.message });
      if (result.status === "saved") {
        if (kind === "credential") setDraft("credential", "");
        await check();
      }
    } catch {
      if (current !== attempt) return;
      update({
        operation: null,
        operationMessage: PUBLISH_MESSAGES.saveFailed,
      });
    }
  }
  async function install(recipeId: StoreInstallRecipeId) {
    if (!client || locked()) return;
    if (!state.plan?.prerequisites?.some((item) => item.install?.recipeId === recipeId)) return;
    const current = ++attempt;
    update({
      operation: "install",
      operationMessage: PUBLISH_MESSAGES.installing,
    });
    try {
      const result = await client.installStoreTool({ cwd, recipeId });
      if (current !== attempt) return;
      update({ operation: null, operationMessage: result.message });
      if (result.status === "completed") await check();
    } catch {
      if (current !== attempt) return;
      update({
        operation: null,
        operationMessage: PUBLISH_MESSAGES.installUnconfirmed,
      });
    }
  }
  async function approveProjectCode() {
    if (!client || locked() || !consentSupported) return;
    const configHash = state.projectCodeConsent?.configHash;
    if (!configHash) return;
    const current = ++attempt;
    update({ operation: "consent", operationMessage: "" });
    try {
      const result = await client.grantStoreProjectCodeConsent({ cwd, configHash });
      if (current !== attempt) return;
      update({ operation: null, operationMessage: result.message });
      if (result.status === "saved") await check(true);
      else await check();
    } catch {
      if (current !== attempt) return;
      update({
        operation: null,
        operationMessage: PUBLISH_MESSAGES.consentFailed,
      });
    }
  }
  async function publish() {
    if (!client || locked() || state.phase !== "ready" || state.plan?.status !== "ready") return;
    if (
      !state.reviewOpen ||
      (state.platform === "android" &&
        state.androidRelease.track === "production" &&
        state.androidRelease.releaseStatus === "completed" &&
        !state.publicReleaseAcknowledged)
    )
      return;
    const current = ++attempt;
    update({ phase: "running", message: "" });
    try {
      const result = await client.runStoreRelease(input());
      if (current !== attempt) return;
      if (result.status === "completed" && state.platform === "android") {
        if (!releaseChoiceMatches(state.androidRelease, result.androidRelease)) {
          update({
            phase: "uncertain",
            message: PUBLISH_MESSAGES.trackUnconfirmed,
          });
          return;
        }
      }
      update({
        phase: result.status === "completed" ? "done" : "failed",
        message:
          result.status === "completed" ? result.message : publishFailureMessage(result.message),
      });
      if (result.status === "completed") {
        update({ published: true });
        remember();
      }
    } catch {
      if (current !== attempt) return;
      // An RPC timeout does not prove that the host stopped uploading.
      update({
        phase: "uncertain",
        message: PUBLISH_MESSAGES.resultUnconfirmed,
      });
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
    connect(
      next: PublishClient | null,
      supportsStaticInspection = true,
      supportsProjectCodeConsent = false,
    ) {
      // Supersede reads on reconnect. In-flight writes keep their completion
      // handler so a lost connection cannot leave the form permanently busy.
      if (
        (client !== next ||
          staticInspectionSupported !== supportsStaticInspection ||
          consentSupported !== supportsProjectCodeConsent) &&
        !locked()
      ) {
        attempt++;
        openingChecked = false;
        const phase =
          state.phase === "done" || state.phase === "uncertain" ? state.phase : "source";
        update({
          phase,
          plan: null,
          projectCodeConsent: null,
          releaseOptionsSupported: false,
          publicReleaseAcknowledged: false,
        });
      }
      client = next;
      staticInspectionSupported = supportsStaticInspection;
      consentSupported = supportsProjectCodeConsent;
      update({ connected: Boolean(next) });
    },
    open() {
      visible = true;
      if (state.target !== "mobile" || locked()) return;
      if (state.phase === "done" || state.phase === "uncertain" || openingChecked) return;
      openingChecked = true;
      void check();
    },
    close() {
      visible = false;
      openingChecked = false;
    },
    prefetch() {
      if (!visible && state.target === "mobile" && client && state.phase === "source")
        void check(false);
    },
    restoreSource(source: SavedPublishSource | null) {
      if (sourceLock) return;
      if (!source || hasSessionChoice || sourceTouched || locked() || state.phase === "uncertain")
        return;
      if (source.sourceChoice === "branch" && !source.branch) return;
      if (source.sourceChoice === state.sourceChoice && source.branch === state.branch) return;
      attempt++;
      update({ ...source, phase: "source", plan: null, message: "" });
      remember();
    },
    setPlatform: (platform: StorePlatform) => {
      if (!locked()) update({ reviewOpen: false });
      setChoices({ platform });
    },
    setTarget: (target: PublishTarget) => {
      if (!locked()) update({ reviewOpen: false });
      setChoices({ target });
    },
    setSourceChoice(sourceChoice: ReleaseSourceChoice) {
      if (sourceLock) return;
      const branch = state.branch ?? state.plan?.source.branch ?? null;
      setChoices({ sourceChoice, branch });
    },
    setBranch: (branch: string) => {
      if (!sourceLock) setChoices({ branch });
    },
    review() {
      if (state.phase === "ready" && !locked()) update({ reviewOpen: true });
    },
    backToReview() {
      if (!locked() && state.phase !== "uncertain")
        update({ reviewOpen: false, publicReleaseAcknowledged: false });
    },
    setAndroidRelease(value: AndroidReleaseChoice) {
      if (locked() || state.phase === "uncertain" || !state.releaseOptionsSupported) return;
      if (releaseChoiceMatches(value, state.androidRelease)) return;
      update({ androidRelease: value, publicReleaseAcknowledged: false });
      void check();
    },
    acknowledgePublicRelease(value: boolean) {
      if (!locked()) update({ publicReleaseAcknowledged: value });
    },
    setDraft,
    check: () => check(),
    approveProjectCode,
    install,
    publish,
    saveCredential: (value: string) => save("credential", value),
    saveIdentity: (value: string) => save("identity", value),
  };
}
