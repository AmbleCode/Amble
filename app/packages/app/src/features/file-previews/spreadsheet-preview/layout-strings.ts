import { createStrings } from "@/features/file-previews/reader-chrome";
export const SHEET_LAYOUT_STRINGS = {
  "spreadsheetLayout.layout": "Layout",
  "spreadsheetLayout.reading": "Reading",
  "spreadsheetLayout.loading": "Reading saved layout...",
  "spreadsheetLayout.failed":
    "Saved layout is unavailable. Reading view keeps the saved values and editing controls.",
  "spreadsheetLayout.fidelity":
    "Layout uses saved cell styles, dimensions, merges and supported local drawings. Formulas are not recalculated. Cached charts show saved values; unsupported elements are listed below. Font availability depends on this device. Row and column dimensions are bounded to 600 pixels each.",
  "spreadsheetLayout.image": "Saved worksheet image",
  "spreadsheetLayout.chart": "Saved chart: {{title}}",
  "spreadsheetLayout.merged": "{{address}}: {{text}} (merged cell)",
  "spreadsheetLayout.notice.SPREADSHEET_BINARY_MEDIA_UNSUPPORTED":
    "Legacy XLS workbook media extraction is unsupported. The available decoder style fields, dimensions and merges are retained; missing fields are not reconstructed.",
  "spreadsheetLayout.notice.SPREADSHEET_NUMBERS_STYLE_UNSUPPORTED":
    "Numbers gradient and image cell fills are unsupported.",
  "spreadsheetLayout.notice.SPREADSHEET_NUMBERS_TABLE_MAPPING_UNSUPPORTED":
    "A Numbers table could not be matched to an existing worksheet tab.",
  "spreadsheetLayout.notice.SPREADSHEET_NUMBERS_TABLE_CANVAS":
    "Numbers tables keep their existing separate tabs. Images and supported charts are positioned relative to the selected table; a combined whole-sheet canvas is not reconstructed.",
  "spreadsheetLayout.notice.SPREADSHEET_EXTERNAL_MEDIA_BLOCKED":
    "External images and data links are blocked.",
  "spreadsheetLayout.notice.SPREADSHEET_MEDIA_MISSING":
    "A saved drawing refers to a missing package member.",
  "spreadsheetLayout.notice.SPREADSHEET_IMAGE_UNSUPPORTED":
    "An image format or SVG feature is unsupported and was not decoded.",
  "spreadsheetLayout.notice.SPREADSHEET_CHART_UNSUPPORTED":
    "A chart has no supported saved cache or uses unsupported chart features. Supported caches: clustered columns, simple lines and single-series pies.",
  "spreadsheetLayout.notice.SPREADSHEET_CHART_STYLE_APPROXIMATION":
    "Charts use saved data, available titles and series colors, and authored anchors. Advanced chart styling, labels, axis scaling and effects are not reproduced. At most ten category labels are shown; all bounded cached points are plotted.",
  "spreadsheetLayout.notice.SPREADSHEET_DRAWING_SHAPES_UNSUPPORTED":
    "Drawing shapes, connectors and groups are not reproduced.",
  "spreadsheetLayout.notice.SPREADSHEET_IMAGE_TRANSFORM_UNSUPPORTED":
    "Image cropping, rotation and reflections are not reproduced.",
  "spreadsheetLayout.notice.SPREADSHEET_ABSOLUTE_DRAWING_UNSUPPORTED":
    "A drawing anchor is unsupported.",
  "spreadsheetLayout.notice.SPREADSHEET_EMBEDDED_CONTENT_UNSUPPORTED":
    "Embedded objects, controls, legacy drawings and macros remain inert and are not reproduced.",
  "spreadsheetLayout.notice.SPREADSHEET_CONDITIONAL_STYLE_UNSUPPORTED":
    "Conditional formatting is not evaluated.",
  "spreadsheetLayout.notice.SPREADSHEET_MERGE_OUTSIDE_BOUNDS":
    "A merged range exceeds the existing worksheet preview bounds.",
  "spreadsheetLayout.notice.SPREADSHEET_ODS_OBJECT_UNSUPPORTED":
    "An ODS embedded object or chart is unsupported; local worksheet images remain available.",
  "spreadsheetLayout.notice.SPREADSHEET_DRAWING_SIZE_UNSUPPORTED":
    "A drawing has unsupported dimensions.",
  "spreadsheetLayout.notice.SPREADSHEET_DRAWING_OUTSIDE_BOUNDS":
    "A drawing extends beyond the preview bounds or graphic budget.",
  "spreadsheetLayout.notice.SPREADSHEET_TEXT_ROTATION_UNSUPPORTED":
    "Vertical and rotated cell text is not reproduced.",
  "spreadsheetLayout.notice.SPREADSHEET_LAYOUT_LIMIT":
    "Saved layout exceeds a rendering resource bound. Reading view remains available.",
} as const;
export const sheetLayoutText = createStrings(SHEET_LAYOUT_STRINGS);
export function layoutNoticeKey(code: string): keyof typeof SHEET_LAYOUT_STRINGS {
  const key = `spreadsheetLayout.notice.${code}`;
  return key in SHEET_LAYOUT_STRINGS
    ? (key as keyof typeof SHEET_LAYOUT_STRINGS)
    : "spreadsheetLayout.failed";
}
