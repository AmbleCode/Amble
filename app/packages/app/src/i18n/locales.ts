// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: register Ukrainian without changing saved locale identifiers.
// Modified by Amble: register German, Indonesian, Italian, Polish, Turkish and Traditional Chinese.
export type SupportedLocale =
  | "ar"
  | "de"
  | "en"
  | "es"
  | "fr"
  | "id"
  | "it"
  | "ja"
  | "ko"
  | "pl"
  | "pt-BR"
  | "ru"
  | "tr"
  | "uk"
  | "zh-CN"
  | "zh-TW";
export type AppLanguage = "system" | SupportedLocale;

export interface LanguageOption {
  value: AppLanguage;
  labelKey: string;
}

export const DEFAULT_LOCALE: SupportedLocale = "en";

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: "system", labelKey: "settings.general.language.options.system" },
  { value: "ar", labelKey: "settings.general.language.options.ar" },
  { value: "de", labelKey: "settings.general.language.options.de" },
  { value: "en", labelKey: "settings.general.language.options.en" },
  { value: "es", labelKey: "settings.general.language.options.es" },
  { value: "fr", labelKey: "settings.general.language.options.fr" },
  { value: "id", labelKey: "settings.general.language.options.id" },
  { value: "it", labelKey: "settings.general.language.options.it" },
  { value: "ja", labelKey: "settings.general.language.options.ja" },
  { value: "ko", labelKey: "settings.general.language.options.ko" },
  { value: "pl", labelKey: "settings.general.language.options.pl" },
  { value: "pt-BR", labelKey: "settings.general.language.options.ptBR" },
  { value: "ru", labelKey: "settings.general.language.options.ru" },
  { value: "tr", labelKey: "settings.general.language.options.tr" },
  { value: "uk", labelKey: "settings.general.language.options.uk" },
  { value: "zh-CN", labelKey: "settings.general.language.options.zhCN" },
  { value: "zh-TW", labelKey: "settings.general.language.options.zhTW" },
];

const SUPPORTED_LANGUAGES = new Set<AppLanguage>([
  "system",
  "ar",
  "de",
  "en",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt-BR",
  "ru",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
]);
const LANGUAGE_NATIVE_NAMES: Record<SupportedLocale, string> = {
  ar: "العربية",
  de: "Deutsch",
  en: "English",
  es: "Español",
  fr: "Français",
  id: "Bahasa Indonesia",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  pl: "Polski",
  "pt-BR": "Português brasileiro",
  ru: "Русский",
  tr: "Türkçe",
  uk: "Українська",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
};
const LANGUAGE_NAMES_BY_LOCALE: Record<
  SupportedLocale,
  Record<SupportedLocale, string>
> = {
  ar: {
    ar: "العربية",
    de: "الألمانية",
    en: "الإنجليزية",
    es: "الإسبانية",
    fr: "الفرنسية",
    id: "الإندونيسية",
    it: "الإيطالية",
    ja: "اليابانية",
    ko: "الكورية",
    pl: "البولندية",
    "pt-BR": "البرتغالية البرازيلية",
    ru: "الروسية",
    tr: "التركية",
    uk: "الأوكرانية",
    "zh-CN": "الصينية المبسطة",
    "zh-TW": "الصينية التقليدية",
  },
  de: {
    ar: "Arabisch",
    de: "Deutsch",
    en: "Englisch",
    es: "Spanisch",
    fr: "Französisch",
    id: "Indonesisch",
    it: "Italienisch",
    ja: "Japanisch",
    ko: "Koreanisch",
    pl: "Polnisch",
    "pt-BR": "Brasilianisches Portugiesisch",
    ru: "Russisch",
    tr: "Türkisch",
    uk: "Ukrainisch",
    "zh-CN": "Vereinfachtes Chinesisch",
    "zh-TW": "Traditionelles Chinesisch",
  },
  en: {
    ar: "Arabic",
    de: "German",
    en: "English",
    es: "Spanish",
    fr: "French",
    id: "Indonesian",
    it: "Italian",
    ja: "Japanese",
    ko: "Korean",
    pl: "Polish",
    "pt-BR": "Brazilian Portuguese",
    ru: "Russian",
    tr: "Turkish",
    uk: "Ukrainian",
    "zh-CN": "Simplified Chinese",
    "zh-TW": "Traditional Chinese",
  },
  es: {
    ar: "árabe",
    de: "alemán",
    en: "inglés",
    es: "español",
    fr: "francés",
    id: "indonesio",
    it: "italiano",
    ja: "japonés",
    ko: "coreano",
    pl: "polaco",
    "pt-BR": "portugués brasileño",
    ru: "ruso",
    tr: "turco",
    uk: "ucraniano",
    "zh-CN": "chino simplificado",
    "zh-TW": "chino tradicional",
  },
  fr: {
    ar: "arabe",
    de: "allemand",
    en: "anglais",
    es: "espagnol",
    fr: "français",
    id: "indonésien",
    it: "italien",
    ja: "japonais",
    ko: "coréen",
    pl: "polonais",
    "pt-BR": "portugais brésilien",
    ru: "russe",
    tr: "turc",
    uk: "ukrainien",
    "zh-CN": "chinois simplifié",
    "zh-TW": "chinois traditionnel",
  },
  id: {
    ar: "Arab",
    de: "Jerman",
    en: "Inggris",
    es: "Spanyol",
    fr: "Prancis",
    id: "Indonesia",
    it: "Italia",
    ja: "Jepang",
    ko: "Korea",
    pl: "Polandia",
    "pt-BR": "Portugis Brasil",
    ru: "Rusia",
    tr: "Turki",
    uk: "Ukraina",
    "zh-CN": "Tionghoa Sederhana",
    "zh-TW": "Tionghoa Tradisional",
  },
  it: {
    ar: "arabo",
    de: "tedesco",
    en: "inglese",
    es: "spagnolo",
    fr: "francese",
    id: "indonesiano",
    it: "italiano",
    ja: "giapponese",
    ko: "coreano",
    pl: "polacco",
    "pt-BR": "portoghese brasiliano",
    ru: "russo",
    tr: "turco",
    uk: "ucraino",
    "zh-CN": "cinese semplificato",
    "zh-TW": "cinese tradizionale",
  },
  ja: {
    ar: "アラビア語",
    de: "ドイツ語",
    en: "英語",
    es: "スペイン語",
    fr: "フランス語",
    id: "インドネシア語",
    it: "イタリア語",
    ja: "日本語",
    ko: "韓国語",
    pl: "ポーランド語",
    "pt-BR": "ブラジルポルトガル語",
    ru: "ロシア語",
    tr: "トルコ語",
    uk: "ウクライナ語",
    "zh-CN": "簡体字中国語",
    "zh-TW": "繁体字中国語",
  },
  ko: {
    ar: "아랍어",
    de: "독일어",
    en: "영어",
    es: "스페인어",
    fr: "프랑스어",
    id: "인도네시아어",
    it: "이탈리아어",
    ja: "일본어",
    ko: "한국어",
    pl: "폴란드어",
    "pt-BR": "브라질 포르투갈어",
    ru: "러시아어",
    tr: "터키어",
    uk: "우크라이나어",
    "zh-CN": "중국어 간체",
    "zh-TW": "중국어 번체",
  },
  pl: {
    ar: "arabski",
    de: "niemiecki",
    en: "angielski",
    es: "hiszpański",
    fr: "francuski",
    id: "indonezyjski",
    it: "włoski",
    ja: "japoński",
    ko: "koreański",
    pl: "polski",
    "pt-BR": "portugalski brazylijski",
    ru: "rosyjski",
    tr: "turecki",
    uk: "ukraiński",
    "zh-CN": "chiński uproszczony",
    "zh-TW": "chiński tradycyjny",
  },
  "pt-BR": {
    ar: "árabe",
    de: "alemão",
    en: "inglês",
    es: "espanhol",
    fr: "francês",
    id: "indonésio",
    it: "italiano",
    ja: "japonês",
    ko: "coreano",
    pl: "polonês",
    "pt-BR": "Português brasileiro",
    ru: "russo",
    tr: "turco",
    uk: "ucraniano",
    "zh-CN": "chinês simplificado",
    "zh-TW": "chinês tradicional",
  },
  ru: {
    ar: "арабский",
    de: "немецкий",
    en: "английский",
    es: "испанский",
    fr: "французский",
    id: "индонезийский",
    it: "итальянский",
    ja: "японский",
    ko: "корейский",
    pl: "польский",
    "pt-BR": "бразильский португальский",
    ru: "русский",
    tr: "турецкий",
    uk: "украинский",
    "zh-CN": "упрощенный китайский",
    "zh-TW": "традиционный китайский",
  },
  tr: {
    ar: "Arapça",
    de: "Almanca",
    en: "İngilizce",
    es: "İspanyolca",
    fr: "Fransızca",
    id: "Endonezce",
    it: "İtalyanca",
    ja: "Japonca",
    ko: "Korece",
    pl: "Lehçe",
    "pt-BR": "Brezilya Portekizcesi",
    ru: "Rusça",
    tr: "Türkçe",
    uk: "Ukraynaca",
    "zh-CN": "Basitleştirilmiş Çince",
    "zh-TW": "Geleneksel Çince",
  },
  uk: {
    ar: "Арабська",
    de: "Німецька",
    en: "Англійська",
    es: "Іспанська",
    fr: "Французька",
    id: "Індонезійська",
    it: "Італійська",
    ja: "Японська",
    ko: "Корейська",
    pl: "Польська",
    "pt-BR": "Бразильська португальська",
    ru: "Російська",
    tr: "Турецька",
    uk: "Українська",
    "zh-CN": "Спрощена китайська",
    "zh-TW": "Традиційна китайська",
  },
  "zh-CN": {
    ar: "阿拉伯语",
    de: "德语",
    en: "英语",
    es: "西班牙语",
    fr: "法语",
    id: "印度尼西亚语",
    it: "意大利语",
    ja: "日语",
    ko: "韩语",
    pl: "波兰语",
    "pt-BR": "巴西葡萄牙语",
    ru: "俄语",
    tr: "土耳其语",
    uk: "乌克兰语",
    "zh-CN": "简体中文",
    "zh-TW": "繁体中文",
  },
  "zh-TW": {
    ar: "阿拉伯語",
    de: "德語",
    en: "英語",
    es: "西班牙語",
    fr: "法語",
    id: "印尼語",
    it: "義大利語",
    ja: "日語",
    ko: "韓語",
    pl: "波蘭語",
    "pt-BR": "巴西葡萄牙語",
    ru: "俄語",
    tr: "土耳其語",
    uk: "烏克蘭語",
    "zh-CN": "簡體中文",
    "zh-TW": "繁體中文",
  },
};

const REGIONAL_LANGUAGE_LOCALES: Readonly<Record<string, SupportedLocale>> = {
  ar: "ar",
  de: "de",
  en: "en",
  es: "es",
  fr: "fr",
  id: "id",
  it: "it",
  ja: "ja",
  ko: "ko",
  pl: "pl",
  ru: "ru",
  tr: "tr",
  uk: "uk",
};

export function parseAppLanguage(value: unknown): AppLanguage | null {
  return typeof value === "string" &&
    SUPPORTED_LANGUAGES.has(value as AppLanguage)
    ? (value as AppLanguage)
    : null;
}

export function formatLanguageOptionLabel(
  option: LanguageOption,
  activeLocale: SupportedLocale,
  systemLabel: string,
): string {
  if (option.value === "system") {
    return systemLabel;
  }

  const nativeName = LANGUAGE_NATIVE_NAMES[option.value];
  const activeLanguageName =
    LANGUAGE_NAMES_BY_LOCALE[activeLocale][option.value];
  if (nativeName === activeLanguageName) {
    return nativeName;
  }

  return `${nativeName} - ${activeLanguageName}`;
}

export function resolveSupportedLocale(
  language: AppLanguage,
  systemLocales: readonly string[],
): SupportedLocale {
  if (language !== "system") {
    return language;
  }

  for (const locale of systemLocales) {
    const normalized = locale.toLowerCase();
    const baseLanguage = normalized.split("-", 1)[0];
    const regionalLocale = REGIONAL_LANGUAGE_LOCALES[baseLanguage];
    if (regionalLocale) {
      return regionalLocale;
    }
    if (normalized === "pt" || normalized === "pt-br") {
      return "pt-BR";
    }
    if (
      normalized === "zh-tw" ||
      normalized === "zh-hk" ||
      normalized === "zh-mo" ||
      normalized === "zh-hant" ||
      normalized.startsWith("zh-hant")
    ) {
      return "zh-TW";
    }
    if (
      normalized === "zh" ||
      normalized === "zh-cn" ||
      normalized.startsWith("zh-hans")
    ) {
      return "zh-CN";
    }
  }

  return DEFAULT_LOCALE;
}
