// Turns live zod schemas into a flat node table. Anything that is a function, or that the Rust
// engine does not implement, becomes a named hook so it can never be silently accepted.
import { shortHash } from "./load.mjs";
import { translateRegex } from "./regex.mjs";

const OVERWRITES = new Map([["(input) => input.trim()", "Trim"]]);
const json = (value) => (value === undefined ? undefined : JSON.stringify(value));

const LENGTH_CHECKS = {
  min_length: (def) => ({ op: "MinLen", value: def.minimum }),
  max_length: (def) => ({ op: "MaxLen", value: def.maximum }),
  length_equals: (def) => ({ op: "Len", value: def.length }),
  greater_than: (def) => ({ op: def.inclusive ? "Gte" : "Gt", value: def.value }),
  less_than: (def) => ({ op: def.inclusive ? "Lte" : "Lt", value: def.value }),
};

/** A zod string format, or undefined when the engine does not implement it. */
function formatCheck(def) {
  if (def.format === "url") {
    return def.hostname || def.protocol || "normalize" in def ? undefined : { op: "Url" };
  }
  if (def.format === "starts_with") return { op: "StartsWith", text: def.prefix };
  if (!def.pattern) return undefined;
  return { op: "Regex", pattern: translateRegex(def.pattern.source, def.pattern.flags) };
}

function checkOf(context, check, node) {
  const def = check._zod.def;
  const hooked = (kind, fns) => ({ op: "Hook", hook: context.hook(kind, fns, node, check) });
  const unsupported = () => hooked("unsupported_check", [`check ${def.check} ${def.format ?? ""}`]);
  if (LENGTH_CHECKS[def.check]) return LENGTH_CHECKS[def.check](def);
  switch (def.check) {
    case "number_format":
      return def.format === "safeint" ? { op: "SafeInt" } : unsupported();
    case "overwrite": {
      const builtin = OVERWRITES.get(String(def.tx));
      return builtin ? { op: builtin } : hooked("overwrite", [def.tx]);
    }
    case "custom": {
      const fn = def.fn ?? check._zod.userFn ?? check._zod.check;
      let kind = def.fn ? "refine" : "check";
      if (check._zod.userFn) kind = "super_refine";
      return hooked(kind, def.when ? [fn, def.when] : [fn]);
    }
    case "string_format":
      return formatCheck(def) ?? unsupported();
    case "describe":
    case "meta":
      return null;
    default:
      return unsupported();
  }
}

function literalNode({ schema, def, node }) {
  const allowed = def.type === "literal" ? def.values : [...schema._zod.values];
  node.values = allowed.map((v) => (v === undefined ? "undefined" : JSON.stringify(v)));
  node.kind = "literal";
}

function objectNode({ def, node, child, unsupported }) {
  node.keys = [];
  for (const key of Object.keys(def.shape)) {
    if (key === "__proto__") continue;
    if (key in {}) unsupported(`object key "${key}" shadows Object.prototype`);
    node.keys.push(key);
    child(def.shape[key]);
  }
  if (!def.catchall) node.catchall = "strip";
  else if (def.catchall._zod.def.type === "never") node.catchall = "strict";
  else {
    node.catchall = "extra";
    child(def.catchall);
  }
}

function unionNode({ def, node, child, unsupported }) {
  for (const option of def.options) child(option);
  if (def.discriminator === undefined) {
    if (def.inclusive === false) unsupported("exclusive union");
    return;
  }
  if (def.unionFallback) unsupported("discriminated union with unionFallback");
  node.kind = "tagged";
  node.key = def.discriminator;
  node.tags = [];
  def.options.forEach((option, index) => {
    for (const value of option._zod.propValues?.[def.discriminator] ?? []) {
      node.tags.push([value === undefined ? "undefined" : JSON.stringify(value), index]);
    }
  });
}

function defaultNode({ def, node, child, unsupported }) {
  child(def.innerType);
  const first = json(def.defaultValue);
  if (first !== json(def.defaultValue)) unsupported("default that changes between calls");
  node.fallback = first;
}

/** Schema types that are wholly a function. */
function functionNode(kind, fnKey) {
  return ({ schema, def, node, hook }) => {
    node.kind = kind;
    node.hook = hook(def.type, [def[fnKey]], node, schema);
  };
}

function primitiveNode({ def, unsupported }) {
  if (def.coerce) unsupported(`coerce ${def.type}`);
}

const leafNode = () => {};
const wrapperNode = ({ def, child }) => child(def.innerType);

/** One entry per zod type the engine implements. */
const NODE_BUILDERS = {
  string: primitiveNode,
  number: primitiveNode,
  boolean: primitiveNode,
  null: leafNode,
  undefined: leafNode,
  unknown: leafNode,
  any: leafNode,
  never: leafNode,
  literal: literalNode,
  enum: literalNode,
  object: objectNode,
  array: ({ def, child }) => child(def.element),
  record: ({ def, node, child }) => {
    child(def.keyType);
    child(def.valueType);
    node.partial = Boolean(def.partial);
    node.loose = def.mode === "loose";
    const values = def.keyType._zod.values;
    node.keyValues = values ? [...values].map(String) : undefined;
  },
  union: unionNode,
  intersection: ({ def, child, unsupported }) => {
    child(def.left);
    child(def.right);
    if (containsStrict(def.left) || containsStrict(def.right)) {
      unsupported("intersection with a strict object");
    }
  },
  optional: wrapperNode,
  nullable: wrapperNode,
  default: defaultNode,
  prefault: defaultNode,
  catch: ({ def, node, child, unsupported }) => {
    child(def.innerType);
    if (String(def.catchValue) !== "() => value") unsupported(`catch ${def.catchValue}`);
    else node.fallback = json(def.catchValue({ error: { issues: [] }, issues: [] }));
  },
  pipe: ({ def, child }) => {
    child(def.in);
    child(def.out);
  },
  lazy: ({ schema, child }) => child(schema._zod.innerType),
  transform: functionNode("hooked", "transform"),
  custom: functionNode("custom", "fn"),
};

export function buildGraph(modules) {
  const nodes = [];
  const ids = new Map();
  const hooks = new Map();

  function hookFor(moduleId, kind, fns, node, instance) {
    // Line endings depend on the checkout; the id must not.
    const source = fns.map(String).join("\n// when:\n").replaceAll("\r\n", "\n");
    // Attribute the hook to the file that contains the function text.
    const containing = modules.filter((m) => m.text.includes(String(fns[0])));
    const owner =
      containing.find((m) => m.id === moduleId) ??
      containing[0] ??
      modules.find((m) => m.id === moduleId);
    const id = `${owner.id}.${kind}.${shortHash(source)}`;
    let entry = hooks.get(id);
    if (!entry) {
      entry = { id, kind, module: owner.id, file: owner.source, source, instances: new Set() };
      entry.conditional = fns.length > 1;
      hooks.set(id, entry);
    }
    entry.instances.add(instance);
    node.hooks.push(id);
    return id;
  }

  function visit(schema, moduleId) {
    const known = ids.get(schema);
    if (known !== undefined) return known;
    const id = nodes.length;
    ids.set(schema, id);
    const def = schema._zod.def;
    const node = {
      kind: def.type,
      optin: schema._zod.optin,
      optout: schema._zod.optout,
      checks: [],
      hooks: [],
      children: [],
    };
    nodes.push(node);
    const hook = hookFor.bind(null, moduleId);
    const child = (value) => node.children.push(visit(value, moduleId));
    const unsupported = (what) => {
      node.kind = "hooked";
      node.hook = hook("unsupported", [what], node, schema);
    };

    // A schema such as z.uuid() is its own first check.
    const own = schema._zod.traits.has("$ZodCheck") && def.type !== "custom" ? [schema] : [];
    for (const check of [...own, ...(def.checks ?? [])]) {
      const compiled = checkOf({ hook }, check, node);
      if (compiled) node.checks.push(compiled);
    }

    const build = NODE_BUILDERS[def.type];
    if (build) build({ schema, def, node, child, hook, unsupported });
    else unsupported(`schema type ${def.type}`);
    return id;
  }

  const roots = [];
  for (const module of modules) {
    for (const { name, schema } of module.exports) {
      roots.push({ module: module.id, name, schema, node: visit(schema, module.id) });
    }
  }
  return { nodes, roots, hooks, ids };
}

function containsStrict(schema, seen = new Set()) {
  if (seen.has(schema)) return false;
  seen.add(schema);
  const def = schema._zod.def;
  if (def.type === "object" && def.catchall?._zod.def.type === "never") return true;
  return (def.options ?? [def.innerType, def.left, def.right, def.in, def.out])
    .filter(Boolean)
    .some((next) => containsStrict(next, seen));
}

/** Merges structurally identical nodes (including recursive ones) by partition refinement. */
export function deduplicate(graph) {
  const shallow = graph.nodes.map((node) =>
    JSON.stringify({ ...node, children: node.children.length, hooks: undefined }),
  );
  let classes = classify(shallow);
  for (;;) {
    const next = classify(
      graph.nodes.map(
        (node, i) => `${classes[i]}:${node.children.map((c) => classes[c]).join(",")}`,
      ),
    );
    const stable = Math.max(...next) === Math.max(...classes);
    classes = next;
    if (stable) break;
  }
  const nodes = [];
  classes.forEach((cls, i) => {
    nodes[cls] ??= {
      ...graph.nodes[i],
      children: graph.nodes[i].children.map((c) => classes[c]),
    };
  });
  for (const root of graph.roots) root.node = classes[root.node];
  return { ...graph, nodes, classOf: (schema) => classes[graph.ids.get(schema)] };
}

function classify(keys) {
  const seen = new Map();
  return keys.map((key) => {
    let cls = seen.get(key);
    if (cls === undefined) seen.set(key, (cls = seen.size));
    return cls;
  });
}
