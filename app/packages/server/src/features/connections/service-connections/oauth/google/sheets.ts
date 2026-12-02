import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  fetchJson,
  textOutcome,
  type ConnectionsReadOutcome,
} from "../content.js";
import { parseResponse, type GoogleExecuteContext, type GoogleService } from "./shared.js";

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";

const GetValuesParamsSchema = z.strictObject({
  spreadsheetId: z
    .string()
    .min(1)
    .max(256)
    .regex(/^[A-Za-z0-9_-]+$/),
  range: z.string().min(1).max(256),
});

const ValuesSchema = z.object({
  range: z.string().optional(),
  values: z.array(z.array(z.unknown())).optional(),
});

function cellText(cell: unknown): string {
  if (typeof cell === "string") return cell;
  if (typeof cell === "number" || typeof cell === "boolean") return String(cell);
  return "";
}

async function getValues(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = GetValuesParamsSchema.parse(context.params);
  const payload = parseResponse(
    ValuesSchema,
    await fetchJson(
      context.fetchImpl,
      `${SHEETS_API}/${encodeURIComponent(params.spreadsheetId)}/values/${encodeURIComponent(
        params.range,
      )}`,
      context.accessToken,
      context.signal,
    ),
  );
  const rows = (payload.values ?? []).slice(0, CONTENT_MAX_ITEMS);
  return textOutcome({
    providerId: "google-sheets",
    operation: "get_values",
    title: `Sheet: ${payload.range ?? params.range}`,
    text:
      rows.length === 0
        ? "(no values in that range)"
        : rows.map((row) => row.map(cellText).join("\t")).join("\n"),
  });
}

export const SHEETS_SERVICE: GoogleService = {
  providerId: "google-sheets",
  operations: {
    get_values: { schema: GetValuesParamsSchema, execute: getValues },
  },
};
