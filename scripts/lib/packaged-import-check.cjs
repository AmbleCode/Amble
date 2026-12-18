'use strict';

// Fails a package whose own compiled code imports a file the packaging rules left out. An
// exclude glob that happens to match a source folder name otherwise ships an app that crashes
// at launch (a `conversations` rule met the `features/conversations` group on 2026-11-26).

const path = require('node:path');
const { posix } = path;

// First-party compiled output only: third-party packages carry optional and guarded requires.
const FIRST_PARTY = /^(?:dist|node_modules\/@getpaseo\/[^/]+\/dist)\/.*\.[cm]?js$/;

// Shipped as content, not run by the app: the web UI bundle, and library skills whose scripts
// import files the person creates when they use the skill.
const CONTENT = ['/server/web-ui/', '/server/skill-library/'];

const SUFFIXES = ['', '.js', '.cjs', '.mjs', '.json', '/index.js', '/index.cjs'];

/** Parsed, so module paths quoted in comments or code templates are not mistaken for imports. */
function relativeImports(name, source, ts) {
  const found = [];
  const add = (node) => {
    if (node && ts.isStringLiteralLike(node) && /^\.{1,2}\//.test(node.text)) found.push(node.text);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(name, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS));
  return found;
}

function findMissingImports(archive, asar, ts = require('typescript')) {
  const entries = new Set(
    asar.listPackage(archive).map((entry) => entry.replaceAll('\\', '/').replace(/^\/+/, '')),
  );
  const missing = [];
  for (const name of entries) {
    if (!FIRST_PARTY.test(name) || CONTENT.some((folder) => name.includes(folder))) continue;
    const source = asar.extractFile(archive, name.split('/').join(path.sep)).toString('utf8');
    for (const specifier of relativeImports(name, source, ts)) {
      const target = posix.normalize(posix.join(posix.dirname(name), specifier.split(/[?#]/)[0]));
      if (!SUFFIXES.some((suffix) => entries.has(target + suffix))) {
        missing.push({ from: name, specifier });
      }
    }
  }
  return missing;
}

// The build hook passes both modules: they are installed under app/, not beside this script.
function verifyPackagedImports(archive, asar = require('@electron/asar'), ts) {
  const missing = findMissingImports(archive, asar, ts);
  if (missing.length > 0) {
    const detail = missing
      .slice(0, 40)
      .map((entry) => `${entry.from} -> ${entry.specifier}`)
      .join('\n');
    throw new Error(
      `Packaged app imports ${missing.length} file(s) that were not packaged:\n${detail}`,
    );
  }
}

module.exports = { findMissingImports, verifyPackagedImports };
