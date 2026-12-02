import type {
  CloudCheckpointReturnResult,
  CloudCheckpointReturnReview,
  CloudCheckpointReview,
  CloudCheckpointStatusReport,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { CloudCheckpointClientError, type CloudCheckpointClient } from "./checkpoint-client";
import { CloudCheckpointReturnSchema } from "@getpaseo/protocol/cloud-workspaces";

export interface CloudCheckpointState {
  status: CloudCheckpointStatusReport | null;
  phase: "loading" | "ready" | "error";
  busy: boolean;
  error: string | null;
  pathsText: string;
  departureRevision: string;
  returnRevision: string;
  review: CloudCheckpointReview | null;
  returnReview: CloudCheckpointReturnReview | null;
  returnResult: CloudCheckpointReturnResult | null;
  committedRevision: string | null;
  unknown: boolean;
  automaticReturn: "idle" | "unchanged" | "returned" | "conflicts" | "unavailable" | "unknown";
}

export function openCloudCheckpointModel(client: CloudCheckpointClient) {
  let state: CloudCheckpointState = {
    status: null,
    phase: "loading",
    busy: false,
    error: null,
    pathsText: "",
    departureRevision: "",
    returnRevision: "",
    review: null,
    returnReview: null,
    returnResult: null,
    committedRevision: null,
    unknown: false,
    automaticReturn: "idle",
  };
  let active = false;
  let lifetime = 0;
  let revision = 0;
  let readRevision = 0;
  let acting = false;
  let retired = false;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<CloudCheckpointState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const base = {
    workspaceId: client.scope.workspaceId,
    cloudComputerId: client.scope.cloudComputerId,
  };
  async function refresh() {
    if (!active || retired) return;
    const generation = lifetime;
    const read = ++readRevision;
    try {
      const status = await client.request({ ...base, action: "status" });
      if (!active || generation !== lifetime || read !== readRevision) return;
      publish({ status, phase: "ready", error: null });
      return status;
    } catch (error) {
      if (active && generation === lifetime && read === readRevision)
        publish({
          phase: "error",
          error:
            error instanceof CloudCheckpointClientError
              ? error.code
              : "CLOUD_CHECKPOINT_UNAVAILABLE",
        });
    }
  }
  async function act(operation: () => Promise<void>) {
    if (!active || retired || acting || state.unknown) return;
    acting = true;
    const generation = lifetime;
    publish({ busy: true, error: null });
    readRevision++;
    try {
      await operation();
    } catch (error) {
      if (active && generation === lifetime)
        publish({
          error:
            error instanceof CloudCheckpointClientError
              ? error.code
              : "CLOUD_CHECKPOINT_UNAVAILABLE",
          unknown: error instanceof CloudCheckpointClientError && error.outcomeUnknown,
        });
    } finally {
      acting = false;
      if (generation === lifetime) publish({ busy: false });
    }
  }
  function requireCurrent(generation: number) {
    if (generation !== lifetime)
      throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_SCOPE_CHANGED");
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setActive(value: boolean) {
      if (retired || active === value) return;
      active = value;
      readRevision++;
      if (value) return refresh();
    },
    detach() {
      lifetime++;
      active = false;
      readRevision++;
    },
    retire() {
      retired = true;
      lifetime++;
      active = false;
      readRevision++;
      publish({ status: null, review: null, returnReview: null, returnResult: null });
    },
    refresh,
    async withReview(review: () => Promise<void>) {
      if (!active || retired || state.busy || state.unknown) return;
      const generation = lifetime;
      publish({ busy: true });
      try {
        await review();
      } catch {
        if (!retired && generation === lifetime) publish({ error: "CLOUD_CHECKPOINT_UNAVAILABLE" });
      } finally {
        if (!retired && generation === lifetime && !acting) publish({ busy: false });
      }
    },
    edit(field: "pathsText" | "departureRevision" | "returnRevision", value: string) {
      if (retired || state.busy) return;
      revision++;
      publish({ [field]: value, review: null, returnReview: null, returnResult: null });
    },
    async prepare() {
      const generation = lifetime;
      const edit = revision;
      const paths = state.pathsText.split(/\r?\n/).filter(Boolean);
      await act(async () => {
        const review = await client.request({
          ...base,
          action: "prepare",
          input: {
            paths,
            ...(state.departureRevision ? { parentRevision: state.departureRevision } : {}),
          },
        });
        requireCurrent(generation);
        if (edit === revision) publish({ review });
      });
    },
    async send(review: CloudCheckpointReview) {
      const generation = lifetime;
      if (review !== state.review || Date.parse(review.expiresAt) <= Date.now()) {
        publish({ error: "CLOUD_CHECKPOINT_REVIEW_EXPIRED" });
        return;
      }
      await act(async () => {
        const committed = await client.request({
          ...base,
          action: "commit",
          input: { reviewId: review.reviewId },
        });
        requireCurrent(generation);
        publish({ committedRevision: committed.revision, review: null });
        const receipt = await client.request({
          ...base,
          action: "upload",
          input: { revision: committed.revision },
        });
        requireCurrent(generation);
        publish({ departureRevision: receipt.revision });
        await refresh();
      });
    },
    async prepareReturn() {
      const generation = lifetime;
      const edit = revision;
      const validated = CloudCheckpointReturnSchema.safeParse({
        departureRevision: state.departureRevision,
        returnRevision: state.returnRevision,
      });
      if (!validated.success) {
        publish({ error: "CLOUD_CHECKPOINT_REQUEST_INVALID" });
        return;
      }
      await act(async () => {
        const input = validated.data;
        await client.request({
          ...base,
          action: "download",
          input: { revision: input.returnRevision },
        });
        requireCurrent(generation);
        const review = await client.request({ ...base, action: "return.prepare", input });
        requireCurrent(generation);
        if (edit === revision) publish({ returnReview: review, returnResult: null });
      });
    },
    async applyReturn(review: CloudCheckpointReturnReview) {
      const generation = lifetime;
      if (review !== state.returnReview || Date.parse(review.expiresAt) <= Date.now()) {
        publish({ error: "CLOUD_CHECKPOINT_REVIEW_EXPIRED" });
        return;
      }
      // The source host applies only safe files; conflict versions and Git state remain owned there.
      await act(async () => {
        const result = await client.request({
          ...base,
          action: "return.apply",
          input: { reviewId: review.reviewId },
        });
        requireCurrent(generation);
        publish({ returnResult: result, returnReview: null });
      });
    },
    /** Existing scoped transfers only; the host retains every restore/permission fence. */
    async syncLatestReturn() {
      if (state.busy || state.unknown) return;
      const generation = lifetime;
      await act(async () => {
        publish({ automaticReturn: "idle" });
        const status = await client.request({ ...base, action: "status" });
        requireCurrent(generation);
        const departureRevision = status.lastSuccessfulSync?.revision;
        if (!departureRevision) {
          // The host answered: this workspace has no departure to compare, so there
          // is nothing cloud-side to return. Treating it as unavailable would hide a
          // real return from another workspace behind a warning.
          publish({ automaticReturn: "unchanged" });
          return;
        }
        const latest = await client.request({ ...base, action: "latest" });
        requireCurrent(generation);
        if (!latest || latest.revision === departureRevision) {
          publish({ automaticReturn: "unchanged" });
          return;
        }
        // A latest receipt can also describe a source tick. Never guess the base.
        const downloaded = await client.request({
          ...base,
          action: "download",
          input: { revision: latest.revision },
        });
        requireCurrent(generation);
        if (downloaded.manifest.parentRevision !== departureRevision)
          throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_CONFLICT");
        const returned = await client.request({
          ...base,
          action: "return.sync",
          input: { departureRevision, returnRevision: latest.revision },
        });
        requireCurrent(generation);
        publish({
          returnResult: returned.result,
          automaticReturn: returned.result.status === "applied" ? "returned" : "conflicts",
        });
      });
      if (state.error) publish({ automaticReturn: state.unknown ? "unknown" : "unavailable" });
    },
    async continuous(enabled: boolean) {
      const generation = lifetime;
      const checkpointRevision =
        state.committedRevision ?? state.status?.lastSuccessfulSync?.revision;
      if (enabled && !checkpointRevision) {
        publish({ error: "CLOUD_CHECKPOINT_REQUEST_INVALID" });
        return;
      }
      await act(async () => {
        const status = await client.request({
          ...base,
          action: "continuous",
          input: {
            enabled,
            ...(enabled ? { revision: checkpointRevision!, intervalMs: 60_000 } : {}),
          },
        });
        requireCurrent(generation);
        publish({ status });
      });
    },
    /** Status recovery does not replay a commit or filesystem write. */
    async checkUnknown() {
      const result = await refresh();
      if (result) publish({ unknown: false, review: null, returnReview: null, returnResult: null });
    },
  };
}

export type CloudCheckpointModel = ReturnType<typeof openCloudCheckpointModel>;
