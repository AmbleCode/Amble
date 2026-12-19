// Loads the built protocol package (dist/) with the live zod schema objects, for the generator
// and the differential sampler.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const crateRoot = dirname(fileURLToPath(import.meta.url));
const protocolRoot = resolve(crateRoot, "../../packages/protocol");
const distRoot = join(protocolRoot, "dist");
const srcRoot = join(protocolRoot, "src");

// zod's superRefine() closes over the user's function, so it cannot be read back at runtime.
// Keep a reference to it while the schemas are being built.
const superRefineTail = /return fn\(payload\.value, payload\);\s*\}, params\);\s*return ch;/;
registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    if (!url.endsWith("/zod/v4/core/api.js")) return result;
    const source = String(result.source);
    if (!superRefineTail.test(source)) {
      throw new Error("zod's _superRefine changed shape; update app/rust/protocol/load.mjs");
    }
    return {
      ...result,
      source: source.replace(
        superRefineTail,
        "return fn(payload.value, payload);\n    }, params);\n    ch._zod.userFn = fn;\n    return ch;",
      ),
    };
  },
});

function listModules(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : listModules(path);
    return entry.name.endsWith(".js") ? [path] : [];
  });
}

/** Modules in dependency order, so a shared schema is attributed to the file that defines it. */
function topologicalOrder(files, text) {
  const known = new Set(files);
  const done = new Set();
  const order = [];
  const visit = (file) => {
    if (done.has(file)) return;
    done.add(file);
    for (const match of text.get(file).matchAll(/(?:from|import)\s+"(\.{1,2}\/[^"]+)"/g)) {
      const dependency = resolve(dirname(file), match[1]);
      if (known.has(dependency)) visit(dependency);
    }
    order.push(file);
  };
  files.forEach(visit);
  return order;
}

const buildsSchema =
  /\bz\.(object|strictObject|looseObject|union|discriminatedUnion|enum|array|record)\(/;

export const isSchema = (value) => Boolean(value?._zod?.def);

export async function loadSchemas() {
  if (!existsSync(distRoot)) {
    throw new Error(
      "Build @getpaseo/protocol first (npm run build --workspace=@getpaseo/protocol)",
    );
  }
  const sourceOf = (file) => relative(distRoot, file).split(sep).join("/").replace(/\.js$/, ".ts");
  const files = listModules(distRoot)
    .filter((file) => existsSync(join(srcRoot, sourceOf(file))))
    .sort((a, b) => (sourceOf(a) < sourceOf(b) ? -1 : 1));
  const text = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));

  const modules = [];
  const claimed = new Set();
  const containers = [];
  const factories = [];
  for (const file of topologicalOrder(files, text)) {
    const namespace = await import(pathToFileURL(file).href);
    const source = sourceOf(file);
    const exports = [];
    for (const name of Object.keys(namespace).sort()) {
      const value = namespace[name];
      // A schema built from runtime arguments cannot be generated; it is only listed.
      if (typeof value === "function" && !isSchema(value) && buildsSchema.test(String(value))) {
        if (text.get(file).includes(String(value))) factories.push(`${source}: ${name}`);
      }
      // A re-export is the same object, already claimed by the defining module.
      if (isSchema(value)) {
        if (!claimed.has(value)) exports.push({ name, schema: value });
        claimed.add(value);
      } else {
        containers.push({ exports, name, value });
      }
    }
    modules.push({
      file,
      source,
      id: source
        .replace(/\.ts$/, "")
        .replace(/[^A-Za-z0-9]+/g, "_")
        .toLowerCase(),
      text: text.get(file),
      exports,
    });
  }
  // Schemas grouped in a plain object or array, when nothing else exports them.
  const visitContainer = (exports, name, value, depth) => {
    if (isSchema(value)) {
      if (!claimed.has(value)) exports.push({ name, schema: value });
      claimed.add(value);
      return;
    }
    const prototype = value && typeof value === "object" && Object.getPrototypeOf(value);
    if (depth > 3 || (prototype !== Object.prototype && !Array.isArray(value))) return;
    for (const key of Object.keys(value).sort()) {
      visitContainer(exports, `${name}.${key}`, value[key], depth + 1);
    }
  };
  for (const { exports, name, value } of containers) visitContainer(exports, name, value, 0);
  return { modules, factories: factories.sort() };
}

export const shortHash = (value) => createHash("sha256").update(value).digest("hex").slice(0, 10);
