import { z } from "zod";
import { fetchJson, textOutcome, type ConnectionsReadOutcome } from "../content.js";
import { parseResponse, type GoogleExecuteContext, type GoogleService } from "./shared.js";

const DOCS_API = "https://docs.googleapis.com/v1/documents";
/** Request only the title and paragraph text; full documents can exceed the response cap. */
const DOCUMENT_FIELDS = "title,body(content(paragraph(elements(textRun(content)))))";

const GetDocumentParamsSchema = z.strictObject({
  documentId: z
    .string()
    .min(1)
    .max(256)
    .regex(/^[A-Za-z0-9_-]+$/),
});

const ParagraphElementSchema = z.object({
  textRun: z.object({ content: z.string() }).optional(),
});

const StructuralElementSchema = z.object({
  paragraph: z.object({ elements: z.array(ParagraphElementSchema).optional() }).optional(),
});

const DocumentSchema = z.object({
  title: z.string().optional(),
  body: z.object({ content: z.array(StructuralElementSchema).optional() }).optional(),
});

type Document = z.infer<typeof DocumentSchema>;

function documentText(document: Document): string {
  const parts: string[] = [];
  for (const element of document.body?.content ?? []) {
    for (const item of element.paragraph?.elements ?? []) {
      if (item.textRun) parts.push(item.textRun.content);
    }
  }
  return parts.join("").trim();
}

async function getDocument(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = GetDocumentParamsSchema.parse(context.params);
  const document = parseResponse(
    DocumentSchema,
    await fetchJson(
      context.fetchImpl,
      `${DOCS_API}/${encodeURIComponent(params.documentId)}?fields=${encodeURIComponent(DOCUMENT_FIELDS)}`,
      context.accessToken,
      context.signal,
    ),
  );
  const text = documentText(document);
  return textOutcome({
    providerId: "google-docs",
    operation: "get_document",
    title: document.title ?? "Google document",
    text: text.length > 0 ? text : "(no readable text)",
  });
}

export const DOCS_SERVICE: GoogleService = {
  providerId: "google-docs",
  operations: {
    get_document: { schema: GetDocumentParamsSchema, execute: getDocument },
  },
};
