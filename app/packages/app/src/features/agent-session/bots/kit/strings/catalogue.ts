import type { SupportedLocale } from "@/i18n/locales";
import { ar } from "./locales/ar";
import { de } from "./locales/de";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { id } from "./locales/id";
import { it } from "./locales/it";
import { ja } from "./locales/ja";
import { ko } from "./locales/ko";
import { pl } from "./locales/pl";
import { ptBR } from "./locales/pt-BR";
import { ru } from "./locales/ru";
import { tr } from "./locales/tr";
import { uk } from "./locales/uk";
import { zhCN } from "./locales/zh-CN";
import { zhTW } from "./locales/zh-TW";
import { isOwnWords } from "./own-words";
import { SOURCES, type Source } from "./sources";

/**
 * The new Bots layout's words in each language Amble ships for Bots, keyed by the English text as
 * the code writes it (`sources.ts`). English is the source itself. A phrase a locale lacks, or a
 * language Amble does not ship, shows in English.
 */
export type BotsLocale = SupportedLocale;
export type BotsStrings = Readonly<Record<Source, string>>;

const LOCALES: Readonly<Partial<Record<BotsLocale, BotsStrings>>> = {
  de,
  id,
  it,
  pl,
  tr,
  "zh-TW": zhTW,
  ar,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
};

/** The locales with their own words, English excluded. */
export const TRANSLATED_LOCALES = Object.keys(LOCALES) as BotsLocale[];

/**
 * Phrases with a gap in the middle that only make sense as a label, a button or an alert, never
 * as the whole text of a row: they are looked up for labels and alerts, not for a Bot's own text
 * that happens to read the same.
 */
const LABEL_ONLY: ReadonlySet<string> = new Set([
  "Disconnect {0}",
  "Disconnect {0}?",
  "Remove {0}",
  "Remove {0}?",
  "Connect {0}",
  "Request {0}",
  "Talk to {0}",
  "Use {0}",
]);

interface Pattern {
  readonly source: string;
  readonly expression: RegExp;
  readonly labelOnly: boolean;
  /** How many literal characters the pattern fixes: more specific patterns are tried first. */
  readonly weight: number;
}

const GAP = /\{(\d)\}/g;

function escapeLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compile(source: string): Pattern {
  let expression = "";
  let last = 0;
  for (const match of source.matchAll(GAP)) {
    expression += escapeLiteral(source.slice(last, match.index)) + "(.+?)";
    last = (match.index ?? 0) + match[0].length;
  }
  expression += escapeLiteral(source.slice(last));
  return {
    source,
    expression: new RegExp(`^${expression}$`, "s"),
    labelOnly: LABEL_ONLY.has(source),
    weight: source.replace(GAP, "").length,
  };
}

const PATTERNS: readonly Pattern[] = SOURCES.filter((source) =>
  /\{\d\}/.test(source),
)
  .map(compile)
  .sort((a, b) => b.weight - a.weight);

function fill(template: string, pieces: readonly string[]): string {
  return template.replace(
    GAP,
    (_match, index: string) => pieces[Number(index)] ?? "",
  );
}

export interface TranslateOptions {
  /** A control's label or an alert: phrases only meant for those may match too. */
  label?: boolean;
  /** The code wrote this text and asks for it by name, whatever a person may also have typed. */
  written?: boolean;
}

/**
 * The text in `locale`, or the same text when there is no translation. Whole phrases match
 * exactly; phrases with a gap match a sentence the shared screens built and put its pieces back,
 * translating a piece that is itself a phrase ("Today"). Space around the text is kept.
 */
export function translateSource(
  text: string,
  locale: BotsLocale,
  options: TranslateOptions = {},
): string {
  if (locale === "en") return text;
  const strings = LOCALES[locale];
  if (!strings) return text;
  return translateWith(text, strings, options, 1);
}

function translateWith(
  text: string,
  strings: BotsStrings,
  options: TranslateOptions,
  depth: number,
): string {
  if (!options.written && isOwnWords(text)) return text;
  const exact = (strings as Readonly<Record<string, string>>)[text];
  if (exact !== undefined) return exact;
  const core = text.trim();
  if (core !== text && core.length > 0) {
    const translated = translateWith(core, strings, options, depth);
    if (translated !== core) return text.replace(core, translated);
    return text;
  }
  if (!/\d|[A-Za-z]/.test(text)) return text;
  for (const pattern of PATTERNS) {
    if (pattern.labelOnly && !options.label) continue;
    const match = pattern.expression.exec(text);
    if (!match) continue;
    const template = (strings as Readonly<Record<string, string>>)[
      pattern.source
    ];
    if (template === undefined) continue;
    const pieces = match
      .slice(1)
      .map((piece) =>
        depth > 0 ? translateWith(piece, strings, options, depth - 1) : piece,
      );
    return fill(template, pieces);
  }
  return text;
}

const FIELD = /\{\{(\w+)\}\}/g;

/** `{{name}}` fields filled from `values`; a field with no value stays as written. */
export function interpolate(
  text: string,
  values?: Record<string, unknown>,
): string {
  if (!values) return text;
  return text.replace(FIELD, (field, name: string) =>
    name in values ? String(values[name]) : field,
  );
}

/** The locale an i18n language code means: "pt" is pt-BR, "es-MX" is es, anything else English. */
export function botsLocaleOf(language: string | undefined | null): BotsLocale {
  if (!language) return "en";
  if (language === "en" || language in LOCALES) return language as BotsLocale;
  const base = language.split(/[-_]/)[0]?.toLowerCase() ?? "";
  if (base === "pt") return "pt-BR";
  if (base === "zh") return "zh-CN";
  return base in LOCALES ? (base as BotsLocale) : "en";
}
