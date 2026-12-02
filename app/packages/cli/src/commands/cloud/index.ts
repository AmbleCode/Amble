import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Command } from "commander";
import {
  CloudWorkspaceCreateSchema,
  parseCloudAdditionalRepositories,
  type CloudWorkspaceBridgeRequest,
} from "@getpaseo/protocol/cloud-workspaces";
import { createCloudWorkspacesTransport } from "@getpaseo/client/cloud-workspaces";

export interface CloudCliTarget {
  endpoint: string;
  token: string;
}

/** The control origin and a short-lived account bearer, supplied explicitly by the operator. */
export function cloudCliTarget(environment: NodeJS.ProcessEnv = process.env): CloudCliTarget {
  const endpoint = environment.AMBLE_CLOUD_CONTROL_URL?.trim();
  const token = environment.AMBLE_CLOUD_ACCOUNT_TOKEN?.trim();
  if (!endpoint || !token)
    throw new Error(
      "CLOUD_CLI_NOT_CONFIGURED: set AMBLE_CLOUD_CONTROL_URL and AMBLE_CLOUD_ACCOUNT_TOKEN.",
    );
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error(
      "CLOUD_CLI_NOT_CONFIGURED: AMBLE_CLOUD_CONTROL_URL must be an HTTPS origin without credentials, query or fragment.",
    );
  return { endpoint: url.origin, token };
}

export function parseCloudKeyValues(
  entries: readonly string[] | undefined,
  label: string,
): Record<string, string> | undefined {
  if (!entries?.length) return undefined;
  const values: Record<string, string> = {};
  for (const entry of entries) {
    const separator = entry.indexOf("=");
    if (separator <= 0) throw new Error(`CLOUD_CLI_INVALID: ${label} must use NAME=value.`);
    const name = entry.slice(0, separator).trim();
    const value = entry.slice(separator + 1);
    if (
      !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ||
      ["__proto__", "constructor", "prototype"].includes(name)
    )
      throw new Error(`CLOUD_CLI_INVALID: ${label} has an invalid name.`);
    values[name] = value;
  }
  return values;
}

export interface CloudCreateOptions {
  name: string;
  project: string;
  region: string;
  size: string;
  storage: string;
  environment?: string;
  repo?: string;
  ref?: string;
  extraRepo?: string[];
  setupScript?: string;
  setupScriptFile?: string;
  variable?: string[];
  secret?: string[];
  /** Create from a snapshot of this account's computer (ADR-0155); needs `snapshot` too. */
  restoreFrom?: string;
  snapshot?: string;
}

export function buildCloudCreateInput(options: CloudCreateOptions) {
  if (Boolean(options.restoreFrom) !== Boolean(options.snapshot))
    throw new Error("CLOUD_CLI_INVALID: --restore-from and --snapshot must be given together.");
  const parsed = CloudWorkspaceCreateSchema.safeParse({
    name: options.name,
    projectId: options.project,
    ...(options.environment ? { environmentId: options.environment } : {}),
    region: options.region,
    sizeId: options.size,
    storageGiB: Number(options.storage),
    ...(options.repo ? { repositoryUrl: options.repo } : {}),
    ...(options.ref ? { repositoryRef: options.ref } : {}),
    ...(options.setupScript ? { setupScript: options.setupScript } : {}),
    ...(options.extraRepo?.length
      ? { additionalRepositories: parseCloudAdditionalRepositories(options.extraRepo) }
      : {}),
    ...(parseCloudKeyValues(options.variable, "variable")
      ? { variables: parseCloudKeyValues(options.variable, "variable") }
      : {}),
    ...(parseCloudKeyValues(options.secret, "secret")
      ? { secrets: parseCloudKeyValues(options.secret, "secret") }
      : {}),
    ...(options.restoreFrom && options.snapshot
      ? { restoreFrom: { computerId: options.restoreFrom, snapshotId: options.snapshot } }
      : {}),
    acknowledgeCloudExecution: true,
  });
  if (!parsed.success)
    throw new Error(
      `CLOUD_CLI_INVALID: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`,
    );
  return parsed.data;
}

type Request = (input: CloudWorkspaceBridgeRequest) => Promise<unknown>;

function makeRequest(target: CloudCliTarget, fetcher: typeof fetch = fetch): Request {
  const transport = createCloudWorkspacesTransport({ endpoint: target.endpoint, fetch: fetcher });
  return (input) => transport(input, { accessToken: target.token });
}

function print(value: unknown, json: boolean): void {
  if (json || typeof value !== "string") {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${value}\n`);
}

function jsonOption(command: Command): boolean {
  return command.optsWithGlobals().json === true;
}

async function listComputers(
  request: Request,
): Promise<Array<{ id: string; revision: number; projectId: string }>> {
  const result = (await request({ action: "list" })) as { computers?: unknown };
  if (!Array.isArray(result.computers)) throw new Error("CLOUD_CLI_INVALID: malformed list reply.");
  return result.computers as Array<{ id: string; revision: number; projectId: string }>;
}

async function computerAction(
  request: Request,
  id: string,
  action: "start" | "stop",
  force: boolean,
): Promise<unknown> {
  const computers = await listComputers(request);
  const computer = computers.find((item) => item.id === id);
  if (!computer) throw new Error(`CLOUD_CLI_INVALID: unknown computer ${id}.`);
  if (action === "stop") {
    return request({
      action: "stop",
      id,
      requestId: randomUUID(),
      input: {
        expectedRevision: computer.revision,
        confirmStopActiveTasks: force,
        confirmStopUnknownWorkload: force,
      },
    });
  }
  return request({
    action: "start",
    id,
    requestId: randomUUID(),
    input: { expectedRevision: computer.revision },
  });
}

export function createCloudCommand(): Command {
  const cloud = new Command("cloud").description(
    "Manage Amble Cloud computers using an explicit control origin and account token",
  );

  cloud
    .command("list")
    .description("List cloud computers")
    .action(async (_options, command: Command) => {
      const target = cloudCliTarget();
      const result = await makeRequest(target)({ action: "list" });
      print(result, jsonOption(command));
    });

  cloud
    .command("environments")
    .description("List saved cloud environments")
    .action(async (_options, command: Command) => {
      const target = cloudCliTarget();
      const result = await makeRequest(target)({ action: "environments" });
      print(result, jsonOption(command));
    });

  cloud
    .command("snapshots")
    .description("List a computer's snapshots and which can be restored into a new computer")
    .argument("<computer-id>")
    .action(async (id: string, _options, command: Command) => {
      const target = cloudCliTarget();
      print(await makeRequest(target)({ action: "snapshots", id }), jsonOption(command));
    });

  cloud
    .command("create")
    .description("Create a cloud computer")
    .requiredOption("--name <name>")
    .requiredOption("--project <project-id>")
    .requiredOption("--region <region>")
    .requiredOption("--size <size-id>")
    .requiredOption("--storage <gib>")
    .option("--environment <environment-id>")
    .option("--repo <https-url>")
    .option("--ref <branch-tag-or-commit>")
    .option("--setup-script-file <path>", "shell script to run once after cloning")
    .option(
      "--restore-from <computer-id>",
      "create the disk from a snapshot of another of your computers (the source is never changed)",
    )
    .option("--snapshot <snapshot-id>", "the snapshot to restore (see `cloud snapshots`)")
    .option(
      "--extra-repo <https-url[ ref]>",
      "clone another repository beside the project (repeat up to 19 times)",
      (value, values: string[]) => [...values, value],
      [],
    )
    .option(
      "--variable <name=value>",
      "set an environment variable",
      (value, values: string[]) => [...values, value],
      [],
    )
    .option(
      "--secret <name=value>",
      "set a write-only secret",
      (value, values: string[]) => [...values, value],
      [],
    )
    .action(async (options: CloudCreateOptions, command: Command) => {
      const target = cloudCliTarget();
      const setupScript = options.setupScriptFile
        ? await readFile(options.setupScriptFile, "utf8")
        : options.setupScript;
      const input = buildCloudCreateInput({ ...options, setupScript });
      const result = await makeRequest(target)({
        action: "create",
        requestId: randomUUID(),
        input,
      });
      print(result, jsonOption(command));
    });

  for (const action of ["start", "stop"] as const) {
    cloud
      .command(action)
      .argument("<computer-id>")
      .option("--force", "confirm active or unknown work is interrupted (stop only)")
      .action(async (id: string, options: { force?: boolean }, command: Command) => {
        const target = cloudCliTarget();
        const result = await computerAction(
          makeRequest(target),
          id,
          action,
          options.force === true,
        );
        print(result, jsonOption(command));
      });
  }

  cloud
    .command("delete")
    .argument("<computer-id>")
    .requiredOption("--confirm-delete", "confirm the reviewed delete")
    .option("--delete-storage", "also purge retained storage")
    .action(
      async (
        id: string,
        options: { confirmDelete: boolean; deleteStorage?: boolean },
        command: Command,
      ) => {
        const target = cloudCliTarget();
        const request = makeRequest(target);
        const computers = await listComputers(request);
        const computer = computers.find((item) => item.id === id);
        if (!computer) throw new Error(`CLOUD_CLI_INVALID: unknown computer ${id}.`);
        const result = await request({
          action: "delete",
          id,
          requestId: randomUUID(),
          input: {
            expectedRevision: computer.revision,
            confirmDelete: true,
            deleteStorage: options.deleteStorage === true,
          },
        });
        print(result, jsonOption(command));
      },
    );

  cloud
    .command("resize")
    .description("change the size of a stopped computer; it applies from the next start")
    .argument("<computer-id>")
    .requiredOption("--size <size-id>")
    .action(async (id: string, options: { size: string }, command: Command) => {
      const target = cloudCliTarget();
      const request = makeRequest(target);
      const computers = await listComputers(request);
      const computer = computers.find((item) => item.id === id);
      if (!computer) throw new Error(`CLOUD_CLI_INVALID: unknown computer ${id}.`);
      const result = await request({
        action: "resize",
        id,
        requestId: randomUUID(),
        input: { expectedRevision: computer.revision, sizeId: options.size },
      });
      print(result, jsonOption(command));
    });

  cloud
    .command("save-environment")
    .argument("<computer-id>")
    .requiredOption("--name <name>")
    .action(async (id: string, options: { name: string }, command: Command) => {
      const target = cloudCliTarget();
      const request = makeRequest(target);
      const computers = await listComputers(request);
      const computer = computers.find((item) => item.id === id);
      if (!computer) throw new Error(`CLOUD_CLI_INVALID: unknown computer ${id}.`);
      const result = await request({
        action: "environment-save",
        requestId: randomUUID(),
        input: {
          name: options.name,
          projectId: computer.projectId,
          computerId: computer.id,
          expectedComputerRevision: computer.revision,
        },
      });
      print(result, jsonOption(command));
    });

  cloud
    .command("delete-environment")
    .argument("<environment-id>")
    .action(async (id: string, _options, command: Command) => {
      const target = cloudCliTarget();
      const request = makeRequest(target);
      const result = (await request({ action: "environments" })) as {
        environments?: Array<{ id: string; projectId: string; revision: number }>;
      };
      const environment = result.environments?.find((item) => item.id === id);
      if (!environment) throw new Error(`CLOUD_CLI_INVALID: unknown environment ${id}.`);
      const deleted = await request({
        action: "environment-delete",
        id,
        requestId: randomUUID(),
        input: {
          projectId: environment.projectId,
          expectedRevision: environment.revision,
        },
      });
      print(deleted, jsonOption(command));
    });

  return cloud;
}
