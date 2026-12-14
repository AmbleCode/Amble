const AUTHOR_LABELS: Readonly<Record<string, string>> = {
  ar: "إنشاء إضافة",
  en: "Build a plugin",
  es: "Crear un plugin",
  fr: "Créer un plugin",
  ja: "プラグインを作成",
  ko: "플러그인 만들기",
  "pt-BR": "Criar um plugin",
  ru: "Создать плагин",
  "zh-CN": "创建插件",
  de: "Plugin erstellen",
  id: "Buat plugin",
  it: "Crea un plugin",
  pl: "Zbuduj wtyczkę",
  tr: "Eklenti oluştur",
  "zh-TW": "建立外掛",
};

export function pluginAuthorLabel(language: string | undefined): string {
  if (!language) return AUTHOR_LABELS.en;
  return (
    AUTHOR_LABELS[language] ??
    AUTHOR_LABELS[language.split("-")[0]] ??
    AUTHOR_LABELS.en
  );
}
