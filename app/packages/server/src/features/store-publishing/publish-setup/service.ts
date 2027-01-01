import { join } from "node:path";
import {
  listFastlaneActionCatalog,
  resolveActionUnmetRequirements,
  STORE_CREDENTIAL_FILE_NAMES,
  STORE_SIGNING_CREDENTIAL_FILES,
  type StoreReleaseEnvironment,
} from "../store-submission/index.js";
import { hasProjectLane } from "../store-submission/fastlane-safety.js";
import type { AgentPublishAccess } from "../agent-publish/contracts.js";
import type { PublishSetupApprovals } from "./approvals.js";
import { planPublishSetupChange } from "./changes.js";
import {
  ANDROID_LISTING_FIELDS,
  ChangePublishSetupSchema,
  holdsSecret,
  IOS_LISTING_FIELDS,
  PublishSetupError,
  type PublishSetupChange,
} from "./contracts.js";
import { hasProjectFile, projectFile, readProjectFile, writeProjectFile } from "./files.js";

/** Whether the person is here and this chat still asks before acting. Decided by the host. */
export type PublishSetupAttendance = "attended" | "unattended" | "skips-prompts";

export interface PublishSetupPorts {
  approvals: PublishSetupApprovals;
  attendance(agentId: string): Promise<PublishSetupAttendance>;
  /** Identity of the running turn, so a card left over from an earlier turn cannot write. */
  turn(agentId: string): unknown;
  /** Amble permissions off for the owner's own agent: the change is written without a card. */
  skipApproval?(agentId: string): Promise<boolean>;
  environment: StoreReleaseEnvironment;
}

const APPFILE_KEYS = [
  "app_identifier",
  "package_name",
  "team_id",
  "itc_team_id",
  "apple_id",
  "json_key_file",
];

async function authorize(access: AgentPublishAccess): Promise<void> {
  let allowed = false;
  try {
    allowed = await access.authorize();
  } catch {
    /* Unresolved authority fails closed. */
  }
  if (!allowed) throw new PublishSetupError("PUBLISH_SETUP_DENIED");
}

async function assertAttended(ports: PublishSetupPorts, access: AgentPublishAccess): Promise<void> {
  const state = await ports.attendance(access.agentId);
  if (state === "unattended") throw new PublishSetupError("PUBLISH_SETUP_UNATTENDED");
  if (state !== "attended") throw new PublishSetupError("PUBLISH_SETUP_MODE");
}

/** Fixed text files only; anything unreadable, unsafe or secret-shaped is reported, not returned. */
async function safeText(root: string, path: string): Promise<string | null | { withheld: true }> {
  try {
    const text = await readProjectFile(root, path);
    return text !== null && holdsSecret(text) ? { withheld: true } : text;
  } catch {
    return { withheld: true };
  }
}

async function appfileValues(root: string) {
  for (const path of ["Appfile", "fastlane/Appfile"]) {
    const text = await safeText(root, path);
    if (text === null) continue;
    if (typeof text !== "string") return { path, withheld: true as const };
    const values: Record<string, string> = {};
    for (const key of APPFILE_KEYS) {
      const match = new RegExp(`^${key}[ \\t]*\\(?[ \\t]*["']([^"'\\n]*)["']`, "m").exec(text);
      if (match) values[key] = match[1]!;
    }
    // Other lines are not returned: they can be arbitrary Ruby.
    return { path, values };
  }
  return null;
}

async function appIdentifiers(root: string) {
  try {
    const config = JSON.parse((await readProjectFile(root, "app.json")) ?? "null") as {
      expo?: { ios?: { bundleIdentifier?: unknown }; android?: { package?: unknown } };
    } | null;
    const text = (value: unknown) =>
      typeof value === "string" && !holdsSecret(value) ? value.slice(0, 200) : null;
    return {
      appJson: config !== null,
      ios: text(config?.expo?.ios?.bundleIdentifier),
      android: text(config?.expo?.android?.package),
    };
  } catch {
    return { appJson: false, ios: null, android: null };
  }
}

async function listingText(root: string) {
  const entries: Record<string, unknown> = {};
  const wanted = [
    ...IOS_LISTING_FIELDS.map((field) => `fastlane/metadata/en-US/${field}.txt`),
    ...ANDROID_LISTING_FIELDS.map(
      (field) =>
        `fastlane/metadata/android/en-US/${field === "changelog" ? "changelogs/default" : field}.txt`,
    ),
  ];
  for (const path of wanted) {
    const text = await safeText(root, path);
    if (text !== null) entries[path] = typeof text === "string" ? text.slice(0, 4000) : text;
  }
  return entries;
}

/** Which saved credentials exist. Presence only: no key file is ever opened. */
async function savedCredentials(root: string) {
  const files = { ...STORE_CREDENTIAL_FILE_NAMES, ...STORE_SIGNING_CREDENTIAL_FILES };
  const saved: Record<string, boolean> = {};
  for (const [kind, name] of Object.entries(files)) {
    saved[kind] = false;
    for (const directory of [".amble", ".lyre"]) {
      try {
        if (await hasProjectFile(root, `${directory}/store/${name}`)) saved[kind] = true;
      } catch {
        /* An unsafe path counts as not saved. */
      }
    }
  }
  return saved;
}

async function releaseTools(ports: PublishSetupPorts, cwd: string) {
  try {
    const unmet = await resolveActionUnmetRequirements(ports.environment, cwd, {
      probeHostTools: false,
    });
    return listFastlaneActionCatalog(unmet).map((action) => ({
      id: action.id,
      missing: action.unmet ?? null,
    }));
  } catch {
    return null;
  }
}

export function createPublishSetupService(ports: PublishSetupPorts) {
  const writing = new Set<string>();
  return {
    /** Read only; allowed whenever this chat has Publish access to its own project. */
    async read(access: AgentPublishAccess) {
      await authorize(access);
      const root = access.cwd;
      const result = {
        appIdentifiers: await appIdentifiers(root),
        savedCredentials: await savedCredentials(root),
        credentialsAreAddedBy: "the person, in Publish; their contents are never available here",
        appfile: await appfileValues(root),
        listingTextEnUS: await listingText(root),
        projectLane: hasProjectLane({ exists: ports.environment.exists, join }, root),
        releaseTools: await releaseTools(ports, root),
      };
      await authorize(access);
      return result;
    },

    /** One file, shown as a diff, written only after an authorized person approves it. */
    async change(access: AgentPublishAccess, input: unknown, signal?: AbortSignal) {
      const turn = ports.turn(access.agentId);
      await authorize(access);
      const parsed = ChangePublishSetupSchema.safeParse(input);
      if (!parsed.success)
        throw new PublishSetupError(
          "PUBLISH_SETUP_INVALID",
          `That change is not valid: ${parsed.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`,
        );
      const { change, reason } = parsed.data;
      if (
        holdsSecret(JSON.stringify(change)) ||
        holdsSecret(reason ?? "") ||
        holdsSecretText(change)
      )
        throw new PublishSetupError("PUBLISH_SETUP_SECRET");
      await assertAttended(ports, access);
      const plan = await planPublishSetupChange(access.cwd, change);
      // The card shows both sides, so a file already holding a secret is not shown or rewritten.
      if (holdsSecret(plan.before ?? "") || holdsSecret(plan.after))
        throw new PublishSetupError("PUBLISH_SETUP_SECRET");
      if (!turn || ports.turn(access.agentId) !== turn)
        throw new PublishSetupError("PUBLISH_SETUP_NOT_APPROVED");
      const skipped = (await ports.skipApproval?.(access.agentId)) === true;
      const approved =
        skipped ||
        (await ports.approvals.ask({
          agentId: access.agentId,
          projectId: access.projectId,
          cwd: access.cwd,
          plan,
          ...(reason ? { reason } : {}),
          ...(signal ? { signal } : {}),
        }));
      if (!approved) throw new PublishSetupError("PUBLISH_SETUP_NOT_APPROVED");
      const destination = await projectFile(access.cwd, plan.path);
      if (writing.has(destination)) throw new PublishSetupError("PUBLISH_SETUP_BUSY");
      writing.add(destination);
      try {
        await writeProjectFile(access.cwd, plan.path, plan.after, async () => {
          if ((await readProjectFile(access.cwd, plan.path)) !== plan.before)
            throw new PublishSetupError("PUBLISH_SETUP_STALE");
          await authorize(access);
          await assertAttended(ports, access);
          if (ports.turn(access.agentId) !== turn || signal?.aborted)
            throw new PublishSetupError("PUBLISH_SETUP_NOT_APPROVED");
        });
      } finally {
        writing.delete(destination);
      }
      return { status: "written" as const, path: plan.path };
    },
  };
}
export type PublishSetupService = ReturnType<typeof createPublishSetupService>;

/** Free text is screened on its own too, where JSON escaping cannot hide a line-based shape. */
function holdsSecretText(change: PublishSetupChange): boolean {
  return change.kind === "listing-text" && holdsSecret(change.text);
}
