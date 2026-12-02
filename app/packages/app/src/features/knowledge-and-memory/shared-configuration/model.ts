import type { AgentProfile } from "@getpaseo/protocol/messages";
import {
  exportDocument,
  MAX_CONFIGURATION_BYTES,
  parseDocument,
  portableProfiles,
  type ProfileDocument,
} from "./document";
import { reviewMerge, type Choice, type MergeReview } from "./merge";
import { utf8ByteLength } from "./utf8";

export interface ProfileSnapshot {
  profiles: AgentProfile[];
  revision: string;
}
export interface ConfigurationTransport {
  read(): Promise<ProfileSnapshot>;
  apply(revision: string, profiles: MergeReview["profiles"]): Promise<void>;
}
export interface ConfigurationState {
  raw: string;
  preview: string;
  document: ProfileDocument | null;
  snapshot: ProfileSnapshot | null;
  choices: Record<string, Choice>;
  review: MergeReview | null;
  busy: boolean;
  error: string;
  saved: boolean;
  copied: boolean;
}

function validateReview(review: MergeReview, revision: string): void {
  portableProfiles(review.profiles);
  const payload = {
    sharedAgentProfilesImport: {
      version: 1,
      expectedRevision: revision,
      profiles: review.profiles,
    },
  };
  if (utf8ByteLength(JSON.stringify(payload)) > MAX_CONFIGURATION_BYTES)
    throw new Error("SHARED_CONFIGURATION_TOO_LARGE: Reviewed result exceeds 256 KiB.");
}

export class ConfigurationForm {
  private state: ConfigurationState = {
    raw: "",
    preview: "",
    document: null,
    snapshot: null,
    choices: {},
    review: null,
    busy: false,
    error: "",
    saved: false,
    copied: false,
  };
  private listeners = new Set<() => void>();
  private generation = 0;
  private alive = true;
  constructor(
    private transport: ConfigurationTransport | null,
    private readonly copy: (raw: string) => Promise<void>,
  ) {}
  setTransport = (transport: ConfigurationTransport | null) => {
    if (transport === this.transport) return;
    this.generation++;
    const importing = Boolean(this.state.review || this.state.document || this.state.busy);
    this.transport = transport;
    this.update({
      busy: false,
      review: null,
      snapshot: null,
      document: null,
      choices: {},
      saved: false,
      ...(importing
        ? {
            preview: "",
            error:
              "SHARED_CONFIGURATION_CONNECTION_CHANGED: Connection changed. A pending save may have reached the host. Reconnect and review current profiles before retrying.",
          }
        : {}),
    });
  };
  activate = () => {
    this.alive = true;
  };
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  close = () => {
    this.alive = false;
    this.generation++;
  };
  private update(patch: Partial<ConfigurationState>) {
    if (!this.alive) return;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  setRaw = (raw: string) => {
    this.generation++;
    this.update({
      raw,
      document: null,
      snapshot: null,
      review: null,
      preview: "",
      choices: {},
      busy: false,
      saved: false,
      copied: false,
      error: "",
    });
  };
  prepareExport = (profiles: readonly AgentProfile[]) => {
    this.generation++;
    try {
      this.update({
        preview: exportDocument(profiles),
        review: null,
        document: null,
        busy: false,
        error: "",
        copied: false,
        saved: false,
      });
    } catch (error) {
      this.update({ preview: "", error: String(error), busy: false });
    }
  };
  exportPreview = async () => {
    if (!this.state.preview || this.state.review || this.state.busy) return;
    const generation = ++this.generation;
    this.update({ busy: true, error: "" });
    try {
      await this.copy(this.state.preview);
      if (generation === this.generation) this.update({ copied: true });
    } catch {
      if (generation === this.generation)
        this.update({ error: "SHARED_CONFIGURATION_COPY_FAILED: Try exporting again." });
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  };
  reviewImport = async () => {
    if (!this.transport || this.state.busy) return;
    const generation = ++this.generation;
    this.update({ busy: true, error: "", review: null, preview: "", saved: false, choices: {} });
    try {
      const document = parseDocument(this.state.raw);
      const snapshot = await this.transport.read();
      if (generation !== this.generation || !this.alive) return;
      const review = reviewMerge(document, portableProfiles(snapshot.profiles));
      validateReview(review, snapshot.revision);
      this.update({
        document,
        snapshot,
        review,
        preview: JSON.stringify(review.profiles, null, 2),
      });
    } catch (error) {
      if (generation === this.generation) this.update({ error: String(error) });
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  };
  choose = (id: string, choice: Choice) => {
    if (this.state.busy || !this.state.document || !this.state.snapshot) return;
    const choices = { ...this.state.choices, [id]: choice };
    try {
      const review = reviewMerge(
        this.state.document,
        portableProfiles(this.state.snapshot.profiles),
        choices,
      );
      validateReview(review, this.state.snapshot.revision);
      this.update({
        choices,
        review,
        preview: JSON.stringify(review.profiles, null, 2),
        saved: false,
      });
    } catch (error) {
      this.update({ choices, review: null, preview: "", error: String(error) });
    }
  };
  apply = async () => {
    const { review, snapshot } = this.state;
    if (
      !this.transport ||
      !review ||
      review.unresolved ||
      !snapshot ||
      this.state.busy ||
      this.state.saved
    )
      return;
    const generation = ++this.generation;
    this.update({ busy: true, error: "" });
    try {
      await this.transport.apply(snapshot.revision, review.profiles);
      if (generation === this.generation) this.update({ saved: true });
    } catch {
      if (generation === this.generation)
        this.update({
          error:
            "SHARED_CONFIGURATION_SAVE_FAILED: The host may have changed or denied the request. Review again before retrying.",
          review: null,
          preview: "",
          snapshot: null,
          choices: {},
        });
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  };
}
