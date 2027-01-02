import { z } from "zod";

/**
 * Language services for the file editor: completion, hover, go to definition, references and
 * diagnostics from a language server on the host's computer. Only hosts that advertise
 * `server_info.features.languageServices` are sent these.
 */

/** Files above this stay editable but get no language features; it bounds what a phone uploads. */
export const LANGUAGE_DOCUMENT_MAX_CHARS = 512 * 1024;

const SUPPORTED_FILES = /\.(?:[mc]?[jt]s|[jt]sx|pyi?|go|rs|c|h|cc|cpp|cxx|hpp|hh)$/i;

/** Lets a client send nothing for files the host has no language for. */
export function languageServiceSupports(path: string): boolean {
  return SUPPORTED_FILES.test(path);
}

const Position = z.object({
  /** Zero-based line and UTF-16 column. */
  line: z.number().int().nonnegative(),
  character: z.number().int().nonnegative(),
});

const Document = z.object({
  version: z.number().int().nonnegative(),
  /** The whole text, sent once. */
  content: z.string().max(LANGUAGE_DOCUMENT_MAX_CHARS).optional(),
  /** Or one splice over the version the host already holds. */
  change: z
    .object({
      baseVersion: z.number().int().nonnegative(),
      from: z.number().int().nonnegative(),
      to: z.number().int().nonnegative(),
      insert: z.string().max(LANGUAGE_DOCUMENT_MAX_CHARS),
    })
    .optional(),
});

export const LanguageServiceRequestSchema = z.object({
  type: z.literal("workspace.language.request"),
  requestId: z.string(),
  cwd: z.string(),
  path: z.string(),
  action: z.enum([
    "status",
    "allow",
    "forget",
    "completion",
    "hover",
    "definition",
    "references",
    "diagnostics",
  ]),
  position: Position.optional(),
  document: Document.optional(),
  /** `allow` only: the program the person was shown. The host refuses any other. */
  executable: z.string().optional(),
});

const LocationSchema = z.object({
  /** Relative to the request's `cwd`. */
  path: z.string(),
  line: z.number(),
  character: z.number(),
  preview: z.string().optional(),
});

const ResultSchema = z.object({
  /** ready, ask, missing, unsupported, blocked, content_needed or error. */
  state: z.string(),
  /** Built-in TypeScript/JavaScript features are answering instead of a language server. */
  basic: z.boolean().optional(),
  server: z
    .object({
      name: z.string(),
      executable: z.string(),
      /** project: inside this folder. computer: on the host's PATH. */
      source: z.string(),
    })
    .optional(),
  /** The programs looked for when none was found. */
  lookedFor: z.array(z.string()).optional(),
  completions: z
    .array(
      z.object({
        label: z.string(),
        kind: z.string().optional(),
        detail: z.string().optional(),
        insertText: z.string().optional(),
        /** Column on the cursor's line where the replaced text starts. */
        start: z.number().optional(),
      }),
    )
    .optional(),
  hover: z.string().optional(),
  locations: z.array(LocationSchema).optional(),
  /** Results in files outside `cwd`, which are not returned. */
  outside: z.number().optional(),
  diagnostics: z
    .array(
      z.object({
        from: Position,
        to: Position,
        severity: z.string(),
        message: z.string(),
        source: z.string().optional(),
      }),
    )
    .optional(),
});

export const LanguageServiceResponseSchema = z.object({
  type: z.literal("workspace.language.response"),
  payload: z.object({ requestId: z.string(), result: ResultSchema }),
});

export type LanguageServiceRequest = z.infer<typeof LanguageServiceRequestSchema>;
export type LanguageServiceResponse = z.infer<typeof LanguageServiceResponseSchema>;
export type LanguageServiceResult = z.infer<typeof ResultSchema>;
