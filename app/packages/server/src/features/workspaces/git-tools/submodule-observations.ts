import { GitToolsPathSchema } from "@getpaseo/protocol/git-tools";

const maxBytes = 1048576;
const maxRecords = 10000;
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const updateModes = new Set(["checkout", "rebase", "merge", "none"]);
const hasControl = (value: string) =>
  Array.from(value).some(
    (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );

function fail(code: string): never {
  throw new Error(`GIT_TOOLS_SUBMODULE_${code}`);
}

function records(raw: string): string[] {
  if (Buffer.byteLength(raw, "utf8") > maxBytes) fail("OUTPUT_LIMIT");
  if (!raw) return [];
  if (!raw.endsWith("\0") || raw.includes("\uFFFD")) fail("INVALID_OBSERVATION");
  const items = raw.slice(0, -1).split("\0");
  if (items.length > maxRecords) fail("OUTPUT_LIMIT");
  if (items.some((item) => !item)) fail("INVALID_OBSERVATION");
  return items;
}

function modulePath(value: string): string {
  if (!GitToolsPathSchema.safeParse(value).success) fail("INVALID_PATH");
  return value;
}

/** Private facts only: raw URL values must never be logged, projected or used as an execution grant. */
export interface SubmoduleDefinition {
  readonly name: string;
  readonly path: string;
  readonly url: string;
  readonly branch: string | null;
  readonly update: "checkout" | "rebase" | "merge" | "none" | null;
}

function definition(name: string, fields: Map<string, string>): SubmoduleDefinition {
  const path = fields.get("path");
  const url = fields.get("url");
  if (!path || !url) fail("INCOMPLETE_CONFIG");
  const branch = fields.get("branch") ?? null;
  const update = fields.get("update") ?? null;
  if (update !== null && !updateModes.has(update)) fail("UNSUPPORTED_UPDATE");
  if (branch === "") fail("INVALID_CONFIG");
  return {
    name,
    path: modulePath(path),
    url,
    branch,
    update: update as SubmoduleDefinition["update"],
  };
}

/** Parse complete `git config --no-includes --null --file <admitted .gitmodules> --list` output. */
export function parseSubmoduleDefinitions(raw: string): SubmoduleDefinition[] {
  const sections = new Map<string, Map<string, string>>();
  for (const item of records(raw)) {
    const delimiter = item.indexOf("\n");
    const key = delimiter < 0 ? item : item.slice(0, delimiter);
    if (!key.startsWith("submodule.")) continue;
    const match = /^submodule\.(.+)\.([a-z][a-z0-9-]*)$/.exec(key);
    if (!match || match[1].length > 4096 || hasControl(match[1])) fail("INVALID_CONFIG");
    const value = delimiter < 0 ? "" : item.slice(delimiter + 1);
    if (value.length > 4096 || hasControl(value)) fail("INVALID_CONFIG");
    const fields = sections.get(match[1]) ?? new Map<string, string>();
    if (fields.has(match[2])) fail("AMBIGUOUS_CONFIG");
    fields.set(match[2], value);
    sections.set(match[1], fields);
    if (sections.size > 1000) fail("OUTPUT_LIMIT");
  }
  const definitions = Array.from(sections, ([name, fields]) => definition(name, fields));
  const paths = new Set<string>();
  for (const item of definitions) {
    if (paths.has(item.path)) fail("AMBIGUOUS_CONFIG");
    paths.add(item.path);
  }
  return definitions;
}

export interface GitlinkObservation {
  readonly path: string;
  readonly oid: string;
  /** Tree records use stage0; index conflicts retain stages1/2/3 independently. */
  readonly stage: 0 | 1 | 2 | 3;
}

interface IndexObservation extends GitlinkObservation {
  readonly mode: string;
}

function gitEntry(item: string, source: "tree" | "index"): IndexObservation {
  const delimiter = item.indexOf("\t");
  if (delimiter < 0 || delimiter === item.length - 1) fail("INVALID_OBSERVATION");
  const [mode, second, third, extra] = item.slice(0, delimiter).split(" ");
  const object = source === "tree" ? third : second;
  if (
    extra !== undefined ||
    !["040000", "100644", "100755", "120000", "160000"].includes(mode) ||
    !oid.test(object ?? "")
  )
    fail("INVALID_OBSERVATION");
  if (source === "tree") {
    let expectedType = "blob";
    if (mode === "160000") expectedType = "commit";
    else if (mode === "040000") expectedType = "tree";
    if (second !== expectedType) fail("INVALID_OBSERVATION");
  } else if (!/^[0-3]$/.test(third ?? "")) fail("INVALID_OBSERVATION");
  return {
    mode,
    path: item.slice(delimiter + 1),
    oid: object!,
    stage: source === "tree" ? 0 : (Number(third) as GitlinkObservation["stage"]),
  };
}

function gitEntries(raw: string, source: "tree" | "index"): IndexObservation[] {
  const entries: IndexObservation[] = [];
  const selected = new Map<string, Set<number>>();
  for (const item of records(raw)) {
    const entry = gitEntry(item, source);
    const stages = selected.get(entry.path) ?? new Set<number>();
    if (stages.has(entry.stage) || (entry.stage === 0 && stages.size > 0) || stages.has(0))
      fail("AMBIGUOUS_INDEX");
    stages.add(entry.stage);
    selected.set(entry.path, stages);
    entries.push(entry);
  }
  return entries;
}

/** Parse complete fixed `ls-tree -r -z` or `ls-files --stage -z` records, with no recursion into children. */
export function parseSubmoduleGitlinks(
  raw: string,
  source: "tree" | "index",
): GitlinkObservation[] {
  return gitEntries(raw, source)
    .filter((entry) => entry.mode === "160000")
    .map((entry) => ({ path: modulePath(entry.path), oid: entry.oid, stage: entry.stage }));
}

export interface SubmoduleObservation {
  readonly path: string;
  readonly definition: SubmoduleDefinition | null;
  readonly recordedOid: string | null;
  /** Non-gitlink index modes at a configured/recorded module path remain visible, including mixed conflicts. */
  readonly index: readonly IndexObservation[];
  readonly indexConflicted: boolean;
}

/** Join only one admitted parent observation; this does not discover/register/open child repositories. */
export function observeSubmodules(
  config: string,
  tree: string,
  index: string,
): SubmoduleObservation[] {
  const definitions = parseSubmoduleDefinitions(config);
  const recorded = parseSubmoduleGitlinks(tree, "tree");
  const staged = gitEntries(index, "index");
  const rows = new Map<
    string,
    {
      path: string;
      definition: SubmoduleDefinition | null;
      recordedOid: string | null;
      index: IndexObservation[];
      indexConflicted: boolean;
    }
  >();
  const row = (path: string) => {
    let found = rows.get(path);
    if (!found) {
      found = { path, definition: null, recordedOid: null, index: [], indexConflicted: false };
      rows.set(path, found);
    }
    return found;
  };
  for (const item of definitions) row(item.path).definition = item;
  for (const item of recorded) row(item.path).recordedOid = item.oid;
  for (const item of staged) {
    if (item.mode === "160000") row(modulePath(item.path));
  }
  for (const item of staged) {
    if (!rows.has(item.path)) continue;
    modulePath(item.path);
    const target = row(item.path);
    target.index.push(item);
    target.indexConflicted ||= item.stage !== 0;
  }
  return Array.from(rows.values());
}
