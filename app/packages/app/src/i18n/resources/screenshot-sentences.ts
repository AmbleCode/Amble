import type { SupportedLocale } from "../locales";

/** The attach menu's Screenshot passes its English sentence to the translator as the key. */
export const screenshotSentenceResources: Record<SupportedLocale, Record<string, string>> = {
  en: {
    Screenshot: "Screenshot",
    "The screenshot could not be added.": "The screenshot could not be added.",
  },
  ar: {
    Screenshot: "لقطة شاشة",
    "The screenshot could not be added.": "تعذرت إضافة لقطة الشاشة.",
  },
  es: {
    Screenshot: "Captura de pantalla",
    "The screenshot could not be added.": "No se pudo añadir la captura.",
  },
  fr: {
    Screenshot: "Capture d’écran",
    "The screenshot could not be added.": "Impossible d’ajouter la capture d’écran.",
  },
  ja: {
    Screenshot: "スクリーンショット",
    "The screenshot could not be added.": "スクリーンショットを追加できませんでした。",
  },
  ko: {
    Screenshot: "스크린샷",
    "The screenshot could not be added.": "스크린샷을 추가할 수 없습니다.",
  },
  "pt-BR": {
    Screenshot: "Captura de tela",
    "The screenshot could not be added.": "Não foi possível adicionar a captura.",
  },
  ru: {
    Screenshot: "Снимок экрана",
    "The screenshot could not be added.": "Не удалось добавить снимок экрана.",
  },
  uk: {
    Screenshot: "Знімок екрана",
    "The screenshot could not be added.": "Не вдалося додати знімок екрана.",
  },
  "zh-CN": {
    Screenshot: "截图",
    "The screenshot could not be added.": "无法添加截图。",
  },
};
