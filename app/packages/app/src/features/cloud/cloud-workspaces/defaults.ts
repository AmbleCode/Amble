import type {
  CloudWorkspaceCatalog,
  CloudWorkspaceCreate,
} from "@getpaseo/protocol/cloud-workspaces";
import { CloudWorkspaceCreateSchema } from "@getpaseo/protocol/cloud-workspaces";
import { cloudCreateInput, cloudDraftErrors, type CloudCreateDraft } from "./draft";

/** Stable identifiers for the one-switch default computer. */
export const DEFAULT_CLOUD_NAME = "Amble Cloud";
export const DEFAULT_CLOUD_PROJECT_ID = "amble-cloud";
/** The plan reference machine, and the inclusive storage allowance. */
export const DEFAULT_CLOUD_MEMORY_MIB = 4096;
export const DEFAULT_CLOUD_STORAGE_GIB = 10;

export interface CloudDefaultCreate {
  draft: CloudCreateDraft;
  input: CloudWorkspaceCreate;
}

/**
 * Choose a reviewable default for the "Run Amble in the Cloud" switch. It never
 * guesses a price: a size without a reported hourly price is not offered, and a
 * catalog with no region, no priced size or an unusable storage range returns
 * null so the caller sends the person to the explicit setup form instead.
 */
export function defaultCloudCreate(
  catalog: CloudWorkspaceCatalog,
  maxStorageGiB = catalog.maxStorageGiB,
): CloudDefaultCreate | null {
  const region = catalog.regions[0];
  if (!catalog.available || !region) return null;
  const priced = catalog.sizes.filter((size) => size.computeHourlyCents !== null);
  const preferred =
    priced
      .filter((size) => size.memoryMiB >= DEFAULT_CLOUD_MEMORY_MIB)
      .sort(
        (a, b) => a.computeHourlyCents! - b.computeHourlyCents! || a.memoryMiB - b.memoryMiB,
      )[0] ?? [...priced].sort((a, b) => a.computeHourlyCents! - b.computeHourlyCents!)[0];
  if (!preferred) return null;
  const minimum = catalog.minStorageGiB ?? 1;
  const storageGiB = Math.min(Math.max(DEFAULT_CLOUD_STORAGE_GIB, minimum), maxStorageGiB);
  if (storageGiB < minimum || storageGiB < 1) return null;
  const draft: CloudCreateDraft = {
    name: DEFAULT_CLOUD_NAME,
    projectId: DEFAULT_CLOUD_PROJECT_ID,
    source: "empty",
    repositoryUrl: "",
    repositoryRef: "",
    additionalRepositoriesText: "",
    setupScript: "",
    environmentId: null,
    region: { id: region.id, label: region.label },
    size: { id: preferred.id, label: preferred.label },
    storageGiB: String(storageGiB),
    variablesText: "",
    secretsText: "",
  };
  if (Object.keys(cloudDraftErrors(draft, maxStorageGiB, minimum)).length) return null;
  const input = CloudWorkspaceCreateSchema.safeParse(cloudCreateInput(draft));
  if (!input.success) return null;
  return { draft, input: input.data };
}
