import { createStrings } from "@/features/file-previews/reader-chrome";

export const EBOOK_STRINGS = {
  "ebook.contents": "Contents",
  "ebook.chapter": "Current chapter",
  "ebook.find": "Find in chapter",
  "ebook.searchBook": "Search whole book",
  "ebook.previous": "Previous",
  "ebook.next": "Next",
  "ebook.previousChapter": "Previous chapter",
  "ebook.nextChapter": "Next chapter",
  "ebook.loading": "Reading book...",
  "ebook.chapterLoading": "Reading chapter...",
  "ebook.failed": "Unable to read this book.",
  "ebook.empty": "No readable text in this chapter",
  "ebook.rail": "Show contents beside book",
  "ebook.fidelity":
    "Reflowed text. Original CSS, fixed-page layout, images, links, SVG/math, media, scripts and interactive content are omitted. Choose Layout to see the publication as authored. No book resources are fetched remotely.",
  "ebook.view": "Book view",
  "ebook.layout": "Layout",
  "ebook.reading": "Reading",
  "ebook.layoutTitle": "Book chapter layout",
  "ebook.layoutLoading": "Preparing the book layout...",
  "ebook.layoutFailed": "Layout is unavailable for this chapter.",
  "ebook.showReading": "Show reading view",
  "ebook.layoutFidelity":
    "The chapter is shown with the book's own styles, fonts, images and media taken from the book file. Scripts, forms, embedded objects, links to other files and remote content are removed, and nothing is fetched from the network. Find and text size apply to Reading.",
  "ebook.layoutRemoved": "Removed for safety: {{count}} scripts, form controls or similar items.",
  "ebook.layoutPartial": "Not shown in this chapter: {{items}}.",
  "ebook.loss.images": "{{count}} images",
  "ebook.loss.graphics": "{{count}} vector graphics",
  "ebook.loss.media": "{{count}} audio or video items",
  "ebook.loss.fonts": "{{count}} fonts",
  "ebook.loss.styles": "{{count}} style resources",
  "ebook.loss.embedded": "{{count}} embedded objects",
  "ebook.loss.pageSize": "the fixed page size (shown as flowing text)",
  "ebook.loss.other": "{{count}} other items",
} as const;
export const ebookText = createStrings(EBOOK_STRINGS);
