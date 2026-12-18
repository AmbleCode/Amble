// Parse source metadata only. Never compile, import or execute extension entries.
import { readFileSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import path from 'node:path';

const request = JSON.parse(readFileSync(0, 'utf8'));
const hostRequire = createRequire(path.join(request.root, 'app/package.json'));
const ts = hostRequire('typescript');
const semver = hostRequire('semver');
const parse = (name) =>
  ts.createSourceFile(
    name,
    readFileSync(path.join(request.root, name), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
const constants = new Map();
function arrayValue(node) {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node))
    return arrayValue(node.expression);
  if (ts.isIdentifier(node) && constants.has(node.text)) return constants.get(node.text);
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.flatMap((item) => {
      if (ts.isStringLiteral(item)) return [item.text];
      if (ts.isSpreadElement(item)) return arrayValue(item.expression);
      if (ts.isIdentifier(item) && constants.has(item.text)) {
        const value = constants.get(item.text);
        return Array.isArray(value) ? value : [value];
      }
      throw new Error('DELIVERY_HOST_MODULE_SHAPE_CHANGED');
    });
  }
  throw new Error('DELIVERY_HOST_MODULE_SHAPE_CHANGED');
}
// Literal arrays and string aliases in the host module maps. Computed lists are
// reconstructed below from the constants they are built from.
function collectConstants(name) {
  const source = parse(name);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
      if (ts.isStringLiteral(declaration.initializer)) {
        constants.set(declaration.name.text, declaration.initializer.text);
        continue;
      }
      try {
        constants.set(declaration.name.text, arrayValue(declaration.initializer));
      } catch {
        // A computed constant is reconstructed from the arrays it names.
      }
    }
  }
}
collectConstants('app/packages/plugin/src/sdk-names.ts');
collectConstants('app/packages/server/src/server/plugins/plugin-sdk-specifiers.ts');
const sdkNames = constants.get('PLUGIN_SDK_PACKAGE_NAMES');
const canonicalSpecifiers = constants.get('CANONICAL_PLUGIN_SDK_SPECIFIERS');
if (!Array.isArray(sdkNames) || !Array.isArray(canonicalSpecifiers)) {
  throw new Error('DELIVERY_HOST_MODULE_SHAPE_CHANGED');
}
// `PLUGIN_SDK_SPECIFIERS` is a flatMap over every accepted SDK package name.
constants.set(
  'PLUGIN_SDK_SPECIFIERS',
  sdkNames.flatMap((name) =>
    canonicalSpecifiers.map((specifier) => name + specifier.slice('@getpaseo/plugin'.length)),
  ),
);
const esbuildSource = parse('app/packages/server/src/server/plugins/compiler-esbuild.ts');
let serverModules;
for (const statement of esbuildSource.statements) {
  if (!ts.isVariableStatement(statement)) continue;
  for (const declaration of statement.declarationList.declarations) {
    if (ts.isIdentifier(declaration.name) && declaration.name.text === 'SERVER_HOST_MODULES') {
      serverModules = arrayValue(declaration.initializer);
    }
  }
}
const compiler = parse('app/packages/server/src/server/plugins/compiler-build.ts');
let clientModules;
function findExternal(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(compiler) === 'external') {
    if (!ts.isConditionalExpression(node.initializer)) {
      throw new Error('DELIVERY_HOST_MODULE_SHAPE_CHANGED');
    }
    clientModules = arrayValue(node.initializer.whenTrue);
  }
  ts.forEachChild(node, findExternal);
}
findExternal(compiler);
if (!clientModules || !serverModules) throw new Error('DELIVERY_HOST_MODULE_SHAPE_CHANGED');
for (const name of ['PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS', 'PLUGIN_SERVER_ONLY_SDK_SPECIFIERS']) {
  if (!constants.has(name)) throw new Error('DELIVERY_HOST_MODULE_SHAPE_CHANGED');
}
if (!semver.valid(request.target.ambleVersion) || !semver.valid(request.target.foundationVersion)) {
  throw new Error('DELIVERY_TARGET_VERSION_INVALID');
}

function imports(source) {
  const result = [];
  function add(node, typeOnly) {
    if (!node || !ts.isStringLiteralLike(node)) {
      result.push({ specifier: null, typeOnly: false });
    } else result.push({ specifier: node.text, typeOnly });
  }
  function typeBindings(bindings) {
    return (
      bindings &&
      (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
      bindings.elements.length > 0 &&
      bindings.elements.every((item) => item.isTypeOnly)
    );
  }
  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      add(
        node.moduleSpecifier,
        !!node.importClause?.isTypeOnly ||
          (!node.importClause?.name && !!typeBindings(node.importClause?.namedBindings)),
      );
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(node.moduleSpecifier, node.isTypeOnly || !!typeBindings(node.exportClause));
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.argument.literal, true);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression, node.isTypeOnly);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      add(node.arguments[0], false);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const reference of source.referencedFiles) {
    result.push({ specifier: reference.fileName, typeOnly: true, reference: true });
  }
  return result;
}

function inspect(product) {
  const edges = [];
  const errors = [];
  const members = new Set(product.members);
  // Reviewed, hash-pinned third-party bundles (delivery.py checks the bytes) are not import-scanned.
  const reviewedRuntime = new Set(product.reviewedRuntime ?? []);
  const reviewedDynamicImports = new Set(product.reviewedDynamicImports ?? []);
  for (const name of members) {
    if (!/\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/u.test(name)) continue;
    if (reviewedRuntime.has(name)) continue;
    const source = parse(`${product.directory}/${name}`);
    for (const diagnostic of source.parseDiagnostics) {
      errors.push({ code: 'DELIVERY_SOURCE_SYNTAX', file: name, diagnostic: diagnostic.code });
    }
    const runtime =
      name.startsWith('server/') || name.startsWith('index.server.')
        ? 'server'
        : name.startsWith('shared/')
          ? 'shared'
          : 'client';
    const hostModules =
      runtime === 'server'
        ? serverModules
        : runtime === 'shared'
          ? // Every SDK package name the host compiler accepts (@getpaseo, @amble and @lyre).
            [...sdkNames, 'zod']
          : clientModules;
    for (const edge of imports(source)) {
      edges.push({ file: name, runtime, ...edge });
      const specifier = edge.specifier;
      const clientOnly = constants.get('PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS');
      const serverOnly = constants.get('PLUGIN_SERVER_ONLY_SDK_SPECIFIERS');
      if (
        (runtime !== 'client' && clientOnly.includes(specifier)) ||
        (runtime !== 'server' && serverOnly.includes(specifier))
      ) {
        errors.push({ code: 'DELIVERY_RUNTIME_BOUNDARY', file: name, specifier });
      }
      if (specifier === null) {
        if (!reviewedDynamicImports.has(name))
          errors.push({ code: 'DELIVERY_DYNAMIC_IMPORT_UNQUALIFIED', file: name });
      } else if (specifier.startsWith('.') || edge.reference) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(name), specifier));
        const candidates = [
          base,
          ...['.ts', '.tsx', '.js', '.mjs', '.json'].map((ext) => base + ext),
          ...['.ts', '.tsx', '.js'].map((ext) => `${base}/index${ext}`),
        ];
        // The host compiler permits JS extensions to resolve TypeScript source.
        if (/\.[cm]?js$/u.test(base))
          candidates.push(base.replace(/\.[cm]?js$/u, '.ts'), base.replace(/\.js$/u, '.tsx'));
        if (base.startsWith('../') || !candidates.some((candidate) => members.has(candidate))) {
          errors.push({ code: 'DELIVERY_MEMBER_DEPENDENCY_MISSING', file: name, specifier });
        }
      } else if (
        !edge.typeOnly &&
        !hostModules.includes(specifier) &&
        !(runtime === 'server' && isBuiltin(specifier))
      ) {
        errors.push({ code: 'DELIVERY_DEPENDENCY_UNQUALIFIED', file: name, specifier });
      }
    }
  }
  const requirements = product.requirements ?? {};
  const productRangeCompatible =
    !requirements.lyre || semver.satisfies(request.target.ambleVersion, requirements.lyre);
  const foundationRange = requirements.amble ?? requirements.paseo ?? '<0.8.0';
  const foundation = semver.parse(request.target.foundationVersion);
  const foundationRangeCompatible =
    !!foundation &&
    (semver.satisfies(foundation, foundationRange) ||
      semver.satisfies(
        `${foundation.major}.${foundation.minor}.${foundation.patch}`,
        foundationRange,
      ));
  if (requirements.lyre && !semver.validRange(requirements.lyre)) {
    errors.push({ code: 'DELIVERY_PRODUCT_RANGE_INVALID' });
  }
  if (!semver.validRange(foundationRange))
    errors.push({ code: 'DELIVERY_FOUNDATION_RANGE_INVALID' });
  return {
    id: product.id,
    productRangeCompatible,
    foundationRangeCompatible,
    requiredCapabilities: requirements.capabilities ?? [],
    errors,
    imports: edges,
  };
}
process.stdout.write(
  JSON.stringify({
    parser: { typescript: ts.version, semver: hostRequire('semver/package.json').version },
    hostModules: { client: clientModules, server: serverModules },
    products: request.products.map(inspect),
  }),
);
