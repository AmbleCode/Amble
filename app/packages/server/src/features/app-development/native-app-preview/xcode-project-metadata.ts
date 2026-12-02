import path from "node:path";
import type { IosSchemeSelection, IosSelectionFileGateway } from "./ios-selection.js";

type Value = string | Value[] | { [key: string]: Value };
// Must not exceed the explorer gateway's bounded-read ceiling (readBoundedExplorerFile, 1 MiB):
// a larger request is refused before reading, which failed every watch-enabled inspect.
const MAX_BYTES = 1024 * 1024;
const invalid = () => new Error("NATIVE_IOS_SELECTION_INVALID");

/** Bounded OpenStep property-list reader. Never evaluates build settings or scripts. */
export function readXcodeProjectMetadata(text: string): Value {
  if (Buffer.byteLength(text) > MAX_BYTES) throw invalid();
  const tokens: string[] = [];
  const lexer =
    /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|[{}()=;,]|(?:[^\s{}()=;,"/]|\/(?![/*]))+/gy;
  let offset = 0;
  while (offset < text.length) {
    lexer.lastIndex = offset;
    const match = lexer.exec(text);
    if (!match || tokens.length >= 200_000) throw invalid();
    offset = lexer.lastIndex;
    if (/^\s|^\/\//u.test(match[0]) || match[0].startsWith("/*")) continue;
    tokens.push(match[0]);
  }
  let index = 0;
  const take = (expected: string) => {
    if (tokens[index++] !== expected) throw invalid();
  };
  const scalar = (): string => {
    const token = tokens[index++];
    if (!token || /^[{}()=;,]$/u.test(token)) throw invalid();
    if (!token.startsWith('"')) return token;
    // Xcode uses C-style escapes. Only the escapes relevant to metadata are decoded.
    return token
      .slice(1, -1)
      .replace(
        /\\([\\"nrt])/gu,
        (_, char: string) => ({ n: "\n", r: "\r", t: "\t" })[char] ?? char,
      );
  };
  const read = (depth: number): Value => {
    if (depth > 48) throw invalid();
    if (tokens[index] === "{") {
      index++;
      const result: { [key: string]: Value } = Object.create(null);
      while (tokens[index] !== "}") {
        const key = scalar();
        if (Object.hasOwn(result, key)) throw invalid();
        take("=");
        result[key] = read(depth + 1);
        take(";");
      }
      index++;
      return result;
    }
    if (tokens[index] === "(") {
      index++;
      const result: Value[] = [];
      while (tokens[index] !== ")") {
        result.push(read(depth + 1));
        if (tokens[index] === ")") break;
        take(",");
      }
      index++;
      return result;
    }
    return scalar();
  };
  const result = read(0);
  if (index !== tokens.length) throw invalid();
  return result;
}

function object(value: Value | undefined): { [key: string]: Value } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  return value;
}

/** Resolve the runnable target, not another target's SDK or a script containing SDKROOT. */
export async function inspectXcodeSchemePlatform(
  gateway: IosSelectionFileGateway,
  projectRoot: string,
  scheme: IosSchemeSelection,
): Promise<"ios" | "watchos" | undefined> {
  if (!scheme.blueprintIdentifier || !scheme.referencedContainer) return undefined;
  if (!/^[A-Fa-f0-9]{24}$/u.test(scheme.blueprintIdentifier)) throw invalid();
  const reference = scheme.referencedContainer;
  if (!reference.startsWith("container:")) throw invalid();
  const relative = reference.slice(10).replaceAll("\\", "/");
  if (
    !relative ||
    relative.startsWith("/") ||
    /^[A-Za-z]:/u.test(relative) ||
    relative.split("/").includes("..")
  )
    throw invalid();
  const container = path.posix.join(
    path.posix.dirname(scheme.containerPath.replaceAll("\\", "/")),
    relative,
  );
  if (!container.endsWith(".xcodeproj")) throw invalid();
  const allowed = await gateway.listContainers(projectRoot, scheme.containerPath);
  if (!allowed.some((entry) => entry.replaceAll("\\", "/") === container)) throw invalid();
  const metadata = object(
    readXcodeProjectMetadata(
      await gateway.read(projectRoot, `${container}/project.pbxproj`, MAX_BYTES),
    ),
  );
  const objects = object(metadata.objects);
  const target = object(objects[scheme.blueprintIdentifier]);
  if (target.isa !== "PBXNativeTarget") throw invalid();
  const configurations = object(objects[String(target.buildConfigurationList)]).buildConfigurations;
  if (!Array.isArray(configurations) || configurations.length > 64) throw invalid();
  const debug = configurations
    .map((id) => object(objects[String(id)]))
    .filter((entry) => entry.name === "Debug");
  if (debug.length !== 1) throw invalid();
  const settings = object(debug[0]!.buildSettings);
  const sdk = settings.SDKROOT;
  if (sdk === "watchos" || sdk === "watchsimulator") return "watchos";
  if (sdk === "iphoneos" || sdk === "iphonesimulator") return "ios";
  return undefined;
}
