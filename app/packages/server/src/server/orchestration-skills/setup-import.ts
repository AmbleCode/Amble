import { promises as fs } from "node:fs";
import path from "node:path";
import {
  createExplorerEntry,
  importExplorerFile,
  readExplorerFileBytes,
  resolveExplorerFilePath,
} from "../file-explorer/service.js";
import type { SkillCatalogProject } from "./internal/catalog.js";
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
import { MAX_FILE, SECRET, hash, admitted } from "./setup-import-validation.js";
import {
  createSkillGuardScanner,
  reviewInstallCandidate,
  type ContentScanner,
} from "../../features/agent-learning/skill-authoring/index.js";
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";
function previewStatus(
  previousContent: string | null,
  content: string,
): SetupImportPreview["files"][number]["status"] {
  if (previousContent === null) return "new";
  if (previousContent === content) return "identical";
  return "conflict";
}

export function createSetupImportService(deps: {
  resolveProject(projectId: string): Promise<SkillCatalogProject | undefined>;
  authorize(projectId: string): Promise<boolean>;
  /** Skill guard for `skill` packages. Defaults to the shipped static scanner (ADR-0198). */
  scanner?: ContentScanner;
}) {
  const scanner = deps.scanner ?? createSkillGuardScanner();
  const projectFor = async (id: string) => {
    if (!(await deps.authorize(id))) throw new Error("SETUP_IMPORT_DENIED");
    const project = await deps.resolveProject(id);
    if (!project || project.projectId !== id) throw new Error("SETUP_IMPORT_PROJECT_UNAVAILABLE");
    // Canonicalize only the authorized registered root. Keep descendant link checks
    // and bind review/write rechecks to this identity, including root-alias retargets.
    return { ...project, rootPath: await fs.realpath(project.rootPath) };
  };
  const safePath = async (project: SkillCatalogProject, relative: string) => {
    let part = "";
    for (const segment of relative.split("/")) {
      part = part ? `${part}/${segment}` : segment;
      const resolved = await resolveExplorerFilePath({
        root: project.rootPath,
        relativePath: part,
      });
      const expected = path.resolve(project.rootPath, part);
      const stat = await fs.lstat(expected).catch((error) => {
        if (missing(error)) return null;
        throw error;
      });
      const normalize = (value: string) =>
        process.platform === "win32" ? value.toLowerCase() : value;
      if (
        stat?.isSymbolicLink() ||
        (stat?.isFile() && stat.nlink !== 1) ||
        normalize(path.resolve(resolved)) !== normalize(expected)
      )
        throw new Error("SETUP_IMPORT_UNSAFE_PATH");
    }
  };
  const inspect = async (input: SetupImportRequest) => {
    // Authorize ahead of parsing package contents, even for callers outside session dispatch.
    const project = await projectFor(input?.projectId);
    const plan = admitted(input);
    const rows = [];
    for (const file of plan.files) {
      await safePath(project, file.path);
      const current = await readExplorerFileBytes({
        root: project.rootPath,
        relativePath: file.path,
        maxBytes: MAX_FILE,
      }).catch((error) => {
        if (missing(error)) return null;
        throw new Error("SETUP_IMPORT_READ_FAILED");
      });
      const previousContent = current ? Buffer.from(current.bytes).toString("utf8") : null;
      if (current?.encoding === "binary") throw new Error("SETUP_IMPORT_READ_FAILED");
      if (previousContent !== null && SECRET.test(previousContent))
        throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
      rows.push({
        ...file,
        previousContent,
        status: previewStatus(previousContent, file.content),
      });
    }
    // A skill is code-adjacent instructions: scan every file the owner is about to install.
    const candidate =
      input.kind === "skill" ? await reviewInstallCandidate(scanner, input.files) : undefined;
    const preview: SetupImportPreview = {
      ...(candidate
        ? {
            scan: {
              status: candidate.scan.status,
              severity: candidate.scan.severity,
              requiresAcknowledgement: candidate.requiresAcknowledgement,
              findings: candidate.scan.findings
                .slice(0, 200)
                .map((finding) =>
                  Object.assign(
                    { kind: finding.kind.slice(0, 80), message: finding.message.slice(0, 300) },
                    finding.path ? { path: finding.path.slice(0, 240) } : {},
                  ),
                ),
            },
          }
        : {}),
      revision: hash(
        JSON.stringify({
          projectId: input.projectId,
          root: project.rootPath,
          ...plan,
          rows,
        }),
      ),
      destination: plan.destination,
      source: input.source,
      files: rows,
    };
    const latest = await projectFor(input.projectId);
    if (latest.rootPath !== project.rootPath) throw new Error("SETUP_IMPORT_PROJECT_CHANGED");
    return { project, preview, destinations: plan.destinations };
  };
  const ensureParents = async (
    input: SetupImportRequest,
    project: SkillCatalogProject,
    file: SetupImportPreview["files"][number],
  ) => {
    const parts = file.path.split("/").slice(0, -1);
    let parent = ".";
    for (const name of parts) {
      const next = parent === "." ? name : `${parent}/${name}`;
      await safePath(project, next);
      const resolved = await resolveExplorerFilePath({
        root: project.rootPath,
        relativePath: next,
      });
      const exists = await fs.lstat(resolved).catch((error) => {
        if (missing(error)) return null;
        throw error;
      });
      if (!exists) {
        const currentProject = await projectFor(input.projectId);
        if (currentProject.rootPath !== project.rootPath)
          throw new Error("SETUP_IMPORT_PROJECT_CHANGED");
        const made = await createExplorerEntry({
          root: project.rootPath,
          parentPath: parent,
          name,
          kind: "directory",
        });
        if (made.status !== "ok") throw new Error("SETUP_IMPORT_DIRECTORY_FAILED");
      } else if (!exists.isDirectory()) throw new Error("SETUP_IMPORT_UNSAFE_PATH");
      parent = next;
    }
  };
  const writeProposal = async (
    input: SetupImportRequest,
    project: SkillCatalogProject,
    file: SetupImportPreview["files"][number],
  ) => {
    await ensureParents(input, project, file);
    await safePath(project, file.path);
    const written = await importExplorerFile({
      root: project.rootPath,
      relativePath: file.path,
      contentBase64: Buffer.from(file.content).toString("base64"),
      expectedRevision: null,
      authorizeWrite: async () => {
        const authorizedProject = await projectFor(input.projectId);
        await safePath(authorizedProject, file.path);
        return authorizedProject.rootPath === project.rootPath;
      },
    });
    if (written.status !== "imported")
      throw new Error(
        written.status === "exists" || written.status === "conflict"
          ? "SETUP_IMPORT_CONFLICT"
          : "SETUP_IMPORT_WRITE_FAILED",
      );
  };
  return {
    preview: async (input: SetupImportRequest): Promise<SetupImportPreview> =>
      (await inspect(input)).preview,
    apply: async (
      input: SetupImportRequest,
      expectedRevision: string,
      acknowledgeScan = false,
    ): Promise<SetupImportResult> => {
      const { project, preview, destinations } = await inspect(input);
      // Unscanned and flagged packages install only after the owner acknowledged the review.
      if (preview.scan?.requiresAcknowledgement && acknowledgeScan !== true)
        throw new Error("SETUP_IMPORT_SCAN_ACK_REQUIRED");
      if (
        preview.revision !== expectedRevision ||
        preview.files.some((file) => file.status === "conflict")
      )
        return { status: "conflict", files: [] };
      const results: SetupImportResult["files"] = [];
      // Definitions activate only after every companion and provenance file succeeds.
      // A skill may install into several native roots; each definition is still last.
      const activations =
        input.kind === "skill"
          ? new Set(destinations.map((destination) => `${destination}/SKILL.md`))
          : new Set<string>();
      const ordered = [...preview.files].sort(
        (a, b) => Number(activations.has(a.path)) - Number(activations.has(b.path)),
      );
      for (const file of ordered) {
        if (file.status === "identical") {
          results.push({ path: file.path, status: "identical" });
          continue;
        }
        try {
          const latest = await projectFor(input.projectId);
          if (latest.rootPath !== project.rootPath) throw new Error("SETUP_IMPORT_PROJECT_CHANGED");
          if (activations.has(file.path) && results.some((row) => row.status === "failed"))
            throw new Error("SETUP_IMPORT_COMPANION_FAILED");
          await writeProposal(input, project, file);
          results.push({ path: file.path, status: "imported" });
        } catch (error) {
          const code =
            error instanceof Error && /^SETUP_IMPORT_[A-Z_]+$/.test(error.message)
              ? error.message
              : "SETUP_IMPORT_WRITE_FAILED";
          results.push({ path: file.path, status: "failed", error: code });
        }
      }
      return {
        status: results.some((row) => row.status === "failed") ? "partial" : "imported",
        files: results,
      };
    },
  };
}
