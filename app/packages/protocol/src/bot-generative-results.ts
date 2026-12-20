import { z } from "zod";

// COMPAT(botGenerativeResults, ADR-0347): charts, tables, cards, questions and forms a Bot draws in
// its own conversation. Portions Copyright (c) 2026 CopilotKit (MIT;
// see legal/third-party-notices.txt).
// Modified by Amble: one fixed set of components
// shared by the host tools and the app cards, every size bounded, no links that open or load by
// themselves, no approval card (approvals keep their own owners), questions and forms answered by an
// ordinary message instead of suspending the run, and forms that never ask for a secret.
//
// These are Bot tool arguments and results, not WebSocket messages: nothing on the wire changes. A
// host without these tools never offers them; an app without the cards shows the ordinary tool row.
// Bot output is untrusted, so the app validates a result with the same schema before drawing it.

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
const unique = (values: readonly string[]) => new Set(values).size === values.length;

export const GENERATIVE_RECORD_FIELDS_MAX = 16;
export const RecordArgsSchema = z.strictObject({
  title: generativeLine(GENERATIVE_TITLE_MAX).describe(
    "What this record is, e.g. a person or an order",
  ),
  subtitle: generativeLine(200).optional().describe("One line of context under the title"),
  status: generativeLine(40).optional().describe("A short status word, e.g. Approved"),
  statusTone: GenerativeToneSchema.optional(),
  fields: z
    .array(
      z.strictObject({
        label: generativeLine(GENERATIVE_LABEL_MAX),
        value: generativeParagraph(300).describe("Already formatted for a person to read"),
      }),
    )
    .min(1)
    .max(GENERATIVE_RECORD_FIELDS_MAX)
    .describe("The fields, in the order they should be read"),
});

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

export const GENERATIVE_CHECKLIST_MAX = 30;
export const ChecklistArgsSchema = z.strictObject({
  title: generativeLine(GENERATIVE_TITLE_MAX).describe("What this list is"),
  caption: titled.caption,
  items: z
    .array(
      z.strictObject({
        text: generativeParagraph(200),
        done: z.boolean().describe("Whether this task is already finished"),
        note: generativeLine(120).optional().describe("A short aside, e.g. who it is waiting on"),
      }),
    )
    .min(1)
    .max(GENERATIVE_CHECKLIST_MAX)
    .describe("The tasks, in the order they should be done"),
});

export const NoticeArgsSchema = z.strictObject({
  title: generativeLine(GENERATIVE_TITLE_MAX).describe("The headline, in a few words"),
  body: generativeParagraph(600).describe("The explanation, in one or two sentences"),
  tone: GenerativeToneSchema.optional(),
  points: z.array(generativeLine(200)).min(1).max(8).optional().describe("Supporting points"),
});

export const QuoteArgsSchema = z.strictObject({
  quote: generativeParagraph(1000).describe(
    "The quotation itself, without surrounding quote marks",
  ),
  attribution: generativeLine(120).describe("Who said or wrote it"),
  context: generativeLine(200).optional().describe("Where it is from, or why it matters here"),
});

/**
 * A place a card names. The Bot supplies the facts it has; nothing here is looked up by the app,
 * so a place without coordinates is still drawn, just without a map pin.
 */
export const GENERATIVE_PLACES_MAX = 8;
export const GENERATIVE_PLACE_NAME_MAX = 120;
export const GenerativePlaceSchema = z
  .strictObject({
    name: generativeLine(GENERATIVE_PLACE_NAME_MAX).describe(
      "The place, named the way a person would",
    ),
    address: generativeLine(200).optional().describe("Its address, when you have it"),
    lat: figure.min(-90).max(90).optional().describe("Latitude in degrees, with lon"),
    lon: figure.min(-180).max(180).optional().describe("Longitude in degrees, with lat"),
    note: generativeParagraph(400).optional().describe("Your own words about it"),
    rating: z
      .strictObject({
        value: figure.min(0).max(10).describe("The score, on the source's own scale"),
        count: z.number().int().min(0).max(1_000_000_000).optional().describe("How many ratings"),
        source: generativeLine(80).describe("Where the rating comes from"),
        url: z
          .string()
          .max(GENERATIVE_URL_MAX)
          .refine(isPlainWebAddress, { message: "Use an http or https address" })
          .optional()
          .describe("The rating's page, when it has one"),
      })
      .optional(),
    hours: generativeLine(160).optional().describe("Opening hours, as the source states them"),
    price: generativeLine(80).optional().describe("A price or price range, already formatted"),
  })
  .refine((place) => safe(() => (place.lat === undefined) === (place.lon === undefined)), {
    message: "Give both lat and lon, or neither",
    path: ["lat"],
    when: always,
  });

export const GenerativeTravelModeSchema = z
  .enum(["driving", "walking", "transit", "cycling"])
  .describe("How the person would travel");
export type GenerativeTravelMode = z.infer<typeof GenerativeTravelModeSchema>;

export const PlacesArgsSchema = z
  .strictObject({
    ...titled,
    ...provenance,
    places: z
      .array(GenerativePlaceSchema)
      .min(1)
      .max(GENERATIVE_PLACES_MAX)
      .describe("The places, in the order they should be read and numbered on the map"),
    route: z
      .strictObject({
        from: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Index into places. Leave it out when the start is not one of these places; the card then draws no route line or directions",
          ),
        to: z.number().int().min(0).describe("Index into places"),
        mode: GenerativeTravelModeSchema.optional(),
      })
      .optional()
      .describe("A journey between two of the places. Nothing is routed or timed by the app"),
  })
  .refine(sourcedWhenRead, SOURCES_REQUIRED)
  .refine((card) => safe(() => !card.route || card.route.to < card.places.length), {
    message: "The route must name a place in places",
    path: ["route", "to"],
    when: always,
  })
  .refine(
    (card) =>
      safe(
        () => !card.route || card.route.from === undefined || card.route.from < card.places.length,
      ),
    { message: "The route must name a place in places", path: ["route", "from"], when: always },
  )
  .refine(
    (card) =>
      safe(() => !card.route || card.route.from === undefined || card.route.from !== card.route.to),
    { message: "The route needs two different places", path: ["route", "from"], when: always },
  );

/** A page the Bot already published, shown where the conversation is. */
export const PageArgsSchema = z.strictObject({
  artifactId: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[A-Za-z0-9_:@.-]+$/, "Use the id publish_artifact returned")
    .describe("The id publish_artifact returned for the page"),
  caption: generativeParagraph(GENERATIVE_CAPTION_MAX)
    .optional()
    .describe("One line above the page saying what the reader should do with it"),
});

/** Images a local card may show, checked by extension and again by the host. */
export const GENERATIVE_IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".bmp",
  ".ico",
] as const;
export const GENERATIVE_IMAGE_PATH_MAX = 1000;
export const GENERATIVE_IMAGE_MAX_BYTES = 16 * 1024 * 1024;

/**
 * A local image from the host's images, screenshots, cache or attachments folders, such as a
 * screenshot path from a tool result. The host checks the file is an allowed image inside those
 * folders before returning this card, stamps its modification time so the app can refresh a
 * changed file, and the app loads the bytes through its own host session.
 */
export const ImageArgsSchema = z.strictObject({
  path: z
    .string()
    .trim()
    .min(1)
    .max(GENERATIVE_IMAGE_PATH_MAX)
    .describe(
      "Path to a local image file (absolute or ~/) in this computer's images, screenshots, cache, paseo-attachments, desktop-attachments or uploads folder. Supported: png, jpg, jpeg, gif, webp, bmp, ico, up to 16 MB.",
    ),
  title: generativeLine(GENERATIVE_TITLE_MAX).optional().describe("A short title for the image"),
  caption: generativeParagraph(GENERATIVE_CAPTION_MAX)
    .optional()
    .describe("One line under the image saying what the reader should see"),
  mtime: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "When the file last changed, in milliseconds since 1970. Set by the host; leave it out.",
    ),
});

export const GENERATIVE_CHOICES_MAX = 8;
export const ChoicesArgsSchema = z
  .strictObject({
    title: generativeLine(200).describe("The question being asked"),
    summary: generativeParagraph(600).optional().describe("Any context the person needs to choose"),
    multiple: z.boolean().optional().describe("Let the person pick several options, then send"),
    other: z.boolean().optional().describe("Add Other, where the person types their own answer"),
    options: z
      .array(
        z.strictObject({
          label: generativeLine(80).describe("The option, in the words sent back when picked"),
          description: generativeLine(200).optional(),
        }),
      )
      .min(2)
      .max(GENERATIVE_CHOICES_MAX)
      .describe("The options, in the order they should be offered"),
  })
  .refine((card) => safe(() => unique(card.options.map((option) => option.label))), {
    message: "Option labels must be unique",
    path: ["options"],
    when: always,
  });

/**
 * A field that asks for a secret. A form's answer is an ordinary message in the conversation, so a
 * secret typed into one would be kept in the transcript and sent to the model. The rule is
 * `SENSITIVE_FIELD` with Amble's additions, as the teach recorder applies it.
 */
const SECRET_FIELD =
  /password|pass[-_ ]?phrase|secret|token|one.time|verification|credit.card|security.code|passcode|card.?(?:number|num|no)(?![a-z])|cardholder|card.?verification|(?:^|[^a-z])(?:cc-|(?:cvc|cvv|csc|pin|otp)(?![a-z]))|api[-_ ]?key|private[-_ ]?key|recovery[-_ ]?(?:code|phrase)|seed[-_ ]?phrase|\bssn\b|social[-_ ]?security|routing[-_ ]?number|account[-_ ]?number|\biban\b|\b2fa\b|\bmfa\b/i;
/**
 * Everyday phrases that contain token, secret, verification or pin and ask for nothing secret. They
 * are taken out before `SECRET_FIELD` runs, so anything not listed here stays refused, and so does a
 * listed phrase that goes on to say code, number or value. Separators are optional for field ids.
 */
const S = "[-_ ]*";
const HARMLESS_PHRASE = new RegExp(
  "(^|[^a-z])(?:" +
    [
      `tokens?${S}(?:budgets?|limits?|counts?|usage|costs?|window|allowance|cap|length|spend)`,
      `(?:max|maximum|how${S}many|number${S}of|input|output|context)${S}tokens?`,
      `secret${S}(?:santa|ingredients?|garden|sauce|menu|shopper)`,
      `top${S}secret`,
      `verification${S}(?:preferences?|status|frequency|checklist|date|deadline)`,
      `pin${S}(?:colou?rs?|board|style|size|icon|shape)`,
      `(?:map|enamel|lapel|hair|safety|push|drop${S}a)${S}pins?`,
      `pin${S}(?:this|the|a)${S}(?:message|chat|note|post|page|tab)`,
    ].join("|") +
    `)(?![a-z])(?!${S}(?:codes?|numbers?|digits?|values?|keys?)(?![a-z]))`,
  "gi",
);
export const asksForSecret = (...texts: readonly (string | undefined)[]): boolean =>
  texts.some(
    (text) => typeof text === "string" && SECRET_FIELD.test(text.replace(HARMLESS_PHRASE, "$1 ")),
  );

export const GENERATIVE_FORM_FIELDS_MAX = 8;
export const GENERATIVE_FORM_ANSWER_MAX = 2000;
export const GenerativeFieldTypeSchema = z.enum(["text", "email", "number", "select", "textarea"]);
const FormFieldSchema = z
  .strictObject({
    id: z
      .string()
      .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/)
      .describe("Unique key for the field"),
    label: generativeLine(100),
    type: GenerativeFieldTypeSchema,
    required: z.boolean().optional(),
    help: generativeLine(250).optional(),
    options: z
      .array(generativeLine(100))
      .min(1)
      .max(20)
      .optional()
      .describe("Required for select fields"),
    min: figure.optional().describe("Minimum for a number field"),
    max: figure.optional().describe("Maximum for a number field"),
  })
  .refine((field) => safe(() => field.type !== "select" || Boolean(field.options?.length)), {
    message: "A select field needs options",
    path: ["options"],
    when: always,
  })
  .refine((field) => safe(() => !field.options || unique(field.options)), {
    message: "Options must be unique",
    path: ["options"],
    when: always,
  })
  .refine(
    (field) =>
      safe(() => field.min === undefined || field.max === undefined || field.min <= field.max),
    { message: "The minimum must not exceed the maximum", path: ["min"], when: always },
  );
export type GenerativeFormField = z.infer<typeof FormFieldSchema>;

export const FormArgsSchema = z
  .strictObject({
    title: generativeLine(GENERATIVE_TITLE_MAX),
    description: generativeParagraph(500).optional(),
    fields: z.array(FormFieldSchema).min(1).max(GENERATIVE_FORM_FIELDS_MAX),
    submitLabel: generativeLine(40).optional(),
  })
  .refine((form) => safe(() => unique(form.fields.map((field) => field.id))), {
    message: "Field ids must be unique",
    path: ["fields"],
    when: always,
  })
  .refine(
    // Read loosely, not through `rule`: one malformed field must not hide a credential in another.
    (form) => {
      const fields: unknown[] = Array.isArray(form?.fields) ? form.fields : [];
      return !asksForSecret(
        form?.title,
        form?.description,
        form?.submitLabel,
        ...fields.flatMap((raw) => {
          const field = (raw ?? {}) as Partial<GenerativeFormField>;
          const id = typeof field.id === "string" ? field.id.replace(/_/g, " ") : undefined;
          return [id, field.label, field.help];
        }),
      );
    },
    {
      message:
        "A form must never ask for a password, code, key or card or account number. Use request_login so the person types it into the site themselves",
      path: ["fields"],
      when: (payload) => typeof payload.value === "object" && payload.value !== null,
    },
  );

export const GENERATIVE_REVIEW_OPTIONS_MAX = 8;
const ReviewImageSchema = z
  .string()
  .max(200_000)
  .regex(
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/,
    "Use a small PNG, JPEG or WebP data address",
  )
  .describe("A small inline picture of this option, as a data address; never a remote address");
export const ReviewOptionSchema = z.strictObject({
  label: generativeLine(80).describe("The option's name, in the words shown and sent back"),
  description: generativeLine(200).optional().describe("One line saying what this option is"),
  image: ReviewImageSchema.optional(),
});
export type ReviewOption = z.infer<typeof ReviewOptionSchema>;
export const ReviewArgsSchema = z
  .strictObject({
    title: generativeLine(200).describe("What is being reviewed"),
    summary: generativeParagraph(600)
      .optional()
      .describe("Any context the person needs to review the options"),
    options: z
      .array(ReviewOptionSchema)
      .min(1)
      .max(GENERATIVE_REVIEW_OPTIONS_MAX)
      .describe("The options to review, in the order they should appear"),
  })
  .refine((card) => safe(() => unique(card.options.map((option) => option.label))), {
    message: "Option labels must be unique",
    path: ["options"],
    when: always,
  });

export const GENERATIVE_REPORT_DAYS_MAX = 90;
export const ActivityReportArgsSchema = z.strictObject({
  title: generativeLine(GENERATIVE_TITLE_MAX).optional().describe("A heading, in a few words"),
  days: z
    .number()
    .int()
    .min(1)
    .max(GENERATIVE_REPORT_DAYS_MAX)
    .optional()
    .describe("How many days back to count. Defaults to 7"),
});

export type BarChartArgs = z.infer<typeof BarChartArgsSchema>;
export type PieChartArgs = z.infer<typeof PieChartArgsSchema>;
export type LineChartArgs = z.infer<typeof LineChartArgsSchema>;
export type ProgressArgs = z.infer<typeof ProgressArgsSchema>;
export type TableArgs = z.infer<typeof TableArgsSchema>;
export type RecordArgs = z.infer<typeof RecordArgsSchema>;
export type MetricsArgs = z.infer<typeof MetricsArgsSchema>;
export type ChecklistArgs = z.infer<typeof ChecklistArgsSchema>;
export type NoticeArgs = z.infer<typeof NoticeArgsSchema>;
export type QuoteArgs = z.infer<typeof QuoteArgsSchema>;
export type ChoicesArgs = z.infer<typeof ChoicesArgsSchema>;
export type ReviewArgs = z.infer<typeof ReviewArgsSchema>;
export type FormArgs = z.infer<typeof FormArgsSchema>;
export type PlacesArgs = z.infer<typeof PlacesArgsSchema>;
export type PageArgs = z.infer<typeof PageArgsSchema>;
export type ImageArgs = z.infer<typeof ImageArgsSchema>;
export type ActivityReportArgs = z.infer<typeof ActivityReportArgsSchema>;

/**
 * Every component, by the Bot tool that draws it. The key is the tool name and the `component`
 * of its result; a name the app does not know is drawn as the ordinary tool row.
 */
export const GENERATIVE_RESULT_SCHEMAS = {
  show_bar_chart: BarChartArgsSchema,
  show_line_chart: LineChartArgsSchema,
  show_pie_chart: PieChartArgsSchema,
  show_progress: ProgressArgsSchema,
  show_table: TableArgsSchema,
  show_record: RecordArgsSchema,
  show_metrics: MetricsArgsSchema,
  show_checklist: ChecklistArgsSchema,
  show_notice: NoticeArgsSchema,
  show_quote: QuoteArgsSchema,
  show_choices: ChoicesArgsSchema,
  show_review: ReviewArgsSchema,
  show_form: FormArgsSchema,
  show_places: PlacesArgsSchema,
  show_page: PageArgsSchema,
  show_image: ImageArgsSchema,
  show_activity_report: ActivityReportArgsSchema,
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
  | { component: "show_record"; value: RecordArgs }
  | { component: "show_metrics"; value: MetricsArgs }
  | { component: "show_checklist"; value: ChecklistArgs }
  | { component: "show_notice"; value: NoticeArgs }
  | { component: "show_quote"; value: QuoteArgs }
  | { component: "show_choices"; value: ChoicesArgs }
  | { component: "show_review"; value: ReviewArgs }
  | { component: "show_form"; value: FormArgs }
  | { component: "show_places"; value: PlacesArgs }
  | { component: "show_page"; value: PageArgs }
  | { component: "show_image"; value: ImageArgs }
  | { component: "show_activity_report"; value: ActivityReportArgs };

/** What a drawing tool returns: the checked arguments, and a line for the Bot. */
export const GENERATIVE_RESULT_SHOWN = "shown";
export interface GenerativeResultEnvelope {
  type: typeof GENERATIVE_RESULT_SHOWN;
  component: GenerativeResultTool;
  value: unknown;
  /**
   * How show_choices is answered. Beside `value` rather than in it: an older app checks `value`
   * strictly, and this way still draws the options as a pick-one question.
   */
  choice?: { multiple?: boolean; other?: boolean };
  note: string;
}

/** Validates one component's arguments. `null` when they are not a component this version draws. */
export function parseGenerativeResult(component: unknown, value: unknown): GenerativeResult | null {
  if (!isGenerativeResultTool(component)) return null;
  const parsed = GENERATIVE_RESULT_SCHEMAS[component].safeParse(value);
  return parsed.success ? ({ component, value: parsed.data } as GenerativeResult) : null;
}
