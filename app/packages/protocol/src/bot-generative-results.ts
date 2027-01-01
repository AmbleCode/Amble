import { z } from "zod";

// The charts, tables and figures a dashboard artifact holds (artifact-dashboard.ts). Portions
// Copyright (c) 2026 CopilotKit (MIT; see legal/third-party-notices.txt).
// Modified by Amble: one fixed set of components, every size bounded, and no links that open or
// load by themselves. The Bot card tools that also used these shapes were removed in 0.2.10
// (retired-generative-ui.ts); the component names stay, because saved dashboards hold them.
//
// Content is untrusted, so the app validates a block with the same schema before drawing it.

/** C0 controls (tab and newline allowed in paragraphs only), DEL and bidirectional overrides. */
// eslint-disable-next-line no-control-regex
const PARAGRAPH_FORBIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;
// eslint-disable-next-line no-control-regex
const LINE_FORBIDDEN = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;

/** One line of text a person reads. Not blank, no control or direction-override characters. */
export const generativeLine = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0 && !LINE_FORBIDDEN.test(value), {
      message: "Use plain text on one line",
    });
/** A short paragraph: like a line, but newlines are kept. */
export const generativeParagraph = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0 && !PARAGRAPH_FORBIDDEN.test(value), {
      message: "Use plain text",
    });

/**
 * A rule across fields. Zod skips these once any field has the wrong type, so a Bot would hear about
 * them one retry at a time; this runs them regardless. A value too malformed to read passes here,
 * because the field's own error already refuses it.
 */
function safe(check: () => boolean): boolean {
  try {
    return check();
  } catch {
    return true;
  }
}
const always = () => true;

export const GENERATIVE_NUMBER_LIMIT = 1e15;
const figure = z.number().min(-GENERATIVE_NUMBER_LIMIT).max(GENERATIVE_NUMBER_LIMIT);

export const GENERATIVE_TITLE_MAX = 120;
export const GENERATIVE_CAPTION_MAX = 300;
export const GENERATIVE_LABEL_MAX = 60;
export const GENERATIVE_SOURCES_MAX = 5;
export const GENERATIVE_URL_MAX = 500;

/** An http(s) address without sign-in parts. The app shows it as text; nothing opens or loads it. */
export function isPlainWebAddress(value: string): boolean {
  if (LINE_FORBIDDEN.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

export const GenerativeSourceSchema = z.strictObject({
  title: generativeLine(GENERATIVE_TITLE_MAX).describe(
    "The page, report or dataset, named the way a person would",
  ),
  url: z
    .string()
    .max(GENERATIVE_URL_MAX)
    .refine(isPlainWebAddress, { message: "Use an http or https address" })
    .optional()
    .describe("Its address, when it has one. Shown as text; never made up"),
});

/**
 * Where the figures came from, drawn under every chart. A chart is the most confident-looking thing
 * a Bot can produce, and a recalled number looks exactly like one read this morning, so the Bot says
 * which it is every time.
 */
export const GenerativeBasisSchema = z.enum(["read", "given", "own-knowledge"]);
export type GenerativeBasis = z.infer<typeof GenerativeBasisSchema>;
const provenance = {
  basis: GenerativeBasisSchema.describe(
    "Where the figures come from. read: you read them with a tool in this conversation, and sources lists what you read. given: the person supplied them. own-knowledge: you recalled them without looking them up; the card then says they are unchecked",
  ),
  sources: z
    .array(GenerativeSourceSchema)
    .min(1)
    .max(GENERATIVE_SOURCES_MAX)
    .optional()
    .describe("What you read the figures from. Required when basis is read"),
  asOf: generativeLine(40)
    .optional()
    .describe("When the figures are from, e.g. 'Q3 2026'. Leave out for figures that do not date"),
};
const titled = {
  title: generativeLine(GENERATIVE_TITLE_MAX).describe("A short title"),
  caption: generativeParagraph(GENERATIVE_CAPTION_MAX)
    .optional()
    .describe("One line under the title saying what the reader should take from it"),
};
const sourcedWhenRead = (value: { basis?: GenerativeBasis; sources?: unknown[] }) =>
  safe(() => value.basis !== "read" || (value.sources?.length ?? 0) > 0);
const SOURCES_REQUIRED = {
  message: "Name the sources you read",
  path: ["sources"],
  when: always,
};

const PointSchema = z.strictObject({
  label: generativeLine(GENERATIVE_LABEL_MAX).describe("What this point is called"),
  value: figure.describe("Its value"),
});

export const GENERATIVE_BAR_POINTS_MAX = 24;
export const BarChartArgsSchema = z
  .strictObject({
    ...titled,
    ...provenance,
    points: z
      .array(PointSchema)
      .min(1)
      .max(GENERATIVE_BAR_POINTS_MAX)
      .describe("One bar per point, in the order they should appear"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED);

export const GENERATIVE_PIE_POINTS_MAX = 8;
export const PieChartArgsSchema = z
  .strictObject({
    ...titled,
    ...provenance,
    points: z
      .array(PointSchema.extend({ value: figure.min(0).describe("Its share; not negative") }))
      .min(1)
      .max(GENERATIVE_PIE_POINTS_MAX)
      .describe("One slice per point. Values are summed to make the whole"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED)
  .refine((chart) => safe(() => chart.points.some((point) => point.value > 0)), {
    message: "At least one slice must be larger than zero",
    path: ["points"],
    when: always,
  });

export const GENERATIVE_LINE_LABELS_MAX = 60;
export const GENERATIVE_LINE_SERIES_MAX = 6;
export const LineChartArgsSchema = z
  .strictObject({
    ...titled,
    ...provenance,
    labels: z
      .array(generativeLine(40))
      .min(2)
      .max(GENERATIVE_LINE_LABELS_MAX)
      .describe("The x axis in order, e.g. months"),
    series: z
      .array(
        z.strictObject({
          name: generativeLine(GENERATIVE_LABEL_MAX).describe("What this line is called"),
          values: z
            .array(figure)
            .min(2)
            .max(GENERATIVE_LINE_LABELS_MAX)
            .describe("One value per label, in the same order"),
        }),
      )
      .min(1)
      .max(GENERATIVE_LINE_SERIES_MAX)
      .describe("One line per series"),
    filled: z
      .boolean()
      .optional()
      .describe("Fill the area under each line, for volume or accumulation rather than a rate"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED)
  .refine(
    (chart) =>
      safe(() => chart.series.every((series) => series.values.length === chart.labels.length)),
    {
      message: "Every series needs exactly one value per label",
      path: ["series"],
      when: always,
    },
  );

export const GENERATIVE_PROGRESS_POINTS_MAX = 12;
export const ProgressArgsSchema = z
  .strictObject({
    ...titled,
    ...provenance,
    points: z
      .array(
        z.strictObject({
          label: generativeLine(GENERATIVE_LABEL_MAX).describe("What is being tracked"),
          value: figure.min(0).describe("How far it has got"),
          target: figure.gt(0).describe("What the value is measured against"),
        }),
      )
      .min(1)
      .max(GENERATIVE_PROGRESS_POINTS_MAX)
      .describe("One row per thing being tracked"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED);

export const GENERATIVE_TABLE_COLUMNS_MAX = 8;
export const GENERATIVE_TABLE_ROWS_MAX = 100;
export const GENERATIVE_TABLE_CELL_MAX = 300;
/** All the text in one table, so the largest table stays a size a phone draws at once. */
export const GENERATIVE_TABLE_TEXT_MAX = 20_000;
const CellSchema = z.union([generativeParagraph(GENERATIVE_TABLE_CELL_MAX), figure]);
export const TableArgsSchema = z
  .strictObject({
    ...titled,
    basis: GenerativeBasisSchema.optional().describe(provenance.basis.description ?? ""),
    sources: provenance.sources,
    asOf: provenance.asOf,
    columns: z
      .array(generativeLine(80))
      .min(1)
      .max(GENERATIVE_TABLE_COLUMNS_MAX)
      .describe("Unique column labels, in display order"),
    rows: z
      .array(
        z.strictObject({
          cells: z.array(CellSchema).min(1).max(GENERATIVE_TABLE_COLUMNS_MAX),
        }),
      )
      .min(1)
      .max(GENERATIVE_TABLE_ROWS_MAX)
      .describe("One cell per column. Use numbers for quantities so sorting is numeric"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED)
  .refine((table) => safe(() => new Set(table.columns).size === table.columns.length), {
    message: "Column labels must be unique",
    path: ["columns"],
    when: always,
  })
  .refine(
    (table) => safe(() => table.rows.every((row) => row.cells.length === table.columns.length)),
    { message: "Every row needs exactly one cell per column", path: ["rows"], when: always },
  )
  .refine(
    (table) =>
      safe(
        () =>
          table.rows.reduce(
            (total, row) =>
              total +
              row.cells.reduce<number>(
                (sum, cell) => sum + (typeof cell === "string" ? cell.length : 0),
                0,
              ),
            0,
          ) <= GENERATIVE_TABLE_TEXT_MAX,
      ),
    {
      message: `Keep the table under ${GENERATIVE_TABLE_TEXT_MAX} characters`,
      path: ["rows"],
      when: always,
    },
  );

export const GenerativeToneSchema = z
  .enum(["neutral", "positive", "caution", "negative"])
  .describe(
    "How this reads at a glance. Use negative and caution sparingly, for a refusal, a breach or a failure",
  );
export type GenerativeTone = z.infer<typeof GenerativeToneSchema>;
export const GENERATIVE_METRICS_MAX = 6;
export const MetricsArgsSchema = z
  .strictObject({
    ...titled,
    ...provenance,
    metrics: z
      .array(
        z.strictObject({
          label: generativeLine(GENERATIVE_LABEL_MAX),
          value: generativeLine(40).describe("Already formatted, including any unit or currency"),
          change: generativeLine(GENERATIVE_LABEL_MAX)
            .optional()
            .describe("The movement, e.g. '+12% on last month'"),
          changeTone: GenerativeToneSchema.optional(),
        }),
      )
      .min(1)
      .max(GENERATIVE_METRICS_MAX)
      .describe("Up to six headline figures. More than that wants a table"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED);

export type BarChartArgs = z.infer<typeof BarChartArgsSchema>;
export type PieChartArgs = z.infer<typeof PieChartArgsSchema>;
export type LineChartArgs = z.infer<typeof LineChartArgsSchema>;
export type ProgressArgs = z.infer<typeof ProgressArgsSchema>;
export type TableArgs = z.infer<typeof TableArgsSchema>;
export type MetricsArgs = z.infer<typeof MetricsArgsSchema>;

/** Every component a dashboard block can name. */
export const GENERATIVE_RESULT_SCHEMAS = {
  show_bar_chart: BarChartArgsSchema,
  show_line_chart: LineChartArgsSchema,
  show_pie_chart: PieChartArgsSchema,
  show_progress: ProgressArgsSchema,
  show_table: TableArgsSchema,
  show_metrics: MetricsArgsSchema,
} as const;
export type GenerativeResultTool = keyof typeof GENERATIVE_RESULT_SCHEMAS;
export const isGenerativeResultTool = (name: unknown): name is GenerativeResultTool =>
  typeof name === "string" && Object.hasOwn(GENERATIVE_RESULT_SCHEMAS, name);

export type GenerativeResult =
  | { component: "show_bar_chart"; value: BarChartArgs }
  | { component: "show_line_chart"; value: LineChartArgs }
  | { component: "show_pie_chart"; value: PieChartArgs }
  | { component: "show_progress"; value: ProgressArgs }
  | { component: "show_table"; value: TableArgs }
  | { component: "show_metrics"; value: MetricsArgs };

/** Validates one component's arguments. `null` when they are not a component this version draws. */
export function parseGenerativeResult(component: unknown, value: unknown): GenerativeResult | null {
  if (!isGenerativeResultTool(component)) return null;
  const parsed = GENERATIVE_RESULT_SCHEMAS[component].safeParse(value);
  return parsed.success ? ({ component, value: parsed.data } as GenerativeResult) : null;
}
