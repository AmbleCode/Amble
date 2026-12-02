import { defineRpc } from "@amble/plugin";
import { z } from "zod";

export const id = z.string().min(1).max(256);
export const scope = z.object({ workspaceId: id, projectId: id }).strict();
export type Scope = z.infer<typeof scope>;
export const pageToken = z.string().max(4096).optional();
export const connection = z
  .object({ origin: z.string().max(2048), revision: id, authenticated: z.boolean() })
  .strict();
export const statusOutput = z.object({ connection: connection.nullable() }).strict();
export const metric = z
  .object({
    key: z.string().min(1).max(250),
    value: z.union([z.number().finite(), z.enum(["NaN", "Infinity", "-Infinity"])]),
    step: z.number().int().safe(),
    timestamp: z.number().int().min(0).max(8_640_000_000_000_000),
  })
  .strict();
export const experiment = z
  .object({ id, name: z.string().max(1024), lifecycle: z.string().max(64) })
  .strict();
export const run = z
  .object({
    id,
    experimentId: id,
    name: z.string().max(1024),
    status: z.string().max(64),
    params: z
      .array(z.object({ key: z.string().max(250), value: z.string().max(6000) }).strict())
      .max(200),
    metrics: z.array(metric).max(200),
  })
  .strict();
export type Run = z.infer<typeof run>;
export const connectedScope = scope.extend({ revision: id }).strict();
export const experimentScope = connectedScope.extend({ experimentId: id }).strict();
export const getStatus = defineRpc({
  name: "connection_status",
  input: scope,
  output: statusOutput,
});
export const configure = defineRpc({
  name: "configure_connection",
  input: scope
    .extend({
      origin: z.string().trim().min(1).max(2048),
      token: z
        .string()
        .max(4096)
        .regex(/^[^\r\n]*$/)
        .optional(),
    })
    .strict(),
  output: statusOutput,
});
export const disconnect = defineRpc({
  name: "disconnect_connection",
  input: connectedScope,
  output: statusOutput,
});
export const listExperiments = defineRpc({
  name: "list_experiments",
  input: connectedScope.extend({ pageToken }).strict(),
  output: z.object({ experiments: z.array(experiment).max(50), nextPageToken: pageToken }).strict(),
});
export const listRuns = defineRpc({
  name: "list_runs",
  input: experimentScope.extend({ pageToken }).strict(),
  output: z.object({ runs: z.array(run).max(25), nextPageToken: pageToken }).strict(),
});
export const compareRuns = defineRpc({
  name: "compare_runs",
  input: experimentScope
    .extend({
      runIds: z
        .array(id)
        .min(1)
        .max(4)
        .refine((ids) => new Set(ids).size === ids.length),
    })
    .strict(),
  output: z.object({ runs: z.array(run).max(4) }).strict(),
});
export const metricHistory = defineRpc({
  name: "metric_history",
  input: experimentScope
    .extend({ runId: id, metricKey: z.string().min(1).max(250), pageToken })
    .strict(),
  output: z.object({ metrics: z.array(metric).max(100), nextPageToken: pageToken }).strict(),
});
