import type { LanguageServiceResult } from "@getpaseo/protocol/language-services";
import { analyzeCode } from "../../agent-tools/code-intelligence/compiler.js";

/**
 * TypeScript and JavaScript without a language server: the same compiler worker behind the agents'
 * `code_intelligence` tool. It sees only the open buffer, runs no project code and needs no
 * permission: syntax problems, and definitions declared in this file.
 */
export async function basicResult(
  action: "diagnostics" | "definition",
  file: { path: string; content: string },
  position: { line: number; character: number } | undefined,
): Promise<Pick<LanguageServiceResult, "diagnostics" | "locations">> {
  const source = [{ path: file.path, content: file.content, revision: "buffer" }];
  if (action === "diagnostics") {
    const analysis = await analyzeCode(source, "diagnostics");
    return {
      diagnostics: analysis.diagnostics.map((item) => {
        const from = { line: item.line - 1, character: item.column - 1 };
        return {
          from,
          to: { line: from.line, character: from.character + 1 },
          severity: "error",
          message: item.message,
          source: "syntax",
        };
      }),
    };
  }
  const lines = file.content.split(/\r\n|\n|\r/);
  const word = position ? wordAt(lines[position.line] ?? "", position.character) : null;
  if (!word) return { locations: [] };
  const analysis = await analyzeCode(source, "symbols", word);
  return {
    locations: analysis.symbols.map((symbol) => ({
      path: file.path,
      line: symbol.line - 1,
      character: symbol.column - 1,
      preview: lines[symbol.line - 1]?.trim().slice(0, 200),
    })),
  };
}

export function wordAt(line: string, character: number): string | null {
  for (const match of line.matchAll(/[A-Za-z_$][\w$]*/g)) {
    if (match.index <= character && character <= match.index + match[0].length) return match[0];
  }
  return null;
}
