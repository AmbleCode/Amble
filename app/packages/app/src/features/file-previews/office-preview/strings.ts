import { createStrings } from "@/features/file-previews/reader-chrome";

/** English source text for the Office reader; locale files are integrated by root. */
export const OFFICE_STRINGS = {
  "office.loading": "Loading document...",
  "office.view.layout": "Layout",
  "office.view.reading": "Reading",
  "office.reading.unavailable":
    "Reading view is unavailable for this document. Choose Layout to see its saved content.",
  "office.reading.fidelity":
    "Reading view shows selectable text and tables. Choose Layout to see page or slide formatting and embedded media. Links and macros are inactive.",
  "office.layout.fidelity":
    "Document layout, fonts and embedded images are rendered locally. Presentation shapes, tables and supported charts retain their saved placement. Font substitutions or unsupported objects may differ from the authoring app. Links and macros remain inactive.",
  "office.noun.slide": "Slide",
  "office.noun.section": "Section",
  "office.slides.title": "Slides",
  "office.sections.title": "Sections",
  "office.outline.title": "Outline",
  "office.slide.previous": "Previous slide",
  "office.slide.next": "Next slide",
  "office.section.previous": "Previous section",
  "office.section.next": "Next section",
  "office.slide.previousShort": "Previous",
  "office.slide.nextShort": "Next",
  "office.slide.position": "{{current}} / {{total}}",
  "office.part.label": "Part {{current}} of {{total}}",
  "office.part.previous": "Previous part",
  "office.part.next": "Next part",
  "office.empty.slide": "No readable text on this slide.",
  "office.empty.section": "No readable text on this section.",
  "office.empty.document": "No readable text in this document.",
  "office.copy.document": "Copy document text",
  "office.copy.slide": "Copy slide text",
  "office.copy.section": "Copy section text",
  "office.table.label": "Document table",
  "office.table.cell": "Row {{row}}, column {{column}}: {{text}}",
  "office.table.copy": "Copy table",
  "office.table.rows": "Rows {{start}}–{{end}} of {{total}}",
  "office.table.columns": "Columns {{start}}–{{end}} of {{total}}",
  "office.table.previousRows": "Previous rows",
  "office.table.nextRows": "Next rows",
  "office.table.previousColumns": "Previous columns",
  "office.table.nextColumns": "Next columns",
  "office.caveat.doc": "Main document text only; headers and notes are omitted.",
  "office.caveat.ppt": "Saved text sections; current order and revisions may differ.",
  "office.caveat.odp": "Slide text may include notes.",
} as const;

export const officeText = createStrings(OFFICE_STRINGS);
export type OfficeText = (
  key: keyof typeof OFFICE_STRINGS,
  values?: Record<string, string | number>,
) => string;
