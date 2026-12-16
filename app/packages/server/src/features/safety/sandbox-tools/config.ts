// Adapted from OpenClaw (https://github.com/openclaw/openclaw, tag v2026.12.11):
// src/config/zod-schema.sandbox.ts and docs/gateway/sandboxing. Modified by Amble Contributors.
//
// MIT License
//
// Copyright (c) 2026 OpenClaw Foundation
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

// The file is tiny and local, and a settings change applies to the next session that opens.
// oxlint-disable-next-line paseo/no-sync-io
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { writeJsonFileAtomic } from "../../../server/atomic-file.js";

export const SANDBOX_TOOLS_FILE = "sandbox-tools.json";

export const SANDBOX_MODES = ["off", "non-main", "all"] as const;
export const SANDBOX_SCOPES = ["agent", "session", "shared"] as const;
export const SANDBOX_BACKENDS = ["auto", "docker", "podman"] as const;
export const SANDBOX_WORKSPACE_ACCESS = ["none", "ro", "rw"] as const;

export type SandboxMode = (typeof SANDBOX_MODES)[number];
export type SandboxScope = (typeof SANDBOX_SCOPES)[number];
export type SandboxBackend = (typeof SANDBOX_BACKENDS)[number];
export type SandboxWorkspaceAccess = (typeof SANDBOX_WORKSPACE_ACCESS)[number];

export const DEFAULT_SANDBOX_IMAGE = "debian:bookworm-slim";

const ExtraFolderSchema = z.strictObject({
  /** Absolute path on this computer. */
  hostPath: z.string().min(1),
  /** Absolute path inside the container. Defaults to /mnt/<folder name>. */
  containerPath: z.string().min(1).optional(),
  readOnly: z.boolean().default(true),
});

const EnvNameSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);

export const SandboxToolsConfigSchema = z
  .strictObject({
    /** Alpha switch (Settings > Tools). Off: no sandbox code is on any agent's path. */
    enabled: z.boolean().default(false),
    mode: z.enum(SANDBOX_MODES).default("off"),
    scope: z.enum(SANDBOX_SCOPES).default("agent"),
    backend: z.enum(SANDBOX_BACKENDS).default("auto"),
    workspaceAccess: z.enum(SANDBOX_WORKSPACE_ACCESS).default("none"),
    extraFolders: z.array(ExtraFolderSchema).default([]),
    image: z.string().min(1).default(DEFAULT_SANDBOX_IMAGE),
    /** Runs once, through `sh -lc`, after a container is created. */
    setupCommand: z
      .union([z.string(), z.array(z.string())])
      .transform((value) => (Array.isArray(value) ? value.join("\n") : value))
      .pipe(z.string())
      .optional(),
    /** "none" (no network) or "bridge", or the name of a custom bridge network. */
    network: z.string().min(1).default("none"),
    readOnlyRoot: z.boolean().default(false),
    user: z.string().min(1).optional(),
    memory: z.union([z.string(), z.number()]).optional(),
    cpus: z.number().positive().optional(),
    pidsLimit: z.number().int().positive().default(512),
    env: z.record(EnvNameSchema, z.string()).default({}),
    /** Remove a container that has been idle this long. 0 keeps it until the config changes. */
    idleHours: z.number().int().nonnegative().default(24),
  })
  .superRefine((data, ctx) => {
    const network = data.network.trim().toLowerCase();
    if (network === "host") {
      ctx.addIssue({
        code: "custom",
        path: ["network"],
        message: 'Network mode "host" would remove the sandbox. Use "bridge" or "none".',
      });
    }
    if (network.startsWith("container:")) {
      ctx.addIssue({
        code: "custom",
        path: ["network"],
        message: 'Joining another container\'s network is not supported. Use "bridge" or "none".',
      });
    }
    data.extraFolders.forEach((folder, index) => {
      if (!isAbsoluteHostPath(folder.hostPath)) {
        ctx.addIssue({
          code: "custom",
          path: ["extraFolders", index, "hostPath"],
          message: "Extra folders need an absolute path on this computer.",
        });
      }
      if (folder.containerPath !== undefined && !folder.containerPath.startsWith("/")) {
        ctx.addIssue({
          code: "custom",
          path: ["extraFolders", index, "containerPath"],
          message: "The container path must be absolute.",
        });
      }
    });
  });

export type SandboxToolsConfig = z.output<typeof SandboxToolsConfigSchema>;

export const DEFAULT_SANDBOX_TOOLS_CONFIG: SandboxToolsConfig = SandboxToolsConfigSchema.parse({});

function isAbsoluteHostPath(value: string): boolean {
  return path.posix.isAbsolute(value) || path.win32.isAbsolute(value);
}

export type SandboxToolsConfigRead =
  | { ok: true; config: SandboxToolsConfig; fileState: "missing" | "present" }
  | { ok: false; fileState: "unreadable" | "invalid"; message: string; config: SandboxToolsConfig };

/**
 * Reads `sandbox-tools.json` from the Amble home. A missing file is the default (off). A file that
 * cannot be read or parsed is `ok: false`: whether the sandbox was on is unknown, so callers must
 * not treat `config` (the defaults, for the Settings screen) as "off". The tools host refuses.
 */
export function readSandboxToolsConfig(home: string): SandboxToolsConfigRead {
  let raw: string;
  try {
    raw = readFileSync(path.join(home, SANDBOX_TOOLS_FILE), "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT") {
      return { ok: true, config: DEFAULT_SANDBOX_TOOLS_CONFIG, fileState: "missing" };
    }
    return {
      ok: false,
      fileState: "unreadable",
      message: "The sandbox settings file could not be read.",
      config: DEFAULT_SANDBOX_TOOLS_CONFIG,
    };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      fileState: "invalid",
      message: "The sandbox settings file is not valid JSON.",
      config: DEFAULT_SANDBOX_TOOLS_CONFIG,
    };
  }
  const parsed = SandboxToolsConfigSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      fileState: "invalid",
      message: `The sandbox settings are not valid: ${issue?.path.join(".") || "file"}: ${issue?.message ?? "invalid"}`,
      config: DEFAULT_SANDBOX_TOOLS_CONFIG,
    };
  }
  return { ok: true, config: parsed.data, fileState: "present" };
}

export type SandboxToolsConfigSave =
  | { ok: true; config: SandboxToolsConfig }
  | { ok: false; message: string };

export async function saveSandboxToolsConfig(
  home: string,
  input: unknown,
): Promise<SandboxToolsConfigSave> {
  const parsed = SandboxToolsConfigSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `${issue?.path.join(".") || "settings"}: ${issue?.message ?? "invalid"}`,
    };
  }
  await writeJsonFileAtomic(path.join(home, SANDBOX_TOOLS_FILE), parsed.data);
  return { ok: true, config: parsed.data };
}
