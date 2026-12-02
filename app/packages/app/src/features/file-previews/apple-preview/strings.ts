import { createStrings } from "@/features/file-previews/reader-chrome";

export const APPLE_STRINGS = {
  "apple.layout": "Layout",
  "apple.reading": "Reading",
  "apple.layoutLoading": "Rendering document...",
  "apple.layoutFailed":
    "This document's layout could not be rendered. Its extracted text is available in Reading.",
  "apple.showReading": "Show Reading",
  "apple.layoutDetails":
    "Saved fonts, page or slide geometry, text formatting, tables and supported embedded images are rendered locally. Unavailable fonts may be substituted. Links and scripts are inactive.",
  "apple.layoutFlow":
    "Body text uses saved page margins and explicit breaks. Automatic pagination can differ from Pages.",
  "apple.layoutPartial":
    "{{count}} unsupported effects, objects or unavailable media could not be reproduced fully.",
  "apple.loading": "Loading document...",
  "apple.saved": "Saved preview · It may differ from the current document.",
  "apple.thumbnail": "Saved thumbnail · Other pages or slides may be missing.",
  "apple.text":
    "Text only · May include notes and template text. Layout and reading order may differ.",
  "apple.image.label": "Saved document thumbnail",
  "apple.duplicates.hide": "Hide duplicate text",
  "apple.duplicates.show": "Show duplicate text",
  "apple.duplicates.status":
    "{{hidden}} duplicate text blocks hidden. Real repetitions may also be hidden.",
  "apple.blocks": "{{count}} text blocks",
  "apple.copy": "Copy document text",
  "apple.page.previous": "Previous text blocks",
  "apple.page.next": "Next text blocks",
  "apple.page.position": "Blocks {{start}}–{{end}} of {{total}}",
  "apple.page.previousShort": "Previous",
  "apple.page.nextShort": "Next",
} as const;
export const appleText = createStrings(APPLE_STRINGS);
