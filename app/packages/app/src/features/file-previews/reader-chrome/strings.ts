/**
 * English source strings for the shared reader chrome. Locale resource files are
 * root-owned: components call `readerText`, which passes the English text as the
 * i18next `defaultValue`, so an unlisted locale shows English until translated.
 */
export const READER_CHROME_STRINGS = {
  "readerChrome.toolbar.label": "Reader tools",
  "readerChrome.more.label": "More actions",
  "readerChrome.more.download": "Download",

  "readerChrome.find.open": "Find",
  "readerChrome.find.placeholder": "Find in document",
  "readerChrome.find.clear": "Clear search",
  "readerChrome.find.next": "Next match",
  "readerChrome.find.previous": "Previous match",
  "readerChrome.find.close": "Close find",
  "readerChrome.find.count": "{{current}} of {{total}}",
  "readerChrome.find.countLimited": "{{current}} of {{total}}+",
  "readerChrome.find.none": "No matches",
  "readerChrome.find.scanning": "Searching {{scanned}} of {{total}}...",
  "readerChrome.find.failed": "Search could not read the document",
  "readerChrome.find.retry": "Retry search",
  "readerChrome.find.truncated": "Very long sections were searched in part",

  "readerChrome.copy.action": "Copy",
  "readerChrome.copy.copied": "Copied",
  "readerChrome.copy.truncated": "Copied the first part. The text is too large to copy whole",
  "readerChrome.copy.empty": "Nothing to copy",
  "readerChrome.copy.failed": "Unable to copy",

  "readerChrome.textSize.label": "Text size",
  "readerChrome.textSize.smaller": "Smaller text",
  "readerChrome.textSize.larger": "Larger text",
  "readerChrome.textSize.reset": "Reset text size",
  "readerChrome.textSize.value": "{{percent}}%",
  "readerChrome.lineSpacing.label": "Line spacing",
  "readerChrome.lineSpacing.compact": "Compact",
  "readerChrome.lineSpacing.comfortable": "Comfortable",
  "readerChrome.lineSpacing.relaxed": "Relaxed",
  "readerChrome.width.label": "Reading width",
  "readerChrome.width.narrow": "Narrow",
  "readerChrome.width.medium": "Medium",
  "readerChrome.width.wide": "Wide",

  "readerChrome.outline.open": "Outline",
  "readerChrome.outline.title": "Outline",
  "readerChrome.outline.filter": "Filter outline",
  "readerChrome.outline.filterClear": "Clear outline filter",
  "readerChrome.outline.empty": "Nothing matches",
  "readerChrome.outline.close": "Close outline",

  "readerChrome.fidelity.contentPreview": "Content preview",
  "readerChrome.fidelity.savedPreview": "Saved preview",
  "readerChrome.fidelity.savedThumbnail": "Saved thumbnail",
  "readerChrome.fidelity.textOnly": "Text only",
  "readerChrome.fidelity.savedValues": "Saved values",
  "readerChrome.fidelity.reflowedText": "Reflowed text",
  "readerChrome.fidelity.readOnlyArchive": "Read-only archive",
  "readerChrome.fidelity.legacyPreview": "Legacy preview",
  "readerChrome.fidelity.details": "{{label}}: preview details",

  "readerChrome.status.loading": "Loading...",
  "readerChrome.status.empty": "Nothing to show",
  "readerChrome.status.unavailable": "This file cannot be previewed here",
  "readerChrome.status.disconnected": "Host disconnected",
  "readerChrome.status.denied": "This file is not available",
  "readerChrome.status.failed": "Unable to read this file",
  "readerChrome.status.details": "Details",
  "readerChrome.status.copyDetails": "Copy details",
  "readerChrome.status.download": "Download original",
  "readerChrome.status.retry": "Retry",
} as const;

export type ReaderChromeStringKey = keyof typeof READER_CHROME_STRINGS;

export type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Reader strings whose meaning already has an app-wide, translated key. They resolve through
 * that key (English text remains the default), so no new translation is needed for them.
 */
export const SHARED_APP_KEYS: Partial<Record<ReaderChromeStringKey, string>> = {
  "readerChrome.copy.action": "common.actions.copy",
  "readerChrome.status.details": "common.actions.details",
  "readerChrome.status.retry": "common.actions.retry",
};

/** Translate through the caller's `t`, falling back to the English source text. */
export function readerText(
  t: Translate,
  key: ReaderChromeStringKey,
  values?: Record<string, string | number>,
): string {
  return t(SHARED_APP_KEYS[key] ?? key, { defaultValue: READER_CHROME_STRINGS[key], ...values });
}

/**
 * A typed translator for one reader's own strings: `const text = createStrings({...})`, then
 * `text(t, "key", values)`. The English object is the default value, so a locale without the
 * key shows English until root integrates translations.
 */
export function createStrings<const Defaults extends Record<string, string>>(defaults: Defaults) {
  return (
    t: Translate,
    key: keyof Defaults & string,
    values?: Record<string, string | number>,
  ): string => t(key, { defaultValue: defaults[key], ...values });
}
