// Extracted by Amble from protocol/messages.ts; existing declarations and message exports are retained.
import { z } from "zod";
import { StreamIceServerSchema } from "./remote-desktop.js";

/** Owner-authored argument vector. Project files never supply launch instructions. */
export const ProjectAppLaunchProfileSchema = z
  .object({
    target: z.enum(["project", "file"]),
    arguments: z.array(z.string().max(1000)).min(1).max(64),
    extensions: z
      .array(
        z
          .string()
          .regex(/^\.[a-zA-Z0-9]+$/)
          .max(32),
      )
      .max(32)
      .optional(),
  })
  .strict()
  .superRefine((profile, context) => {
    const required = profile.target === "project" ? "{project}" : "{file}";
    if (!profile.arguments.includes(required))
      context.addIssue({
        code: "custom",
        message: "Include the target placeholder as a separate argument",
      });
    if (
      profile.arguments.some(
        (argument) =>
          argument.includes("\0") ||
          (/[{}]/.test(argument) && argument !== "{project}" && argument !== "{file}") ||
          (profile.target === "project" && argument === "{file}"),
      )
    )
      context.addIssue({ code: "custom", message: "Use only exact project or file placeholders" });
  });
export type ProjectAppLaunchProfile = z.infer<typeof ProjectAppLaunchProfileSchema>;

/**
 * Host-owned Remote Desktop settings: the opaque stream app list the host
 * engine serves plus legacy fields retained for parse compatibility.
 * `binaryPath` and the connection/encoder fields are no longer written or read
 * by the daemon; clients gate the Remote Desktop settings on
 * `server_info.features.streamRemoteApp`.
 */
export const RemoteDesktopStreamAppSchema = z
  .object({
    id: z.string().min(1).max(200),
    /** Unity projects stream a project dir; generic apps stream a file binding. */
    kind: z.enum(["unity-project", "file", "command"]),
    /** Project directory or file path on the host. Never a credential. */
    targetRef: z.string().min(1).max(500),
    /** Optional project association for presentation only; absent means all projects. */
    projectIds: z.array(z.string().min(1).max(200)).min(1).max(100).optional(),
    /** UI label only. Never authority. */
    displayLabel: z.string().min(1).max(200).optional(),
    /** Explicit tool integration; a label or project association grants no authority. */
    projectTool: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9][a-z0-9-]*$/)
      .optional(),
    projectLaunch: ProjectAppLaunchProfileSchema.optional(),
  })
  .passthrough();

export type RemoteDesktopStreamApp = z.infer<typeof RemoteDesktopStreamAppSchema>;

export const RemoteDesktopEncoderSchema = z.enum(["auto", "h264", "hevc", "av1", "software"]);

export type RemoteDesktopEncoder = z.infer<typeof RemoteDesktopEncoderSchema>;

export const RemoteDesktopConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    /** Legacy field retained for parse compatibility. Never read. */
    binaryPath: z.string().max(500).default(""),
    hostAddress: z.string().min(1).max(253).default("127.0.0.1"),
    port: z.number().int().min(1).max(65535).default(47990),
    encoder: RemoteDesktopEncoderSchema.default("auto"),
    bitrateMbps: z.number().int().min(1).max(120).default(30),
    streamApps: z.array(RemoteDesktopStreamAppSchema).default([]),
    /**
     * COMPAT(streamIce): added 2026-09-21. Host-configured STUN/TURN servers
     * for the WebRTC peer connections. Empty keeps LAN-only candidates.
     */
    iceServers: z.array(StreamIceServerSchema).max(8).default([]),
  })
  .passthrough();

export type RemoteDesktopConfig = z.infer<typeof RemoteDesktopConfigSchema>;

/**
 * Patch shape for `remoteDesktop`. Declared field-by-field (instead of
 * `RemoteDesktopConfigSchema.partial()`) because zod still applies inner
 * `.default()` values on parse â€” a defaults-bearing partial would overwrite
 * untouched settings (address, port, apps) with defaults on every toggle.
 */
export const RemoteDesktopConfigPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    binaryPath: z.string().max(500).optional(),
    hostAddress: z.string().min(1).max(253).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    encoder: RemoteDesktopEncoderSchema.optional(),
    bitrateMbps: z.number().int().min(1).max(120).optional(),
    streamApps: z.array(RemoteDesktopStreamAppSchema).optional(),
    iceServers: z.array(StreamIceServerSchema).max(8).optional(),
  })
  .passthrough();

export type RemoteDesktopConfigPatch = z.infer<typeof RemoteDesktopConfigPatchSchema>;

/**
 * A provider + model reference for multi-model orchestration: which model
 * orchestrates and which models act as sub-agents. Field names mirror
 * `AgentSessionConfig` provider/model so applying them is a copy.
 */
export const OrchestrationModelRefSchema = z
  .object({ provider: z.string().min(1), model: z.string().min(1) })
  .passthrough();

export type OrchestrationModelRef = z.infer<typeof OrchestrationModelRefSchema>;
