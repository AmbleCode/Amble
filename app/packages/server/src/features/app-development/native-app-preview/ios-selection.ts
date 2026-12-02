import path from "node:path";

const MAX_SCHEMES = 128;
const MAX_CONTAINERS = 64;
const MAX_XML_BYTES = 256 * 1024;

export interface IosSelectionFileGateway {
  /** Returns only authorized, project-relative Xcode containers. */
  listContainers(projectRoot: string, containerPath: string): Promise<readonly string[]>;
  list(projectRoot: string, relativeDirectory: string): Promise<readonly string[]>;
  read(projectRoot: string, relativePath: string, maxBytes: number): Promise<string>;
}

export interface IosSchemeSelectionRequest {
  projectRoot: string;
  projectPath: string;
  scheme?: string;
  configuration?: "Debug";
}

export interface IosSchemeSelection {
  scheme: string;
  configuration: "Debug";
  containerPath: string;
  schemePath: string;
  buildableName: string;
  blueprintIdentifier?: string;
  referencedContainer?: string;
}

export type IosSelectionErrorCode =
  | "NATIVE_IOS_SELECTION_INVALID"
  | "NATIVE_IOS_SELECTION_UNAVAILABLE"
  | "NATIVE_IOS_SELECTION_AMBIGUOUS";

export class IosSchemeSelectionError extends Error {
  constructor(
    readonly code: IosSelectionErrorCode,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "IosSchemeSelectionError";
  }
}

function invalid(message: string): IosSchemeSelectionError {
  return new IosSchemeSelectionError("NATIVE_IOS_SELECTION_INVALID", message);
}

function safeRelative(value: string): void {
  if (
    !value ||
    path.isAbsolute(value) ||
    value.includes("\0") ||
    value.split(/[\\/]/u).includes("..")
  ) {
    throw invalid("The Xcode selection path is invalid");
  }
}

function safeSchemeName(value: string): void {
  if (
    !value.trim() ||
    value.length > 160 ||
    [...value].some((char) => {
      const code = char.codePointAt(0)!;
      return code < 32 || code === 127;
    }) ||
    value.includes("/") ||
    value.includes("\\")
  )
    throw invalid("The scheme name is unsafe");
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, "u").exec(tag);
  return match?.[2];
}

function validateXmlStructure(xml: string): string | null {
  if (Buffer.byteLength(xml, "utf8") > MAX_XML_BYTES || /<!DOCTYPE|<!ENTITY|&/u.test(xml))
    return null;
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/gu, "");
  if (
    /<!--/u.test(withoutComments) ||
    !/^\s*(?:<\?xml[^>]*>\s*)?<Scheme\b[\s\S]*<\/Scheme>\s*$/u.test(withoutComments) ||
    withoutComments.replace(/<[^>]*>/gu, "").trim()
  )
    return null;
  const stack: string[] = [];
  for (const token of withoutComments.match(/<[^>]*>/gu) ?? []) {
    const names = [...token.matchAll(/\b([A-Za-z][\w.-]*)\s*=\s*["']/gu)].map((match) => match[1]);
    if (new Set(names).size !== names.length) return null;
    if (/^<\?xml\b/u.test(token)) continue;
    if (token.startsWith("</")) {
      const name = /^<\/([A-Za-z][\w.-]*)/u.exec(token)?.[1];
      if (!name || stack.pop() !== name) return null;
    } else if (!/^<[^!?][A-Za-z][\w.-]*/u.test(token)) return null;
    else if (!/\/\s*>$/u.test(token)) stack.push(/^<([A-Za-z][\w.-]*)/u.exec(token)![1]!);
  }
  if (stack.length !== 0) return null;
  return withoutComments;
}

function parseScheme(
  xml: string,
): Omit<IosSchemeSelection, "scheme" | "containerPath" | "schemePath"> | null {
  const withoutComments = validateXmlStructure(xml);
  if (!withoutComments) return null;
  const launchMatch = /<LaunchAction\b[^>]*>([\s\S]*?)<\/LaunchAction>/u.exec(withoutComments);
  if (!launchMatch || (withoutComments.match(/<LaunchAction\b/gu) ?? []).length !== 1) return null;
  const launch = launchMatch[0];
  const configuration = attribute(launch, "buildConfiguration");
  const runnable =
    /<BuildableProductRunnable\b[^>]*>([\s\S]*?)<\/BuildableProductRunnable>/u.exec(launch)?.[1] ??
    "";
  const references = [
    ...runnable.matchAll(/<BuildableReference\b[^>]*\/?>(?:<\/BuildableReference>)?/gu),
  ]
    .map((match) => match[0])
    .filter((tag) => attribute(tag, "BuildableIdentifier") === "primary");
  if (configuration !== "Debug" || references.length !== 1) return null;
  const buildableName = attribute(references[0]!, "BuildableName");
  if (!buildableName || buildableName.includes("..") || path.isAbsolute(buildableName)) return null;
  if (buildableName.includes("/") || buildableName.includes("\\")) return null;
  const blueprintIdentifier = attribute(references[0]!, "BlueprintIdentifier");
  const referencedContainer = attribute(references[0]!, "ReferencedContainer");
  return {
    configuration,
    buildableName,
    ...(blueprintIdentifier ? { blueprintIdentifier } : {}),
    ...(referencedContainer ? { referencedContainer } : {}),
  };
}

async function candidates(
  gateway: IosSelectionFileGateway,
  projectRoot: string,
  containerPath: string,
): Promise<IosSchemeSelection[]> {
  const { list, read } = gateway;
  const directory = `${containerPath}/xcshareddata/xcschemes`;
  let rawEntries: readonly string[];
  try {
    rawEntries = await list(projectRoot, directory);
  } catch {
    throw new IosSchemeSelectionError(
      "NATIVE_IOS_SELECTION_UNAVAILABLE",
      "Shared scheme metadata is unavailable",
    );
  }
  if (rawEntries.length > MAX_SCHEMES) throw invalid("Too many shared Xcode schemes");
  const entries = rawEntries.filter((entry) => entry.endsWith(".xcscheme")).sort();
  const result: IosSchemeSelection[] = [];
  for (const entry of entries) {
    if (
      !/^.{1,160}\.xcscheme$/u.test(entry) ||
      [...entry].some((char) => {
        const code = char.codePointAt(0)!;
        return code < 32 || code === 127;
      }) ||
      entry.includes("/") ||
      entry.includes("\\")
    )
      throw invalid("The Xcode scheme name is unsafe");
    const schemePath = `${directory}/${entry}`;
    let xml: string;
    try {
      xml = await read(projectRoot, schemePath, MAX_XML_BYTES);
    } catch {
      throw new IosSchemeSelectionError(
        "NATIVE_IOS_SELECTION_UNAVAILABLE",
        "Shared scheme metadata is unavailable",
      );
    }
    const parsed = parseScheme(xml);
    if (parsed)
      result.push({
        scheme: entry.slice(0, -9),
        ...parsed,
        containerPath,
        schemePath,
      });
  }
  return result;
}

/** Selects a shared Debug scheme without evaluating project files or invoking Xcode. */
export async function listIosSharedSchemes(
  gateway: IosSelectionFileGateway,
  request: IosSchemeSelectionRequest,
): Promise<IosSchemeSelection[]> {
  const gatewaySnapshot: IosSelectionFileGateway = {
    listContainers: gateway.listContainers.bind(gateway),
    list: gateway.list.bind(gateway),
    read: gateway.read.bind(gateway),
  };
  safeRelative(request.projectPath);
  if (!request.projectPath.endsWith(".xcodeproj") && !request.projectPath.endsWith(".xcworkspace"))
    throw invalid("Unsupported Xcode container");
  if (request.scheme) safeSchemeName(request.scheme);
  if (request.configuration && request.configuration !== "Debug")
    throw invalid("Only Debug configuration is supported");
  const { projectRoot, projectPath: containerPath, scheme: requestedScheme } = request;
  const { listContainers } = gatewaySnapshot;
  let returnedContainers: readonly string[];
  try {
    returnedContainers = await listContainers(projectRoot, containerPath);
  } catch {
    throw new IosSchemeSelectionError(
      "NATIVE_IOS_SELECTION_UNAVAILABLE",
      "Xcode container metadata is unavailable",
    );
  }
  if (returnedContainers.length > MAX_CONTAINERS) throw invalid("Too many Xcode containers");
  const containers = returnedContainers.map((container) => {
    safeRelative(container);
    if (!container.endsWith(".xcodeproj") && !container.endsWith(".xcworkspace"))
      throw invalid("Unsupported Xcode container");
    return container;
  });
  const found: IosSchemeSelection[] = [];
  for (const container of containers)
    found.push(...(await candidates(gatewaySnapshot, projectRoot, container)));
  return requestedScheme ? found.filter((entry) => entry.scheme === requestedScheme) : found;
}

export async function selectIosSharedScheme(
  gateway: IosSelectionFileGateway,
  request: IosSchemeSelectionRequest,
): Promise<IosSchemeSelection> {
  const matching = await listIosSharedSchemes(gateway, request);
  if (matching.length === 0)
    throw new IosSchemeSelectionError(
      "NATIVE_IOS_SELECTION_UNAVAILABLE",
      "No shared Debug scheme is available",
    );
  if (matching.length !== 1)
    throw new IosSchemeSelectionError(
      "NATIVE_IOS_SELECTION_AMBIGUOUS",
      "More than one shared Debug scheme matches",
    );
  return matching[0]!;
}
