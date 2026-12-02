import {
  CloudAdditionalRepositoriesSchema,
  parseCloudAdditionalRepositories,
} from "@getpaseo/protocol/cloud-workspaces";

export interface CloudCreateDraft {
  name: string;
  projectId: string;
  source: "empty" | "git";
  repositoryUrl: string;
  repositoryRef: string;
  /** One "https://host/owner/name [ref]" per line, up to 19 beyond the primary. */
  additionalRepositoriesText: string;
  /** Shell script run once on the computer after cloning. */
  setupScript: string;
  region: { id: string; label: string } | null;
  size: { id: string; label: string } | null;
  storageGiB: string;
  /** Reuse a saved environment instead of the custom repository/variables fields. */
  environmentId: string | null;
  /** Non-secret NAME=value lines copied into the cloud host at startup. */
  variablesText: string;
  /** Write-only NAME=value lines sealed by the control service. */
  secretsText: string;
}

export type CloudDraftErrors = Partial<Record<keyof CloudCreateDraft, string>>;

export function newCloudCreateDraft(): CloudCreateDraft {
  return {
    name: "",
    projectId: "",
    source: "empty",
    repositoryUrl: "",
    repositoryRef: "",
    additionalRepositoriesText: "",
    setupScript: "",
    region: null,
    size: null,
    storageGiB: "20",
    environmentId: null,
    variablesText: "",
    secretsText: "",
  };
}

/** Validate the actual edit text; never fall back to an earlier valid number. */
export function cloudDraftErrors(
  draft: CloudCreateDraft,
  maxStorageGiB: number,
  minStorageGiB = 1,
): CloudDraftErrors {
  const errors: CloudDraftErrors = {};
  if (!draft.name.trim() || draft.name.trim().length > 80 || hasControlCharacter(draft.name))
    errors.name = "Enter a computer name of 1 to 80 characters";
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(draft.projectId))
    errors.projectId =
      "Choose a project identifier using letters, numbers, dots, colons, dashes or underscores";
  if (!draft.region) errors.region = "Choose a region";
  if (!draft.size) errors.size = "Choose a computer size";
  if (
    !/^\d+$/.test(draft.storageGiB) ||
    Number(draft.storageGiB) < minStorageGiB ||
    Number(draft.storageGiB) > maxStorageGiB
  )
    errors.storageGiB = `Enter whole GiB from ${minStorageGiB} to ${maxStorageGiB}`;
  if (draft.source === "git") gitDraftErrors(draft, errors);
  if (draft.source === "git" && !draft.environmentId) {
    const extra = additionalRepositoriesError(draft.additionalRepositoriesText);
    if (extra) errors.additionalRepositoriesText = extra;
  }
  if (!draft.environmentId && draft.setupScript.length > 8192)
    errors.setupScript = "Keep the setup script under 8192 characters";
  const environment = parseEnvironmentText(draft.variablesText);
  if (environment.error) errors.variablesText = environment.error;
  const secrets = parseEnvironmentText(draft.secretsText);
  if (secrets.error) errors.secretsText = secrets.error;
  return errors;
}

const ENVIRONMENT_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_NAMES = new Set(["__proto__", "constructor", "prototype"]);

/** Parse non-secret NAME=value lines; blank lines and # comments are ignored. */
export function parseEnvironmentText(text: string): {
  values: Record<string, string>;
  error?: string;
} {
  const values: Record<string, string> = {};
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) return { values, error: `Line ${index + 1}: use NAME=value` };
    const name = line.slice(0, separator).trim();
    const value = line.slice(separator + 1);
    if (!ENVIRONMENT_NAME.test(name) || RESERVED_NAMES.has(name))
      return { values, error: `Line ${index + 1}: invalid variable name` };
    if (value.length > 8192 || value.includes("\u0000"))
      return { values, error: `Line ${index + 1}: invalid variable value` };
    if (!(name in values) && Object.keys(values).length >= 50)
      return { values, error: "Use at most 50 environment variables" };
    values[name] = value;
  }
  return { values };
}

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}

function gitDraftErrors(draft: CloudCreateDraft, errors: CloudDraftErrors): void {
  try {
    const url = new URL(draft.repositoryUrl);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.href.length > 2048
    )
      throw new Error();
  } catch {
    errors.repositoryUrl = "Enter an HTTPS project URL without credentials, a query or a fragment";
  }
  if (
    draft.repositoryRef &&
    (draft.repositoryRef.length > 200 || !/^[A-Za-z0-9][A-Za-z0-9/._-]*$/.test(draft.repositoryRef))
  )
    errors.repositoryRef = "Enter a branch, tag or commit without spaces or a leading dash";
}

function additionalRepositoriesError(text: string): string | null {
  const parsed = CloudAdditionalRepositoriesSchema.safeParse(
    parseCloudAdditionalRepositories(text.split("\n")),
  );
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  if (issue?.path.length === 0) return issue.message;
  const index = typeof issue?.path[0] === "number" ? issue.path[0] + 1 : null;
  return `Repository ${index ?? ""}: use an HTTPS GitHub, GitLab or Bitbucket URL, an optional ref, and at most 19 extra repositories with distinct names`.replace(
    "  ",
    " ",
  );
}

export function cloudCreateInput(draft: CloudCreateDraft) {
  const variables = parseEnvironmentText(draft.variablesText).values;
  const secrets = parseEnvironmentText(draft.secretsText).values;
  const additional = parseCloudAdditionalRepositories(draft.additionalRepositoriesText.split("\n"));
  return {
    name: draft.name.trim(),
    projectId: draft.projectId,
    ...(draft.environmentId ? { environmentId: draft.environmentId } : {}),
    region: draft.region?.id ?? "",
    sizeId: draft.size?.id ?? "",
    storageGiB: Number(draft.storageGiB),
    ...(!draft.environmentId && draft.source === "git"
      ? {
          repositoryUrl: draft.repositoryUrl,
          ...(draft.repositoryRef ? { repositoryRef: draft.repositoryRef } : {}),
          ...(additional.length ? { additionalRepositories: additional } : {}),
        }
      : {}),
    ...(!draft.environmentId && draft.setupScript.trim() ? { setupScript: draft.setupScript } : {}),
    ...(!draft.environmentId && Object.keys(variables).length ? { variables } : {}),
    ...(!draft.environmentId && Object.keys(secrets).length ? { secrets } : {}),
    acknowledgeCloudExecution: true as const,
  };
}

export function cloudBudgetCents(text: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}
