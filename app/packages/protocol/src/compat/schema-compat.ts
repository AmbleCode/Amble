import { toInputJsonSchema } from "./sample-generator.js";
import type { z } from "zod";

/**
 * Conservative structural check: is every value the writer's schema accepts also accepted by
 * the reader's schema? Used in both directions across a release boundary:
 *
 * - new writer -> old reader: an old peer must still parse what the new peer sends.
 * - old writer -> new reader: a new peer must still parse what the old peer sends.
 *
 * Unknown object keys are not violations (zod object schemas strip them), a reader-required
 * property the writer does not always provide is. Works on the input JSON schema, so
 * transforms are not considered.
 */
type Json = Record<string, unknown>;

export interface CompatViolation {
  readonly path: string;
  readonly reason: string;
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function typesOf(node: Json): string[] | null {
  if (typeof node.type === "string") return [node.type];
  if (Array.isArray(node.type)) return node.type as string[];
  return null;
}

function branchesOf(node: Json): unknown[] | null {
  if (Array.isArray(node.anyOf)) return node.anyOf;
  if (Array.isArray(node.oneOf)) return node.oneOf;
  return null;
}

class Checker {
  readonly violations: CompatViolation[] = [];
  private readonly visiting = new Set<string>();

  constructor(
    private readonly writerRoot: Json,
    private readonly readerRoot: Json,
  ) {}

  private deref(root: Json, node: unknown): Json {
    let current = isObject(node) ? node : {};
    for (let guard = 0; guard < 20 && typeof current.$ref === "string"; guard += 1) {
      let target: unknown = root;
      for (const part of current.$ref.replace(/^#\/?/, "").split("/").filter(Boolean)) {
        target = isObject(target)
          ? target[part.replace(/~1/g, "/").replace(/~0/g, "~")]
          : undefined;
      }
      current = isObject(target) ? target : {};
    }
    return current;
  }

  /** Returns reasons the value set of `writer` is not inside `reader` (empty = compatible). */
  check(writerNode: unknown, readerNode: unknown, path: string): string[] {
    const writer = this.deref(this.writerRoot, writerNode);
    const reader = this.deref(this.readerRoot, readerNode);
    const key = `${path.split(".").length > 14 ? "deep" : path}|${JSON.stringify(writerNode)}|${JSON.stringify(readerNode)}`;
    if (this.visiting.has(key) || path.split(".").length > 16) return [];
    this.visiting.add(key);
    try {
      return this.inner(writer, reader, path);
    } finally {
      this.visiting.delete(key);
    }
  }

  private inner(writer: Json, reader: Json, path: string): string[] {
    const writerBranches = branchesOf(writer);
    if (writerBranches) {
      return writerBranches.flatMap((branch, index) =>
        this.check(branch, reader, `${path}|${this.label(branch, index)}`),
      );
    }
    // zod >= 4.5 writes a nullable or multi-type leaf as `type: ["string", "null"]` where older
    // versions wrote `anyOf: [{type: "string"}, {type: "null"}]`. Each type the writer may send has
    // to fit some reader branch on its own, so compare them one at a time, exactly as the anyOf
    // form is compared.
    if (Array.isArray(writer.type) && writer.type.length > 1) {
      return writer.type.flatMap((type) => this.inner({ ...writer, type }, reader, path));
    }
    // An intersection. A value the writer sends satisfies every member, so it is enough that one
    // member already fits the reader. A reader intersection needs the writer to fit every member.
    // (zod 4.4 wrote `union.and(object)` as `allOf`; zod 4.6 distributes it into the branches.)
    if (Array.isArray(writer.allOf) && writer.allOf.length > 0) {
      const attempts = writer.allOf.map((member) => this.check(member, reader, path));
      if (attempts.some((reasons) => reasons.length === 0)) return [];
      return attempts.sort((a, b) => a.length - b.length)[0] ?? [];
    }
    if (Array.isArray(reader.allOf) && reader.allOf.length > 0) {
      return reader.allOf.flatMap((member) => this.check(writer, member, path));
    }
    const readerBranches = branchesOf(reader);
    if (readerBranches) {
      const matching = readerBranches.filter((branch) => this.mayMatch(writer, branch));
      const candidates = matching.length > 0 ? matching : readerBranches;
      const attempts = candidates.map((branch) => this.check(writer, branch, path));
      if (attempts.some((reasons) => reasons.length === 0)) return [];
      return attempts.length > 0 ? (attempts.sort((a, b) => a.length - b.length)[0] ?? []) : [];
    }
    if ("const" in writer) return this.valueIn(writer.const, reader, path);
    if (Array.isArray(writer.enum)) {
      return writer.enum.flatMap((value) => this.valueIn(value, reader, path));
    }
    if ("const" in reader || Array.isArray(reader.enum)) {
      const allowed = "const" in reader ? [reader.const] : (reader.enum as unknown[]);
      return [
        `${path}: writer is not limited to reader's literal set ${JSON.stringify(allowed).slice(0, 80)}`,
      ];
    }
    const writerTypes = typesOf(writer);
    const readerTypes = typesOf(reader);
    if (readerTypes && !writerTypes) {
      return Object.keys(reader).some((k) => k !== "description" && k !== "default")
        ? [`${path}: writer is unconstrained, reader requires ${readerTypes.join("|")}`]
        : [];
    }
    if (readerTypes && writerTypes) {
      const bad = writerTypes.filter(
        (type) =>
          !readerTypes.includes(type) && !(type === "integer" && readerTypes.includes("number")),
      );
      if (bad.length > 0) {
        return [
          `${path}: writer may send ${bad.join("|")}, reader accepts ${readerTypes.join("|")}`,
        ];
      }
    }
    const reasons: string[] = [];
    if (writerTypes?.includes("object") || isObject(writer.properties)) {
      reasons.push(...this.objects(writer, reader, path));
    }
    if (writerTypes?.includes("array") && isObject(writer.items) && isObject(reader.items)) {
      reasons.push(...this.check(writer.items, reader.items, `${path}[]`));
    }
    if (
      writerTypes?.includes("string") &&
      typeof reader.minLength === "number" &&
      !(typeof writer.minLength === "number" && writer.minLength >= reader.minLength)
    ) {
      reasons.push(`${path}: reader needs minLength ${String(reader.minLength)}`);
    }
    if (
      writerTypes &&
      (writerTypes.includes("number") || writerTypes.includes("integer")) &&
      typeof reader.maximum === "number" &&
      !(typeof writer.maximum === "number" && writer.maximum <= reader.maximum)
    ) {
      reasons.push(`${path}: reader caps at ${String(reader.maximum)}`);
    }
    return reasons;
  }

  private objects(writer: Json, reader: Json, path: string): string[] {
    const reasons: string[] = [];
    const writerProps = isObject(writer.properties) ? writer.properties : {};
    const readerProps = isObject(reader.properties) ? reader.properties : {};
    const writerRequired = new Set(
      Array.isArray(writer.required) ? (writer.required as string[]) : [],
    );
    const readerRequired = Array.isArray(reader.required) ? (reader.required as string[]) : [];
    for (const name of readerRequired) {
      // A reader property with a default fills in a missing value instead of rejecting it
      // (zod 4.6 lists a `.catch()` property as required and records its default).
      const readerProp = this.deref(this.readerRoot, readerProps[name]);
      if (!writerRequired.has(name) && !("default" in readerProp)) {
        reasons.push(`${path}.${name}: reader requires it, writer may omit it`);
      }
    }
    for (const [name, readerProp] of Object.entries(readerProps)) {
      const writerProp = writerProps[name];
      if (writerProp === undefined) continue;
      reasons.push(...this.check(writerProp, readerProp, `${path}.${name}`));
    }
    if (reader.additionalProperties === false) {
      for (const name of Object.keys(writerProps)) {
        if (!(name in readerProps)) reasons.push(`${path}.${name}: reader is strict and lacks it`);
      }
    }
    return reasons;
  }

  private label(branch: unknown, index: number): string {
    const node = this.deref(this.writerRoot, branch);
    const props = isObject(node.properties) ? node.properties : {};
    const type = isObject(props.type) ? props.type : null;
    return type && "const" in type ? String(type.const) : `#${index}`;
  }

  private literalOf(node: Json): unknown {
    const props = isObject(node.properties) ? node.properties : {};
    const type = isObject(props.type) ? props.type : null;
    return type && "const" in type ? type.const : undefined;
  }

  private mayMatch(writer: Json, readerBranch: unknown): boolean {
    const a = this.literalOf(writer);
    const b = this.literalOf(this.deref(this.readerRoot, readerBranch));
    return a === undefined || b === undefined || a === b;
  }

  private valueIn(value: unknown, reader: Json, path: string): string[] {
    if ("const" in reader) {
      return reader.const === value
        ? []
        : [`${path}: literal ${JSON.stringify(value)} not accepted`];
    }
    if (Array.isArray(reader.enum)) {
      return reader.enum.includes(value)
        ? []
        : [`${path}: value ${JSON.stringify(value)} not in reader enum`];
    }
    const branches = branchesOf(reader);
    if (branches) {
      const ok = branches.some(
        (branch) => this.valueIn(value, this.deref(this.readerRoot, branch), path).length === 0,
      );
      return ok
        ? []
        : [`${path}: value ${JSON.stringify(value)} not accepted by any reader branch`];
    }
    const types = typesOf(reader);
    if (!types) return [];
    const actual = value === null ? "null" : typeof value === "number" ? "number" : typeof value;
    return types.includes(actual) || (actual === "number" && types.includes("integer"))
      ? []
      : [`${path}: ${actual} value not accepted (${types.join("|")})`];
  }
}

export interface MessageTypeReport {
  readonly type: string;
  readonly reasons: string[];
}

/** Branch-level comparison of two discriminated message unions, keyed by the `type` literal. */
export function compareMessageUnions(
  writer: z.ZodType | Record<string, unknown>,
  reader: z.ZodType | Record<string, unknown>,
): { compared: number; missingInReader: string[]; incompatible: MessageTypeReport[] } {
  const asJson = (value: z.ZodType | Json): Json =>
    "_zod" in value ? toInputJsonSchema(value as z.ZodType) : (value as Json);
  const writerRoot = asJson(writer);
  const readerRoot = asJson(reader);
  const checker = new Checker(writerRoot, readerRoot);
  const branches = (root: Json): unknown[] =>
    (Array.isArray(root.anyOf)
      ? root.anyOf
      : Array.isArray(root.oneOf)
        ? root.oneOf
        : [root]) as unknown[];
  const literal = (root: Json, branch: unknown): string | undefined => {
    const node = (checker as unknown as { deref(r: Json, n: unknown): Json }).deref(root, branch);
    const props = isObject(node.properties) ? node.properties : {};
    const type = isObject(props.type) ? props.type : null;
    if (type && "const" in type) return String(type.const);
    // An operation-discriminated group (for example `provider.pool.request`, whose branches share
    // one `type` and differ by `operation`) is one message family; label it by that shared literal
    // instead of the anonymous "?" bucket.
    const nested = Array.isArray(node.anyOf)
      ? node.anyOf
      : Array.isArray(node.oneOf)
        ? node.oneOf
        : null;
    if (!nested) return undefined;
    const labels = nested.map((inner) => {
      const innerNode = (checker as unknown as { deref(r: Json, n: unknown): Json }).deref(
        root,
        inner,
      );
      const innerProps = isObject(innerNode.properties) ? innerNode.properties : {};
      const innerType = isObject(innerProps.type) ? innerProps.type : null;
      return innerType && "const" in innerType ? String(innerType.const) : undefined;
    });
    return labels.length > 0 && labels.every((label) => label === labels[0])
      ? labels[0]
      : undefined;
  };
  const readerByType = new Map<string, unknown[]>();
  for (const branch of branches(readerRoot)) {
    const key = literal(readerRoot, branch) ?? "?";
    readerByType.set(key, [...(readerByType.get(key) ?? []), branch]);
  }
  const missingInReader: string[] = [];
  const incompatible: MessageTypeReport[] = [];
  let compared = 0;
  for (const branch of branches(writerRoot)) {
    const type = literal(writerRoot, branch) ?? "?";
    const targets = readerByType.get(type);
    if (!targets) {
      missingInReader.push(type);
      continue;
    }
    compared += 1;
    const attempts = targets.map((target) => checker.check(branch, target, type));
    if (!attempts.some((reasons) => reasons.length === 0)) {
      incompatible.push({
        type,
        reasons: [...new Set(attempts.sort((a, b) => a.length - b.length)[0] ?? [])],
      });
    }
  }
  return { compared, missingInReader, incompatible };
}
