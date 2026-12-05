import type {
  VisualChangeSet,
  VisualTokenSource,
} from "@/features/app-development/visual-controls";
import { inspectSourceGuest, type GuestSelection, type SourceGuest } from "./guest";
import {
  proposeSource,
  readSource,
  stylesheetPath,
  writeSource,
  type SourceClient,
  type SourceProposal,
  type SourceSnapshot,
} from "./source";

export interface SourceEditState {
  path: string;
  busy: boolean;
  proposal: SourceProposal | null;
  saved: SourceSnapshot | null;
  status: "idle" | "review" | "saved" | "verified" | "unverified" | "reverted";
  error: string | null;
}
export interface SourceEditOptions {
  client: SourceClient;
  cwd: string;
  changeSet: VisualChangeSet;
  tokens: VisualTokenSource;
  guest: SourceGuest;
  isCurrent: () => boolean;
  checkpoints: boolean;
  selection: Promise<GuestSelection | null>;
}

const knownCodes = new Set([
  "VISUAL_SOURCE_PATH_UNSUPPORTED",
  "VISUAL_SOURCE_FILE_UNSUPPORTED",
  "VISUAL_SOURCE_REVISION_UNAVAILABLE",
  "VISUAL_SOURCE_TARGET_UNSUPPORTED",
  "VISUAL_SOURCE_CHANGE_UNBOUNDED",
  "VISUAL_SOURCE_LIMIT_EXCEEDED",
  "VISUAL_SOURCE_CONFLICT",
  "VISUAL_SOURCE_WRITE_FAILED",
  "VISUAL_SOURCE_CHANGED_AFTER_WRITE",
  "VISUAL_SOURCE_PREVIEW_UNSUPPORTED",
  "VISUAL_SOURCE_STYLESHEET_NOT_LOADED",
  "VISUAL_SOURCE_TARGET_STALE",
  "VISUAL_SOURCE_PREVIEW_UNAVAILABLE",
  "VISUAL_SOURCE_SCOPE_CHANGED",
  "VISUAL_SOURCE_CHECKPOINT_FAILED",
  "VISUAL_SOURCE_STYLESHEET_MISMATCH",
]);
export function sourceErrorCode(error: unknown): string {
  return error instanceof Error && knownCodes.has(error.message)
    ? error.message
    : "VISUAL_SOURCE_UNAVAILABLE";
}

export class SourceEditModel {
  private state: SourceEditState = {
    path: "",
    busy: false,
    proposal: null,
    saved: null,
    status: "idle",
    error: null,
  };
  private selection: GuestSelection | undefined;
  private listeners = new Set<() => void>();
  private active = true;
  constructor(private readonly options: SourceEditOptions) {}
  getSnapshot = () => this.state;
  isCurrentScope = () => this.active && this.options.isCurrent();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  dispose = () => {
    this.active = false;
    this.listeners.clear();
  };
  private checkScope() {
    if (!this.active || !this.options.isCurrent()) throw new Error("VISUAL_SOURCE_SCOPE_CHANGED");
  }
  private update(patch: Partial<SourceEditState>) {
    if (!this.active) return;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  setPath = (path: string) => {
    if (this.state.busy || this.state.saved) return;
    this.selection = undefined;
    this.update({ path, proposal: null, status: "idle", error: null });
  };
  private async run(action: () => Promise<void>) {
    if (this.state.busy) return;
    this.update({ busy: true, error: null });
    try {
      this.checkScope();
      await action();
    } catch (error) {
      this.update({ error: sourceErrorCode(error) });
    } finally {
      this.update({ busy: false });
    }
  }
  review = () =>
    this.run(async () => {
      const { client, cwd, guest, changeSet, tokens } = this.options;
      const path = stylesheetPath(this.state.path);
      const before = await readSource(client, cwd, path);
      this.checkScope();
      const proposal = proposeSource(path, before, changeSet, tokens);
      const originalSelection = await this.options.selection;
      if (!originalSelection) throw new Error("VISUAL_SOURCE_TARGET_STALE");
      const selection = await inspectSourceGuest(
        guest,
        cwd,
        path,
        proposal.changeSet,
        originalSelection,
        false,
        before.content,
      );
      this.checkScope();
      this.selection = selection;
      this.update({ proposal, status: "review" });
    });
  apply = () =>
    this.run(async () => {
      const proposal = this.state.proposal;
      if (!proposal || this.state.saved || !this.selection) return;
      const { client, cwd, guest, checkpoints } = this.options;
      await inspectSourceGuest(
        guest,
        cwd,
        proposal.path,
        proposal.changeSet,
        this.selection,
        false,
        proposal.before.content,
      );
      this.checkScope();
      if (checkpoints) {
        if (!client.fileCheckpoint) throw new Error("VISUAL_SOURCE_CHECKPOINT_FAILED");
        const checkpoint = await client.fileCheckpoint({
          cwd,
          path: proposal.path,
          operation: { action: "create", expectedRevision: proposal.before.revision },
        });
        if (checkpoint.status !== "created")
          throw new Error(
            checkpoint.status === "conflict"
              ? "VISUAL_SOURCE_CONFLICT"
              : "VISUAL_SOURCE_CHECKPOINT_FAILED",
          );
      }
      this.checkScope();
      const saved = await writeSource(
        client,
        cwd,
        proposal.path,
        proposal.before,
        proposal.content,
        () => this.checkScope(),
      );
      this.checkScope();
      this.update({ saved, status: "saved" });
      this.checkScope();
      await this.checkPreview();
    });
  private async checkPreview() {
    const { proposal, saved } = this.state;
    if (!proposal || !saved || !this.selection) return;
    const { client, cwd, guest } = this.options;
    const source = await readSource(client, cwd, proposal.path);
    if (source.revision !== saved.revision || source.content !== saved.content)
      throw new Error("VISUAL_SOURCE_CONFLICT");
    this.checkScope();
    // Check what is rendered now. A later HMR update can be checked explicitly without restarting.
    const result = await inspectSourceGuest(
      guest,
      cwd,
      proposal.path,
      proposal.changeSet,
      this.selection,
      true,
      saved.content,
    );
    this.checkScope();
    this.update({ status: result.matched ? "verified" : "unverified" });
  }
  verify = () => this.run(() => this.checkPreview());
  revert = () =>
    this.run(async () => {
      const { proposal, saved } = this.state;
      if (!proposal || !saved) return;
      const { client, cwd } = this.options;
      this.checkScope();
      await writeSource(client, cwd, proposal.path, saved, proposal.before.content, () =>
        this.checkScope(),
      );
      this.update({ saved: null, proposal: null, status: "reverted" });
    });
}
