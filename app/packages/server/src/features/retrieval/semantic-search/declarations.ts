import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { SemanticSearchError } from "./contracts.js";

export interface DeclarationSpan {
  line: number;
  endLine: number;
  name: string;
}
// Reuses the installed TypeScript parser and the existing code-intelligence
// static-worker pattern. Only the supplied snapshot is parsed; no project runs.
const workerSource = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const ts = (await import(workerData.compiler)).default;
  const kind = /\\.tsx$/i.test(workerData.path) ? ts.ScriptKind.TSX :
    /\\.jsx$/i.test(workerData.path) ? ts.ScriptKind.JSX :
    /\\.[cm]?js$/i.test(workerData.path) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const file = ts.createSourceFile(workerData.path, workerData.text, ts.ScriptTarget.Latest, true, kind);
  const stack = [file], spans = [];
  let visited = 0;
  while (stack.length) {
    if (++visited > 20000 || spans.length >= 256) { parentPort.postMessage({ limited:true }); return; }
    const node = stack.pop();
    const declaration = ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) ||
      ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isClassDeclaration(node);
    if (declaration) {
      const candidate = node.name || (ts.isVariableDeclaration(node.parent) ? node.parent.name : undefined);
      const name = candidate && ts.isIdentifier(candidate) ? candidate.text.slice(0,100) : '';
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
      const endLine = file.getLineAndCharacterOfPosition(Math.max(node.getStart(file), node.end-1)).line + 1;
      spans.push({line,endLine,name});
    }
    const children = []; ts.forEachChild(node, child => { children.push(child); });
    for (let index=children.length-1;index>=0;index--) stack.push(children[index]);
  }
  parentPort.postMessage({spans});
})().catch(() => parentPort.postMessage({error:true}));
`;
export async function declarationSpans(
  file: string,
  text: string,
  signal: AbortSignal,
): Promise<DeclarationSpan[]> {
  if (signal.aborted) throw new SemanticSearchError("SEMANTIC_SEARCH_CANCELLED");
  if (!/\.[cm]?[jt]sx?$/i.test(file)) return [];
  if (Buffer.byteLength(text) > 65536)
    throw new SemanticSearchError("SEMANTIC_SEARCH_CHUNKING_LIMIT");
  let compiler: string;
  try {
    compiler = import.meta.resolve("typescript");
  } catch {
    throw new SemanticSearchError("SEMANTIC_SEARCH_CHUNKING_UNAVAILABLE");
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(3000)]);
  const worker = new Worker(workerSource, {
    eval: true,
    workerData: { compiler, path: file, text },
    resourceLimits: { maxOldGenerationSizeMb: 96, stackSizeMb: 4 },
  });
  try {
    const [message] = (await once(worker, "message", { signal: deadline })) as [
      { spans?: DeclarationSpan[]; limited?: boolean; error?: boolean },
    ];
    if (message.limited) throw new SemanticSearchError("SEMANTIC_SEARCH_CHUNKING_LIMIT");
    if (message.error || !Array.isArray(message.spans))
      throw new SemanticSearchError("SEMANTIC_SEARCH_CHUNKING_UNAVAILABLE");
    return message.spans;
  } catch (error) {
    if (signal.aborted) throw new SemanticSearchError("SEMANTIC_SEARCH_CANCELLED");
    if (error instanceof SemanticSearchError) throw error;
    throw new SemanticSearchError(
      deadline.aborted ? "SEMANTIC_SEARCH_CHUNKING_LIMIT" : "SEMANTIC_SEARCH_CHUNKING_UNAVAILABLE",
    );
  } finally {
    await worker.terminate();
  }
}
