import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { LANGUAGE_OPTIONS } from "@/i18n/locales";
import {
  botsLocaleOf,
  interpolate,
  translateSource,
  TRANSLATED_LOCALES,
} from "./catalogue";
import { translateChildren } from "./children";
import { forgetOwnWords, keepAsWritten } from "./own-words";
import { ar } from "./locales/ar";
import { de } from "./locales/de";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { id } from "./locales/id";
import { it as itLocale } from "./locales/it";
import { ja } from "./locales/ja";
import { ko } from "./locales/ko";
import { pl } from "./locales/pl";
import { ptBR } from "./locales/pt-BR";
import { ru } from "./locales/ru";
import { tr } from "./locales/tr";
import { uk } from "./locales/uk";
import { zhCN } from "./locales/zh-CN";
import { zhTW } from "./locales/zh-TW";
import { SOURCES } from "./sources";

const LOCALES = {
  ar,
  de,
  es,
  fr,
  id,
  it: itLocale,
  ja,
  ko,
  pl,
  "pt-BR": ptBR,
  ru,
  tr,
  uk,
  "zh-CN": zhCN,
  "zh-TW": zhTW,
} as const;
type Table = Readonly<Record<string, string>>;

const fieldsOf = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}|\{(\d)\}/g)].map((match) => match[0]).sort();

describe("Bots strings: the list", () => {
  it("names each phrase once", () => {
    expect(new Set(SOURCES).size).toBe(SOURCES.length);
  });

  it("is in every language the app ships for Bots", () => {
    const shipped = LANGUAGE_OPTIONS.map((option) => option.value).filter(
      (value) => value !== "system" && value !== "en",
    );
    expect([...TRANSLATED_LOCALES].sort()).toEqual([...shipped].sort());
    expect(Object.keys(LOCALES).sort()).toEqual([...shipped].sort());
  });
});

describe.each(Object.entries(LOCALES))(
  "Bots strings in %s",
  (locale, table: Table) => {
    it("translates exactly the listed phrases", () => {
      expect(Object.keys(table).sort()).toEqual([...SOURCES].sort());
    });

    it("keeps every filled-in value of the English phrase", () => {
      for (const source of SOURCES) {
        const text = table[source] ?? "";
        expect(text.trim(), `${locale}: ${source}`).not.toBe("");
        expect(fieldsOf(text), `${locale}: ${source}`).toEqual(
          fieldsOf(source),
        );
      }
    });

    it("really translates (only names and shared words stay as they are)", () => {
      const same = SOURCES.filter((source) => table[source] === source);
      expect(
        same.length,
        `${locale} left in English: ${same.join(" | ")}`,
      ).toBeLessThanOrEqual(16);
    });

    it("has no Bot wording and no stray whitespace", () => {
      const banned = new RegExp(
        `\\b(${["So", "ngs?"].join("")}|${["mus", "ic"].join("")})\\b`,
        "i",
      );
      for (const source of SOURCES) {
        const text = table[source] ?? "";
        expect(banned.test(text), `${locale}: ${source}`).toBe(false);
        expect(text, `${locale}: ${source}`).toBe(text.trim());
      }
    });
  },
);

describe("Bots strings: wording (R89)", () => {
  it("has no Bot wording in the English phrases", () => {
    const banned = new RegExp(`\\b${["So", "ngs?"].join("")}\\b`, "i");
    expect(SOURCES.filter((source) => banned.test(source))).toEqual([]);
  });
});

describe("Bots strings: looking a phrase up", () => {
  it("returns English text unchanged, and text the list lacks unchanged", () => {
    expect(translateSource("Yesterday", "en")).toBe("Yesterday");
    expect(translateSource("A Bot's own words", "es")).toBe(
      "A Bot's own words",
    );
    expect(translateSource("", "es")).toBe("");
  });

  it("translates a whole phrase", () => {
    expect(translateSource("Yesterday", "es")).toBe("Ayer");
    expect(translateSource("Needs you", "ja")).toBe("対応が必要");
  });

  it("puts a sentence's pieces back in the translation", () => {
    expect(translateSource("Learned by Writer", "es")).toBe(
      "Aprendido por Writer",
    );
    expect(translateSource("Next run Today", "fr")).toBe(
      "Prochaine exécution Aujourd'hui",
    );
    expect(translateSource("Start group with 3 Bots", "pt-BR")).toBe(
      "Criar grupo com 3 Bots",
    );
    expect(translateSource("Writer wants to create a team", "es")).toBe(
      "Writer quiere crear un equipo",
    );
  });

  it("matches the most specific sentence first", () => {
    expect(translateSource("Remove Notion?", "es", { label: true })).toBe(
      "¿Quitar Notion?",
    );
    expect(translateSource("Remove Notion", "es", { label: true })).toBe(
      "Quitar Notion",
    );
  });

  it("keeps short verb phrases for labels and alerts, not a person's own text", () => {
    expect(translateSource("Connect Slack", "es", { label: true })).toBe(
      "Conectar Slack",
    );
    expect(translateSource("Connect Slack", "es")).toBe("Connect Slack");
    expect(translateSource("Use cases for Notion", "es")).toBe(
      "Use cases for Notion",
    );
  });

  it("keeps the space around a phrase", () => {
    expect(translateSource(" Yesterday ", "es")).toBe(" Ayer ");
  });

  it("follows the language the app reports", () => {
    expect(botsLocaleOf("es-MX")).toBe("es");
    expect(botsLocaleOf("pt")).toBe("pt-BR");
    expect(botsLocaleOf("pt-BR")).toBe("pt-BR");
    expect(botsLocaleOf("zh")).toBe("zh-CN");
    expect(botsLocaleOf("uk")).toBe("uk");
    expect(botsLocaleOf("de")).toBe("de");
    expect(botsLocaleOf("de-AT")).toBe("de");
    expect(botsLocaleOf("zh-TW")).toBe("zh-TW");
    expect(botsLocaleOf(undefined)).toBe("en");
  });

  it("fills in values", () => {
    expect(interpolate("{{count}} chats", { count: 3 })).toBe("3 chats");
    expect(interpolate("Open {{name}}", {})).toBe("Open {{name}}");
    expect(interpolate("Open {{name}}")).toBe("Open {{name}}");
  });

  it("reads text built from parts as one phrase", () => {
    expect(translateChildren(["Next run ", "Today"], "es")).toBe(
      "Próxima ejecución: Hoy",
    );
    expect(translateChildren("Today", "es")).toBe("Hoy");
    const parts = ["Today", { not: "text" }];
    expect(translateChildren(parts as never, "es")).toBe(parts);
  });
});

/** Every file under `directory` that is code the layout ships. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory())
      return name === "generated" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.(test|browser\.test)\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

const BOTS_ROOT = join(__dirname, "..", "..");
const known = new Set<string>(SOURCES);
const DOTTED_KEY = /^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)+$/;

function parse(file: string) {
  return ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function visit(node: ts.Node, found: (node: ts.Node) => void) {
  found(node);
  ts.forEachChild(node, (child) => visit(child, found));
}

/** What a screen draws as words: JSX text, and the text-like attributes of its elements. */
const TEXT_ATTRIBUTES = new Set([
  "title",
  "description",
  "label",
  "placeholder",
  "message",
  "accessibilityLabel",
  "accessibilityHint",
  "emptyText",
]);
const TEXT_PROPERTIES = new Set([
  "label",
  "title",
  "description",
  "text",
  "message",
]);

/** Words that are not shown as language: class names, codes, a person's own examples. */
const NOT_COPY = new Set([
  "mx-2 rounded-lg border-2 border-focus px-2",
  // `shares` or `share`, each its own listed phrase.
  "Disconnecting also ends your access to {0}, which {0} this connection.",
]);

const escapeLiteral = (part: string) =>
  part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The sentences a phrase with gaps stands for. */
function matcherFor(source: string): RegExp {
  return new RegExp(
    `^${source
      .split(/\{\d\}/)
      .map(escapeLiteral)
      .join("(.+?)")}$`,
    "s",
  );
}

const looksShown = (text: string) =>
  /[A-Za-z]{2,}/.test(text) && /^[A-Z“]/.test(text.trim());

/** The words a node draws for a person, or null when it draws none. */
function copyOf(node: ts.Node): string | null {
  let text: string | null = null;
  if (ts.isJsxText(node)) {
    text = node.getText().replace(/\s+/g, " ").trim();
  } else if (ts.isJsxAttribute(node)) {
    const value = node.initializer;
    if (
      value &&
      ts.isStringLiteral(value) &&
      TEXT_ATTRIBUTES.has(node.name.getText())
    ) {
      text = value.text;
    }
  } else if (ts.isPropertyAssignment(node)) {
    if (
      TEXT_PROPERTIES.has(node.name.getText()) &&
      ts.isStringLiteralLike(node.initializer)
    ) {
      text = node.initializer.text;
    }
  } else if (
    ts.isTemplateExpression(node) ||
    ts.isNoSubstitutionTemplateLiteral(node)
  ) {
    const built = node
      .getText()
      .slice(1, -1)
      .replace(/\$\{[^}]*\}/g, "{0}");
    if (/[A-Za-z]{3,} [a-z]/.test(built)) text = built;
  }
  return text && looksShown(text) ? text : null;
}

describe("Bots strings: the code shows only listed phrases", () => {
  it("lists every phrase passed to t() by the new layout, its kit and Home", () => {
    const missing: string[] = [];
    // Home also draws these, outside those two folders.
    const home = [
      ...sourceFiles(join(BOTS_ROOT, "bots-overview")),
      ...sourceFiles(join(BOTS_ROOT, "project-headings")),
      ...sourceFiles(join(BOTS_ROOT, "roster-menu")),
      join(BOTS_ROOT, "mentions", "mention-suggestions.tsx"),
      join(BOTS_ROOT, "navigation.tsx"),
    ];
    for (const files of [
      sourceFiles(join(BOTS_ROOT, "next")),
      sourceFiles(join(BOTS_ROOT, "kit")),
      home,
    ]) {
      for (const file of files) {
        visit(parse(file), (node) => {
          if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression))
            return;
          if (node.expression.text !== "t") return;
          const [first] = node.arguments;
          if (!first || !ts.isStringLiteralLike(first)) return;
          if (DOTTED_KEY.test(first.text) || known.has(first.text)) return;
          missing.push(`${relative(BOTS_ROOT, file)}: ${first.text}`);
        });
      }
    }
    expect(missing).toEqual([]);
  });

  it("lists every phrase the copied screens draw", () => {
    const copied = join(BOTS_ROOT, "upstream", "base", "mobile");
    const files = [
      ...sourceFiles(join(copied, "app")),
      ...[
        "approval-words",
        "bot-activity",
        "connect-app",
        "routines",
        "when",
        "use-action",
        "use-load",
        "use-load-pages",
      ].map((name) => join(copied, "src", `${name}.ts`)),
    ];
    const matchers = SOURCES.filter((source) => /\{\d\}/.test(source)).map(
      matcherFor,
    );
    const covered = (text: string) =>
      known.has(text) ||
      known.has(text.trim()) ||
      NOT_COPY.has(text) ||
      matchers.some((matcher) => matcher.test(text));
    const missing: string[] = [];
    for (const file of files) {
      visit(parse(file), (node) => {
        const text = copyOf(node);
        if (text !== null && !covered(text))
          missing.push(`${relative(copied, file)}: ${text}`);
      });
    }
    expect(missing).toEqual([]);
  });
});

describe("Bots strings: a person's own words", () => {
  afterEach(() => forgetOwnWords());

  it("shows them as written even when they read like a listed phrase", () => {
    keepAsWritten("Yesterday", "Writer ");
    expect(translateSource("Yesterday", "es")).toBe("Yesterday");
    expect(translateSource(" Yesterday ", "es")).toBe(" Yesterday ");
    expect(translateSource("Learned by Writer", "es")).toBe(
      "Aprendido por Writer",
    );
  });

  it("keeps a person's piece inside a sentence the screen built", () => {
    keepAsWritten("Today");
    expect(translateSource("Next run Today", "fr")).toBe(
      "Prochaine exécution Today",
    );
  });

  it("still translates text the code asks for by name", () => {
    keepAsWritten("Yesterday");
    expect(translateSource("Yesterday", "es", { written: true })).toBe("Ayer");
  });

  it("translates the host adapters' messages", () => {
    expect(translateSource("This routine is not there.", "es")).toBe(
      "Esta rutina no existe.",
    );
    expect(
      translateSource("Pausing one Bot is not available in Amble.", "es"),
    ).toBe("Amble no permite pausar un solo Bot.");
  });
});
