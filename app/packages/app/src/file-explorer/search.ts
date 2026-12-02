export type FileSearchMode = "files" | "text";

export interface FileSearchMatch {
  path: string;
  line?: number;
  column?: number;
  length?: number;
  preview?: string;
}

export interface FileSearchResponse {
  results: FileSearchMatch[];
  scanned: number;
  skipped: number;
  truncated: boolean;
  /** Local aggregation only; the existing host response contract is unchanged. */
  unavailableModes?: FileSearchMode[];
}

export interface WorkspaceSearchQuery {
  cwd: string;
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}

interface WorkspaceSearchClient {
  searchFiles(
    input: WorkspaceSearchQuery & { mode: FileSearchMode; limit: number },
  ): Promise<FileSearchResponse>;
}

const COMBINED_RESULT_LIMIT = 250;

/** Two bounded, independently authorized searches within the same approved root. */
export async function searchWorkspaceNamesAndContents(
  client: WorkspaceSearchClient,
  { cwd, query, matchCase, wholeWord, regex }: WorkspaceSearchQuery,
): Promise<FileSearchResponse> {
  const modes: FileSearchMode[] = ["files", "text"];
  const responses = await Promise.allSettled(
    modes.map((mode) =>
      Promise.resolve().then(() =>
        client.searchFiles({
          cwd,
          query,
          matchCase,
          wholeWord,
          regex,
          mode,
          limit: COMBINED_RESULT_LIMIT / 2,
        }),
      ),
    ),
  );
  const unavailableModes: FileSearchMode[] = [];
  const matches: FileSearchMatch[] = [];
  let scanned = 0;
  let skipped = 0;
  let truncated = false;
  responses.forEach((response, index) => {
    if (response.status === "rejected") {
      unavailableModes.push(modes[index]);
      return;
    }
    scanned += response.value.scanned;
    skipped += response.value.skipped;
    truncated ||= response.value.truncated;
    matches.push(...response.value.results);
  });
  // A content hit already opens the same file at a useful location. Keep distinct
  // content locations, but don't repeat the file as a second name-only result.
  const contentPaths = new Set(
    matches.filter((match) => match.line !== undefined).map((match) => match.path),
  );
  const seen = new Set<string>();
  const results = matches.filter((match) => {
    if (match.line === undefined && contentPaths.has(match.path)) return false;
    const key = JSON.stringify([match.path, match.line ?? null, match.column ?? null]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  truncated ||= results.length > COMBINED_RESULT_LIMIT;
  return {
    results: results.slice(0, COMBINED_RESULT_LIMIT),
    scanned,
    skipped,
    truncated,
    unavailableModes,
  };
}

export type FileSearchStatus = "idle" | "loading" | "error" | "empty" | "results";

export interface FileSearchState {
  status: FileSearchStatus;
  query: string;
  results: FileSearchMatch[];
  truncated: boolean;
  skipped: number;
  scanned: number;
  error: string | null;
  unavailableModes?: FileSearchMode[];
}

export interface FileSearchSession {
  token: number;
  state: FileSearchState;
}

export type FileSearchAction =
  | { type: "start"; token: number; query: string }
  | { type: "resolve"; token: number; response: FileSearchResponse }
  | { type: "fail"; token: number; message: string }
  | { type: "reset"; token: number };

export interface FileSearchHighlight {
  index: number;
  length: number;
}

export interface FileSearchSnippetSegment {
  text: string;
  highlighted: boolean;
}

export interface FileSearchHighlightOptions {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export const initialFileSearchState: FileSearchState = {
  status: "idle",
  query: "",
  results: [],
  truncated: false,
  skipped: 0,
  scanned: 0,
  error: null,
};

export function initialFileSearchSession(): FileSearchSession {
  return { token: 0, state: initialFileSearchState };
}

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && /[A-Za-z0-9_]/.test(character);
}

function hasWordBoundaries(text: string, index: number, length: number): boolean {
  return (
    !isWordCharacter(index > 0 ? text[index - 1] : undefined) &&
    !isWordCharacter(index + length < text.length ? text[index + length] : undefined)
  );
}

export function findSearchHighlight(
  text: string,
  options: FileSearchHighlightOptions,
): FileSearchHighlight | null {
  const { query, matchCase, wholeWord, regex } = options;
  if (!query) return null;
  if (regex) {
    let pattern: RegExp;
    try {
      pattern = new RegExp(query, matchCase ? "g" : "gi");
    } catch {
      return null;
    }
    for (;;) {
      const match = pattern.exec(text);
      if (!match) return null;
      if (!wholeWord || hasWordBoundaries(text, match.index, match[0].length)) {
        return { index: match.index, length: Math.max(1, match[0].length) };
      }
      if (pattern.lastIndex <= match.index) pattern.lastIndex = match.index + 1;
    }
  }
  const haystack = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  let start = 0;
  while (start <= haystack.length) {
    const index = haystack.indexOf(needle, start);
    if (index < 0) return null;
    if (!wholeWord || hasWordBoundaries(text, index, needle.length)) {
      return { index, length: needle.length };
    }
    start = index + Math.max(1, needle.length);
  }
  return null;
}

export function buildSearchSnippet(
  match: FileSearchMatch,
  options: FileSearchHighlightOptions,
): FileSearchSnippetSegment[] | null {
  if (match.preview === undefined) return null;
  const highlight = findSearchHighlight(match.preview, options);
  if (!highlight) return [{ text: match.preview, highlighted: false }];
  return [
    { text: match.preview.slice(0, highlight.index), highlighted: false },
    {
      text: match.preview.slice(highlight.index, highlight.index + highlight.length),
      highlighted: true,
    },
    { text: match.preview.slice(highlight.index + highlight.length), highlighted: false },
  ].filter((segment) => segment.text.length > 0);
}

export interface FileSearchSnippetParts {
  before: string;
  match: string;
  after: string;
}

export function splitSearchSnippet(
  match: FileSearchMatch,
  options: FileSearchHighlightOptions,
): FileSearchSnippetParts | null {
  if (match.preview === undefined) return null;
  const highlight = findSearchHighlight(match.preview, options);
  if (!highlight) return { before: match.preview, match: "", after: "" };
  return {
    before: match.preview.slice(0, highlight.index),
    match: match.preview.slice(highlight.index, highlight.index + highlight.length),
    after: match.preview.slice(highlight.index + highlight.length),
  };
}

export function formatSearchResultLabel(match: FileSearchMatch): string {
  return typeof match.line === "number" ? `${match.path}:${match.line}` : match.path;
}

export function reduceFileSearch(
  session: FileSearchSession,
  action: FileSearchAction,
): FileSearchSession {
  switch (action.type) {
    case "start":
      return {
        token: action.token,
        state: {
          status: "loading",
          query: action.query,
          results: [],
          truncated: false,
          skipped: 0,
          scanned: 0,
          error: null,
        },
      };
    case "resolve": {
      if (action.token !== session.token) return session;
      const { response } = action;
      return {
        token: session.token,
        state: {
          status: response.results.length > 0 ? "results" : "empty",
          query: session.state.query,
          results: response.results,
          truncated: response.truncated,
          skipped: response.skipped,
          scanned: response.scanned,
          error: null,
          ...(response.unavailableModes ? { unavailableModes: response.unavailableModes } : {}),
        },
      };
    }
    case "fail": {
      if (action.token !== session.token) return session;
      return {
        token: session.token,
        state: {
          ...session.state,
          status: "error",
          results: [],
          truncated: false,
          skipped: 0,
          scanned: 0,
          error: action.message,
        },
      };
    }
    case "reset":
      return { token: action.token, state: initialFileSearchState };
    default:
      return session;
  }
}
