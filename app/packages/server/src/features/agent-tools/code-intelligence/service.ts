import {
  assertDeveloperSourceAccess,
  readExplorerFile,
} from "../../../server/file-explorer/service.js";
import { isDeveloperSourcePath } from "../../../server/file-explorer/developer-source-policy.js";
import { analyzeCode } from "./compiler.js";
import {
  CodeIntelligenceError,
  CodeIntelligenceInput,
  type CodeIntelligenceAccess,
  type CodeSource,
} from "./contracts.js";

/** One host-owned instance bounds concurrent work; no cache, watcher or provider. */
export function createCodeIntelligenceService(compiler?: string) {
  let active = 0;
  return {
    async inspect(access: CodeIntelligenceAccess | null, input: unknown, signal?: AbortSignal) {
      const authorize = async () => {
        if (signal?.aborted) throw new CodeIntelligenceError("CODE_INTELLIGENCE_CANCELLED");
        if (!access || !(await access.authorize()))
          throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
      };
      await authorize();
      const parsed = CodeIntelligenceInput.safeParse(input);
      if (!parsed.success) throw new CodeIntelligenceError("CODE_INTELLIGENCE_INVALID");
      const request = parsed.data;
      if (
        request.files.some((file) => !isDeveloperSourcePath(file) || !/\.[cm]?[jt]sx?$/i.test(file))
      )
        throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
      if (active >= 2) throw new CodeIntelligenceError("CODE_INTELLIGENCE_LIMIT");
      active++;
      try {
        const sources: CodeSource[] = [];
        let total = 0;
        for (const file of new Set(request.files)) {
          await authorize();
          if (access!.authorizePath && !(await access!.authorizePath(file)))
            throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
          try {
            await assertDeveloperSourceAccess(
              { root: access!.root, relativePath: file },
              false,
              65536,
            );
            const result = await readExplorerFile({
              root: access!.root,
              relativePath: file,
              maxBytes: 65536,
            });
            await authorize();
            if (access!.authorizePath && !(await access!.authorizePath(file)))
              throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
            if (result.encoding !== "utf-8" || result.content === undefined)
              throw new CodeIntelligenceError("CODE_INTELLIGENCE_UNSUPPORTED");
            total += result.size;
            if (total > 262144) throw new CodeIntelligenceError("CODE_INTELLIGENCE_LIMIT");
            sources.push({ path: file, content: result.content, revision: result.revision });
          } catch (error) {
            if (error instanceof CodeIntelligenceError) throw error;
            throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
          }
        }
        const result = await analyzeCode(sources, request.action, request.name, signal, compiler);
        for (const source of sources) {
          await authorize();
          try {
            await assertDeveloperSourceAccess(
              { root: access!.root, relativePath: source.path },
              false,
              65536,
            );
          } catch {
            throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
          }
          if (access!.authorizePath && !(await access!.authorizePath(source.path)))
            throw new CodeIntelligenceError("CODE_INTELLIGENCE_DENIED");
        }
        await authorize();
        return result;
      } finally {
        active--;
      }
    },
  };
}

export type CodeIntelligenceService = ReturnType<typeof createCodeIntelligenceService>;
