// Exports one previewed Markdown report to Word or PDF beside the report, with the
// report_export.py that ships in the Microsoft Office skill (MIT, Nous Research).
// Adapted from the report export menu in Hermes Agent (MIT). Nothing is installed
// here: the computer's own Python and LibreOffice are used, and a missing one is named.
import { mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ReportExportError, ReportExportFormat } from "@getpaseo/protocol/report-export";
import { resolveSkillLibraryDir } from "../../../server/orchestration-skills/internal/paths.js";
import { resolveExplorerFilePath } from "../../../server/file-explorer/service.js";
import { execCommand } from "../../../utils/spawn.js";

export interface ReportExportInput {
  cwd: string;
  /** The report, relative to `cwd`. */
  path: string;
  /** The text the preview showed; the file is not read again. */
  content: string;
  format: ReportExportFormat;
}

export type ReportExportResult =
  | { path: string; error: null; detail: null }
  | { path: null; error: ReportExportError; detail: string | null };

export type RunPython = (
  command: string,
  args: string[],
  options: { cwd: string; timeout: number },
) => Promise<{ stdout: string }>;

const PREFLIGHT_TIMEOUT_MS = 30_000;
// The script gives LibreOffice 240 seconds.
const EXPORT_TIMEOUT_MS = 270_000;

function pythonCandidates(platform: NodeJS.Platform): Array<[string, string[]]> {
  const named: Array<[string, string[]]> = [
    ["python3", []],
    ["python", []],
  ];
  return platform === "win32" ? [["py", ["-3"]], ...named] : named;
}

async function exists(target: string): Promise<boolean> {
  return stat(target).then(
    () => true,
    () => false,
  );
}

/** LibreOffice's usual homes, for the desktop installs that leave it off PATH. */
async function withLibreOfficeOnPath(): Promise<Record<string, string>> {
  const known = [
    path.join(process.env.ProgramFiles ?? "C:\\Program Files", "LibreOffice", "program"),
    "/Applications/LibreOffice.app/Contents/MacOS",
  ];
  const present = await Promise.all(known.map(exists));
  const folders = known.filter((_folder, index) => present[index]);
  if (folders.length === 0) return {};
  const key = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  return { [key]: [process.env[key], ...folders].filter(Boolean).join(path.delimiter) };
}

const runPython: RunPython = async (command, args, options) =>
  execCommand(command, args, {
    ...options,
    envOverlay: await withLibreOfficeOnPath(),
    maxBuffer: 4 * 1024 * 1024,
  });

/** The script prints JSON on refusals too, and exits non-zero for them. */
async function scriptJson(
  run: RunPython,
  command: string,
  args: string[],
  options: { cwd: string; timeout: number },
): Promise<Record<string, unknown> | null> {
  let stdout: string;
  try {
    stdout = (await run(command, args, options)).stdout;
  } catch (error) {
    stdout = String((error as { stdout?: unknown }).stdout ?? "");
  }
  try {
    return JSON.parse(stdout) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function failure(error: ReportExportError, detail: string | null = null): ReportExportResult {
  return { path: null, error, detail };
}

const UNAVAILABLE: Record<string, ReportExportError> = {
  python_docx_missing: "python_docx_missing",
  needs_word: "python_docx_missing",
  documents_env_missing: "pypdf_missing",
  libreoffice_missing: "libreoffice_missing",
};

/** The first interpreter that can write `format`, or why none can. */
async function findPython(
  run: RunPython,
  script: string,
  format: ReportExportFormat,
  cwd: string,
  platform: NodeJS.Platform = process.platform,
): Promise<{ chosen: [string, string[]] | null; missing: ReportExportError }> {
  let missing: ReportExportError = "python_missing";
  for (const [command, prefix] of pythonCandidates(platform)) {
    const answer = await scriptJson(
      run,
      command,
      [...prefix, script, "--preflight", "--formats", format],
      { cwd, timeout: PREFLIGHT_TIMEOUT_MS },
    );
    if (!answer) continue;
    const code = (answer.unavailable_codes as Record<string, string> | undefined)?.[format];
    if (!code) return { chosen: [command, prefix], missing };
    missing = UNAVAILABLE[code] ?? "failed";
  }
  return { chosen: null, missing };
}

export async function exportMarkdownReport(
  input: ReportExportInput,
  deps: { run?: RunPython; scriptDir?: string; platform?: NodeJS.Platform } = {},
): Promise<ReportExportResult> {
  const run = deps.run ?? runPython;
  const script = path.join(
    deps.scriptDir ?? path.join(resolveSkillLibraryDir(), "microsoft-office", "scripts"),
    "report_export.py",
  );
  const source = await resolveExplorerFilePath({ root: input.cwd, relativePath: input.path });
  const folder = path.dirname(source);
  const stem = path.basename(source, path.extname(source));
  const outDir = path.join(folder, `${stem}-export`);
  // A link already sitting at the destination would carry the files elsewhere.
  if ((await exists(outDir)) && (await realpath(outDir)) !== outDir) {
    return failure("failed", "The export folder is a link.");
  }

  const work = await mkdtemp(path.join(tmpdir(), "amble-report-"));
  try {
    const { chosen, missing } = await findPython(run, script, input.format, work, deps.platform);
    if (!chosen) return failure(missing);

    const snapshot = path.join(work, `${stem}.md`);
    await writeFile(snapshot, input.content, "utf8");
    const result = await scriptJson(
      run,
      chosen[0],
      [
        ...chosen[1],
        script,
        snapshot,
        "--out-dir",
        outDir,
        "--base-dir",
        folder,
        "--formats",
        input.format,
      ],
      { cwd: work, timeout: EXPORT_TIMEOUT_MS },
    );
    const outputs = result?.outputs as Record<string, { path?: string }> | undefined;
    const written = outputs?.[input.format]?.path;
    if (result?.ok !== true || !written) {
      const reason = typeof result?.error === "string" ? result.error.slice(0, 500) : null;
      return failure("failed", reason);
    }
    // Answer relative to the workspace the client named, so it can download the file.
    const relative = path.relative(await realpath(input.cwd), written);
    return { path: relative.split(path.sep).join("/"), error: null, detail: null };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
