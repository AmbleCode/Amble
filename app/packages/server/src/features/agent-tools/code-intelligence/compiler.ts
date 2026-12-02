import { Worker } from "node:worker_threads";
import type { CodeAnalysis, CodeSource } from "./contracts.js";
import { CodeIntelligenceError } from "./contracts.js";

// A static worker, not project code. The compiler host below can only see supplied
// snapshots; no tsconfig, plugins, libraries, imports or ambient filesystem reads.
const workerSource = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  let ts;
  try { ts = (await import(workerData.compiler)).default; }
  catch { parentPort.postMessage({ error: 'CODE_INTELLIGENCE_UNSUPPORTED' }); return; }
  const result = {
    coverage: 'syntax-only-selected-files', semanticAnalysis: false,
    importResolution: false, typecheck: 'not-performed', truncated: false,
    files: workerData.sources.map(({path, revision}) => ({path, revision})),
    symbols: [], diagnostics: []
  };
  const messages = {1005:'Expected a syntax token.',1109:'Expected an expression.',
    1128:'Expected a declaration or statement.',1160:'Unterminated template literal.',
    1002:'Unterminated string literal.',1010:'Unterminated comment.'};
  let visited = 0;
  for (const source of workerData.sources) {
    const kind = /\\.tsx$/i.test(source.path) ? ts.ScriptKind.TSX :
      /\\.jsx$/i.test(source.path) ? ts.ScriptKind.JSX :
      /\\.[cm]?js$/i.test(source.path) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
    const file = ts.createSourceFile(source.path, source.content, ts.ScriptTarget.Latest, true, kind);
    const options = { noLib:true, noResolve:true, allowJs:true, checkJs:false, target:ts.ScriptTarget.Latest };
    const host = { getSourceFile:name => name === source.path ? file : undefined,
      getDefaultLibFileName:() => '', writeFile:() => {}, getCurrentDirectory:() => '',
      getDirectories:() => [], fileExists:name => name === source.path,
      readFile:() => undefined, getCanonicalFileName:name => name,
      useCaseSensitiveFileNames:() => true, getNewLine:() => '\\n' };
    if (workerData.action === 'diagnostics') {
      const program = ts.createProgram([source.path], options, host);
      for (const diagnostic of program.getSyntacticDiagnostics(file)) {
        if (result.diagnostics.length >= 100) { result.truncated = true; break; }
        const pos = file.getLineAndCharacterOfPosition(diagnostic.start || 0);
        result.diagnostics.push({path:source.path,line:pos.line+1,column:pos.character+1,
          code:diagnostic.code,message:messages[diagnostic.code] || 'Syntax error.'});
      }
      continue;
    }
    const stack = [{node:file,scope:'module'}];
    while (stack.length) {
      if (++visited > 30000 || result.symbols.length >= 100) {result.truncated=true;break;}
      const {node,scope} = stack.pop();
      const declaration = ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node) || ts.isModuleDeclaration(node) ||
        ts.isVariableDeclaration(node) || ts.isParameter(node) ||
        ts.isMethodDeclaration(node) || ts.isPropertyDeclaration(node) ||
        ts.isPropertySignature(node) || ts.isMethodSignature(node) || ts.isBindingElement(node);
      let nextScope = scope;
      if (declaration && node.name && ts.isIdentifier(node.name)) {
        const name = node.name.text;
        if (name.length <= 100 && /^[A-Za-z_$][\\w$]*$/.test(name) &&
            (!workerData.name || name === workerData.name)) {
          const pos = file.getLineAndCharacterOfPosition(node.name.getStart(file));
          result.symbols.push({name,kind:ts.SyntaxKind[node.kind],path:source.path,
            line:pos.line+1,column:pos.character+1,scope});
        }
        if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) ||
            ts.isInterfaceDeclaration(node) || ts.isModuleDeclaration(node) || ts.isMethodDeclaration(node))
          nextScope = (scope + '/' + (/^[A-Za-z_$][\\w$]*$/.test(name) ? name.slice(0,100) : 'anonymous')).slice(0,240);
      }
      if (ts.isBlock(node)) { const pos=file.getLineAndCharacterOfPosition(node.getStart(file));
        nextScope=(nextScope+'/block@'+(pos.line+1)+':'+(pos.character+1)).slice(0,240); }
      const children=[]; ts.forEachChild(node, child => { children.push(child); });
      for (let i=children.length-1;i>=0;i--) stack.push({node:children[i],scope:nextScope});
    }
  }
  parentPort.postMessage({result});
})().catch(() => parentPort.postMessage({error:'CODE_INTELLIGENCE_UNAVAILABLE'}));
`;

export async function analyzeCode(
  sources: CodeSource[],
  action: "symbols" | "diagnostics",
  name?: string,
  signal?: AbortSignal,
  compiler = resolveCompiler(),
): Promise<CodeAnalysis> {
  if (signal?.aborted) throw new CodeIntelligenceError("CODE_INTELLIGENCE_CANCELLED");
  const worker = new Worker(workerSource, {
    eval: true,
    workerData: { sources, action, name, compiler },
    resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 4 },
  });
  try {
    return await new Promise<CodeAnalysis>((resolve, reject) => {
      const abort = () => reject(new CodeIntelligenceError("CODE_INTELLIGENCE_CANCELLED"));
      const timer = setTimeout(
        () => reject(new CodeIntelligenceError("CODE_INTELLIGENCE_LIMIT")),
        3000,
      );
      signal?.addEventListener("abort", abort, { once: true });
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
      };
      worker.once("message", (message: { error?: string; result?: CodeAnalysis }) => {
        cleanup();
        if (message.error || !message.result)
          reject(
            new CodeIntelligenceError(
              message.error === "CODE_INTELLIGENCE_UNSUPPORTED"
                ? "CODE_INTELLIGENCE_UNSUPPORTED"
                : "CODE_INTELLIGENCE_UNAVAILABLE",
            ),
          );
        else resolve(message.result);
      });
      worker.once("error", () => {
        cleanup();
        reject(new CodeIntelligenceError("CODE_INTELLIGENCE_UNAVAILABLE"));
      });
      worker.once("exit", () => {
        cleanup();
        reject(new CodeIntelligenceError("CODE_INTELLIGENCE_UNAVAILABLE"));
      });
    });
  } finally {
    await worker.terminate();
  }
}

function resolveCompiler(): string {
  try {
    return import.meta.resolve("typescript");
  } catch {
    throw new CodeIntelligenceError("CODE_INTELLIGENCE_UNSUPPORTED");
  }
}
