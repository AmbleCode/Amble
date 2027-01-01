import { prepareMcpReference } from "./mcp-review";
import {
  MAX_ARCHIVE_BYTES,
  isSkillArchiveName,
  readSkillArchive,
  skillBundleFiles,
  skillBundleName,
} from "./skill-bundle";
import type {
  SetupImportRequest,
  SetupImportPreview,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";
export type {
  SetupImportRequest,
  SetupImportPreview,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";
export interface SetupImportPort {
  preview(request: SetupImportRequest): Promise<SetupImportPreview>;
  /** `acknowledgeScan` is sent only when the owner reviewed skill guard findings (ADR-0198). */
  apply(
    request: SetupImportRequest,
    expectedRevision: string,
    acknowledgeScan?: boolean,
  ): Promise<SetupImportResult>;
}
export interface ImportProject {
  id: string;
  name: string;
}
/** Owner-supplied draft values, such as a skill chosen from a catalog. Never applied. */
export interface SetupImportSeed {
  kind: SetupImportRequest["kind"];
  target: SetupImportRequest["target"];
  /** Extra native roots written by the same reviewed install. Omitted keeps `target` only. */
  targets?: SetupImportRequest["targets"];
  namespace: string;
  source: string;
  text: string;
  companions: string;
}
export interface SetupImportState {
  project: ImportProject | null;
  kind: SetupImportRequest["kind"];
  target: SetupImportRequest["target"];
  targets: SetupImportRequest["targets"];
  namespace: string;
  source: string;
  text: string;
  companions: string;
  busy: boolean;
  reviewed: boolean;
  preview: SetupImportPreview | null;
  result: SetupImportResult | null;
  error: string | null;
  excluded: string[];
}
const messages: Record<string, string> = {
  SETUP_IMPORT_SCAN_ACK_REQUIRED:
    "The skill guard findings need your acknowledgement. Review them, then turn on the review switch.",
  SETUP_IMPORT_DENIED: "Access was denied. Check this computer and project permissions.",
  SETUP_IMPORT_INVALID:
    "Enter a source label and a namespace using lowercase letters, numbers and hyphens.",
  SETUP_IMPORT_INVALID_PATH:
    "A companion path is invalid or duplicated. Use relative paths inside the skill package.",
  SETUP_IMPORT_TOO_LARGE: "Use at most 32 text files, 128 KiB per file and 512 KiB in total.",
  SETUP_IMPORT_ARCHIVE_INVALID:
    "This zip could not be read. Zip the skill folder without a password and try again.",
  SETUP_IMPORT_BINARY: "A file is not UTF-8 text. Remove images and other binary files.",
  SETUP_IMPORT_SKILL_REQUIRED:
    "Pick one skill: SKILL.md at the top of the folder or zip. Import several skills one at a time.",
  SETUP_IMPORT_EXECUTABLE_UNSUPPORTED:
    "This package contains executable or hook configuration. Keep it outside the active skill catalog until it has a qualified trust flow.",
  SETUP_IMPORT_CREDENTIALS_DENIED: "Remove credentials from the selected files before importing.",
  SETUP_IMPORT_UNSAFE_PATH:
    "The destination contains an unsafe link or file. Choose another destination.",
  SETUP_IMPORT_PROJECT_UNAVAILABLE:
    "The selected project is unavailable. Choose an active project on this computer.",
};
export function importError(error: unknown): string {
  let code = "";
  if (error instanceof Error) code = error.message;
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string")
    code = error.code;
  return (
    messages[code] ??
    "The import could not finish. Your draft is retained; review the destination and try again. (SETUP_IMPORT_FAILED)"
  );
}

export function openSetupImport(port: SetupImportPort, seed: Partial<SetupImportSeed> = {}) {
  let state: SetupImportState = {
    project: null,
    kind: "skill",
    target: "agents",
    targets: undefined,
    namespace: "imported-skill",
    source: "",
    text: "",
    companions: "",
    busy: false,
    reviewed: false,
    preview: null,
    result: null,
    error: null,
    excluded: [],
    ...seed,
  };
  const listeners = new Set<() => void>();
  let generation = 0;
  let active = true;
  let prepared: SetupImportRequest | null = null;
  const publish = (patch: Partial<SetupImportState>) => {
    if (!active) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const invalidate = () => {
    generation++;
    prepared = null;
    return {
      preview: null,
      result: null,
      reviewed: false,
      error: null,
      busy: false,
      excluded: [],
    };
  };
  const request = (): SetupImportRequest => {
    if (!state.project || !state.text.trim() || !state.source.trim())
      throw new Error("SETUP_IMPORT_INVALID");
    let companions: { path: string; content: string }[] = [];
    if (state.kind === "skill" && state.companions.trim()) {
      const parsed: unknown = JSON.parse(state.companions);
      if (
        !Array.isArray(parsed) ||
        parsed.length > 31 ||
        parsed.some(
          (entry) =>
            !entry ||
            typeof entry !== "object" ||
            typeof entry.path !== "string" ||
            typeof entry.content !== "string" ||
            Object.keys(entry).some((key) => key !== "path" && key !== "content"),
        )
      )
        throw new Error("SETUP_IMPORT_INVALID_PATH");
      companions = parsed;
    }
    const mcp =
      state.kind === "mcp-reference" ? prepareMcpReference(state.text, state.namespace) : null;
    if (mcp) publish({ excluded: mcp.excluded });
    return {
      projectId: state.project.id,
      kind: state.kind,
      target: state.target,
      ...(state.targets?.length ? { targets: state.targets } : {}),
      namespace: state.namespace,
      source: state.source,
      files: [
        {
          path: filePathFor(state.kind),
          content: mcp?.text ?? state.text,
        },
        ...companions,
      ],
    };
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    activate: () => {
      active = true;
    },
    close: () => {
      active = false;
      generation++;
    },
    selectProject: (project: ImportProject | null) => publish({ ...invalidate(), project }),
    change: <K extends "kind" | "target" | "namespace" | "source" | "text" | "companions">(
      key: K,
      value: SetupImportState[K],
    ) =>
      publish({
        ...invalidate(),
        [key]: value,
        // A chosen agent destination replaces any seeded multi-root install.
        ...(key === "target" ? { targets: undefined } : {}),
      }),
    approve: (reviewed: boolean) => publish({ reviewed }),
    seed: (next: Partial<SetupImportSeed>) => publish({ ...invalidate(), ...next }),
    back: () => publish({ ...invalidate() }),
    selectFiles: async (pick: () => Promise<SelectedImportFile[] | null>) => {
      if (state.busy) return;
      const current = ++generation;
      publish({ busy: true, error: null, preview: null, reviewed: false });
      try {
        const selected = await pick();
        if (!selected) {
          if (active && current === generation) publish({ busy: false });
          return;
        }
        const read = await readSelectedFiles(selected, () => active && current === generation);
        if (!read) return;
        const draft = selectedDraft(read.files, state.kind);
        const named = read.bundle ? skillBundleName(draft.text) : null;
        prepared = null;
        publish({ busy: false, result: null, ...draft, ...(named ? { namespace: named } : {}) });
      } catch (error) {
        if (active && current === generation) publish({ busy: false, error: importError(error) });
      }
    },
    preview: async () => {
      if (state.busy) return;
      const current = ++generation;
      publish({
        busy: true,
        error: null,
        preview: null,
        result: null,
        reviewed: false,
      });
      try {
        const input = request();
        const preview = await port.preview(input);
        if (!active || current !== generation) return;
        prepared = input;
        publish({ preview, busy: false });
      } catch (error) {
        if (active && current === generation) publish({ error: importError(error), busy: false });
      }
    },
    apply: async () => {
      if (
        state.busy ||
        !prepared ||
        !state.preview ||
        !state.reviewed ||
        state.preview.files.some((file) => file.status === "conflict")
      )
        return;
      const current = ++generation;
      publish({ busy: true, error: null });
      try {
        // Applying needs the review switch, so it also acknowledges the findings shown with it.
        const result = await port.apply(
          prepared,
          state.preview.revision,
          state.preview.scan?.requiresAcknowledgement === true,
        );
        if (!active || current !== generation) return;
        publish({
          result,
          busy: false,
          reviewed: false,
          error:
            result.status === "conflict"
              ? "The destination changed after review. Review it again before importing. (SETUP_IMPORT_CONFLICT)"
              : null,
        });
      } catch (error) {
        if (active && current === generation) publish({ error: importError(error), busy: false });
      }
    },
  };
}
export type SetupImportModel = ReturnType<typeof openSetupImport>;

function filePathFor(kind: SetupImportRequest["kind"]): string {
  if (kind === "skill") return "SKILL.md";
  if (kind === "mcp-reference") return "mcp.json";
  return "AGENTS.md";
}
export interface SelectedImportFile {
  fileName: string;
  /** Set by the folder chooser: the path inside the chosen folder, its name included. */
  relativePath?: string;
  readBytes(maxBytes: number): Promise<Uint8Array>;
}
async function readSelectedFiles(
  selected: SelectedImportFile[],
  isCurrent: () => boolean,
): Promise<{ files: SetupImportRequest["files"]; bundle: boolean } | null> {
  if (selected.length > 32) throw new Error("SETUP_IMPORT_TOO_LARGE");
  const [only] = selected;
  if (selected.length === 1 && only && !only.relativePath && isSkillArchiveName(only.fileName)) {
    const archive = await only.readBytes(MAX_ARCHIVE_BYTES);
    if (!isCurrent()) return null;
    return { files: skillBundleFiles(readSkillArchive(archive)), bundle: true };
  }
  if (selected.some((file) => file.relativePath)) {
    const entries = [];
    for (const file of selected) {
      const bytes = await file.readBytes(128 * 1024);
      if (!isCurrent()) return null;
      entries.push({ path: file.relativePath ?? file.fileName, bytes });
    }
    return { files: skillBundleFiles(entries), bundle: true };
  }
  const files: SetupImportRequest["files"] = [];
  let total = 0;
  for (const file of selected) {
    const bytes = await file.readBytes(128 * 1024);
    if (!isCurrent()) return null;
    total += bytes.length;
    if (total > 512 * 1024) throw new Error("SETUP_IMPORT_TOO_LARGE");
    files.push({
      // The desktop dialog on Windows hands back the whole path as the name.
      path: file.fileName.split(/[\\/]/).pop() ?? file.fileName,
      content: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    });
  }
  return { files, bundle: false };
}
function selectedDraft(
  files: SetupImportRequest["files"],
  kind: SetupImportRequest["kind"],
): Pick<SetupImportState, "kind" | "text" | "companions"> {
  const definition = files.find((file) => file.path === "SKILL.md");
  if (definition)
    return {
      kind: "skill",
      text: definition.content,
      companions: JSON.stringify(
        files.filter((file) => file !== definition),
        null,
        2,
      ),
    };
  if (files.length !== 1) throw new Error("SETUP_IMPORT_INVALID_PATH");
  const first = files[0]!;
  if (/^(AGENTS|CLAUDE|copilot-instructions)\.md$/.test(first.path))
    return { kind: "instructions", text: first.content, companions: "[]" };
  if (kind === "mcp-reference" && /\.json$/i.test(first.path))
    return { kind: "mcp-reference", text: first.content, companions: "[]" };
  throw new Error("SETUP_IMPORT_INVALID_PATH");
}
