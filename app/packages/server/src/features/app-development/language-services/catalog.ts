/**
 * The language servers Amble knows how to talk to. None ships with Amble and none is downloaded:
 * each is looked up on the host's computer and started only after someone allows it.
 */
export interface LanguageServerCandidate {
  name: string;
  args: readonly string[];
  /** Folders inside the project where this program may also be installed. */
  projectFolders: readonly string[];
}

export interface LanguageDefinition {
  id: "typescript" | "python" | "go" | "rust" | "c";
  /** File extension to the LSP languageId sent with the document. */
  extensions: Readonly<Record<string, string>>;
  servers: readonly LanguageServerCandidate[];
}

const NODE_BIN = ["node_modules/.bin"] as const;
const PYTHON_BIN = [".venv/bin", ".venv/Scripts", "node_modules/.bin"] as const;

export const LANGUAGES: readonly LanguageDefinition[] = [
  {
    id: "typescript",
    extensions: {
      ts: "typescript",
      mts: "typescript",
      cts: "typescript",
      tsx: "typescriptreact",
      js: "javascript",
      mjs: "javascript",
      cjs: "javascript",
      jsx: "javascriptreact",
    },
    servers: [{ name: "typescript-language-server", args: ["--stdio"], projectFolders: NODE_BIN }],
  },
  {
    id: "python",
    extensions: { py: "python", pyi: "python" },
    servers: [
      { name: "basedpyright-langserver", args: ["--stdio"], projectFolders: PYTHON_BIN },
      { name: "pyright-langserver", args: ["--stdio"], projectFolders: PYTHON_BIN },
      { name: "pylsp", args: [], projectFolders: PYTHON_BIN },
    ],
  },
  {
    id: "go",
    extensions: { go: "go" },
    servers: [{ name: "gopls", args: [], projectFolders: [] }],
  },
  {
    id: "rust",
    extensions: { rs: "rust" },
    servers: [{ name: "rust-analyzer", args: [], projectFolders: [] }],
  },
  {
    id: "c",
    extensions: { c: "c", h: "c", cc: "cpp", cpp: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp" },
    servers: [{ name: "clangd", args: [], projectFolders: [] }],
  },
];

/**
 * Keeps toolchains from fetching things on a server's behalf: a missing Go or Rust toolchain or
 * module is reported rather than downloaded.
 */
export const OFFLINE_ENV: Readonly<Record<string, string>> = {
  GOTOOLCHAIN: "local",
  GOPROXY: "off",
  CARGO_NET_OFFLINE: "true",
  RUSTUP_AUTO_INSTALL: "0",
};

export function languageForPath(
  file: string,
): { language: LanguageDefinition; languageId: string } | null {
  const extension = /\.([^./\\]+)$/.exec(file)?.[1]?.toLowerCase();
  if (!extension) return null;
  for (const language of LANGUAGES) {
    if (Object.hasOwn(language.extensions, extension))
      return { language, languageId: language.extensions[extension]! };
  }
  return null;
}
