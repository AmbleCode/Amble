// Plural forms that Arabic, Russian and Ukrainian use for counted Amble strings. English has a
// singular and a plural; these languages also have zero, two, few and many, and i18next falls
// back to English for a count whose form is missing. Each entry lists every form its language
// needs so no count shows English.
//
// Arabic: zero 0, one 1, two 2, few 3-10, many 11-99, other 100+.
// Russian and Ukrainian: one 1, 21, 31..., few 2-4, many 0 and 5-20, other for fractions.

type Form = "zero" | "one" | "two" | "few" | "many" | "other";
type Forms = Partial<Record<Form, string>>;

/** The same wording for every form, for strings that put the count after a label. */
function same(text: string, forms: readonly Form[]): Forms {
  return Object.fromEntries(forms.map((form) => [form, text]));
}

const ARABIC_FORMS = ["zero", "one", "two", "few", "many", "other"] as const;
const SLAVIC_FORMS = ["one", "few", "many", "other"] as const;

/** Arabic text for the six forms, where `many` and `other` share the singular accusative. */
function arabic(input: { one: string; two: string; few: string; many: string }): Forms {
  return {
    zero: input.many,
    one: input.one,
    two: input.two,
    few: input.few,
    many: input.many,
    other: input.many,
  };
}

/** Russian text for the four forms, where `other` (fractions) reads like `many`. */
function slavic(input: { one: string; few: string; many: string }): Forms {
  return { ...input, other: input.many };
}

type FormMap = Record<string, Forms>;

const ar: FormMap = {
  "importSession.addAll.added": arabic({
    one: "أُضيفت {{count}} محادثة إلى Amble.",
    two: "أُضيفت محادثتان ({{count}}) إلى Amble.",
    few: "أُضيفت {{count}} محادثات إلى Amble.",
    many: "أُضيفت {{count}} محادثة إلى Amble.",
  }),
  "importSession.addAll.failed": arabic({
    one: "تعذّرت إضافة {{count}} محادثة.",
    two: "تعذّرت إضافة محادثتين ({{count}}).",
    few: "تعذّرت إضافة {{count}} محادثات.",
    many: "تعذّرت إضافة {{count}} محادثة.",
  }),
  "importSession.bulk.selected": same("تم تحديد {{count}}", ARABIC_FORMS),
  "importSession.bulk.import": arabic({
    one: "استيراد جلسة {{count}}",
    two: "استيراد جلستين ({{count}})",
    few: "استيراد {{count}} جلسات",
    many: "استيراد {{count}} جلسة",
  }),
  "importSession.bulk.retryFailed": same("إعادة محاولة الفاشلة ({{count}})", ARABIC_FORMS),
  "importSession.bulk.failed": same("فشل {{count}}", ARABIC_FORMS),
  "sidebar.project.attentionCount": arabic({
    one: "مساحة عمل {{count}} بحاجة إلى انتباهك",
    two: "مساحتا عمل ({{count}}) بحاجة إلى انتباهك",
    few: "{{count}} مساحات عمل بحاجة إلى انتباهك",
    many: "{{count}} مساحة عمل بحاجة إلى انتباهك",
  }),
  "sidebar.workspace.actions.closeFinishedChats": arabic({
    one: "إغلاق المحادثة المكتملة ({{count}})",
    two: "إغلاق المحادثتين المكتملتين ({{count}})",
    few: "إغلاق المحادثات المكتملة ({{count}})",
    many: "إغلاق المحادثات المكتملة ({{count}})",
  }),
  "settings.general.preview.hours": arabic({
    one: "{{count}} ساعة",
    two: "ساعتان ({{count}})",
    few: "{{count}} ساعات",
    many: "{{count}} ساعة",
  }),
  "settings.host.modelOrchestration.crossHostTask.startOnComputers": arabic({
    one: "البدء على جهاز كمبيوتر واحد",
    two: "البدء على جهازي كمبيوتر ({{count}})",
    few: "البدء على {{count}} أجهزة كمبيوتر",
    many: "البدء على {{count}} جهاز كمبيوتر",
  }),
  "settings.host.modelOrchestration.crossHostTask.workerCount": arabic({
    one: "{{count}} مساعد على {{computers}} جهاز كمبيوتر · الحد {{limit}}",
    two: "مساعدان ({{count}}) على {{computers}} من أجهزة الكمبيوتر · الحد {{limit}}",
    few: "{{count}} من المساعدين على {{computers}} من أجهزة الكمبيوتر · الحد {{limit}}",
    many: "{{count}} من المساعدين على {{computers}} من أجهزة الكمبيوتر · الحد {{limit}}",
  }),
  "settings.host.remoteDesktop.apps.selectedCount": same("تم تحديد {{count}}", ARABIC_FORMS),
  "settings.host.remoteDesktop.apps.scopeMore": same("+{{count}} أخرى", ARABIC_FORMS),
  "settings.host.remoteDesktop.apps.scopeUnavailable": same(
    "مشاريع غير متاحة: {{count}}",
    ARABIC_FORMS,
  ),
  "settings.aiAgents.tools.paste.detected": arabic({
    one: "عُثر على {{count}} خادم",
    two: "عُثر على خادمين ({{count}})",
    few: "عُثر على {{count}} خوادم",
    many: "عُثر على {{count}} خادمًا",
  }),
  "settings.aiAgents.tools.paste.addValid": arabic({
    one: "إضافة أداة واحدة",
    two: "إضافة أداتين ({{count}})",
    few: "إضافة {{count}} أدوات",
    many: "إضافة {{count}} أداة",
  }),
  "designContext.use": arabic({
    one: "إضافة مرجع واحد ({{count}}) إلى الطلب",
    two: "إضافة مرجعين ({{count}}) إلى الطلب",
    few: "إضافة {{count}} مراجع إلى الطلب",
    many: "إضافة {{count}} مرجعًا إلى الطلب",
  }),
  "activity.headline.needs": same("{{count}} بحاجة إليك", ARABIC_FORMS),
  "activity.headline.review": same("{{count}} جاهز للمراجعة", ARABIC_FORMS),
  "activity.headline.working": same("{{count}} قيد العمل", ARABIC_FORMS),
  "activity.pending": arabic({
    one: "{{count}} طلب بانتظار الرد",
    two: "طلبان ({{count}}) بانتظار الرد",
    few: "{{count}} طلبات بانتظار الرد",
    many: "{{count}} طلبًا بانتظار الرد",
  }),
  "orchestrate.attachmentsTravel": arabic({
    one: "مرفق هذه المحادثة ({{count}}) يرافق التنفيذ.",
    two: "مرفقا هذه المحادثة ({{count}}) يرافقان التنفيذ.",
    few: "مرفقات هذه المحادثة ({{count}}) ترافق التنفيذ.",
    many: "مرفقات هذه المحادثة ({{count}}) ترافق التنفيذ.",
  }),
  "orchestrate.attachmentsStayInChat": arabic({
    one: "يستخدم هذا الوضع نص المهمة. يبقى مرفق هذه المحادثة ({{count}}) داخل المحادثة.",
    two: "يستخدم هذا الوضع نص المهمة. يبقى مرفقا هذه المحادثة ({{count}}) داخل المحادثة.",
    few: "يستخدم هذا الوضع نص المهمة. تبقى مرفقات هذه المحادثة ({{count}}) داخل المحادثة.",
    many: "يستخدم هذا الوضع نص المهمة. تبقى مرفقات هذه المحادثة ({{count}}) داخل المحادثة.",
  }),
  "orchestrate.attachmentsUnsupported": arabic({
    one: "لا يستطيع هذا نقل مرفق هذه المحادثة ({{count}}). أزِله أو استخدم «على هذا الحاسوب».",
    two: "لا يستطيع هذا الوضع نقل مرفقي هذه المحادثة ({{count}}). أزِلهما أو استخدم «على هذا الحاسوب».",
    few: "لا يستطيع هذا نقل مرفقات هذه المحادثة ({{count}}). أزِلها أو استخدم «على هذا الحاسوب».",
    many: "لا يستطيع هذا نقل مرفقات هذه المحادثة ({{count}}). أزِلها أو استخدم «على هذا الحاسوب».",
  }),
  "artifactsLibrary.results": same(
    "{{count}} مخرَج · التواريخ تعرض آخر مرجع محفوظ",
    ARABIC_FORMS,
  ),
  "artifactsLibrary.resultsSoFar": same("{{count}} مخرَج حتى الآن · البحث غير مكتمل", ARABIC_FORMS),
};

const ru: FormMap = {
  "importSession.addAll.added": same("В Amble добавлено разговоров: {{count}}.", SLAVIC_FORMS),
  "importSession.addAll.failed": same("Не удалось добавить разговоров: {{count}}.", SLAVIC_FORMS),
  "importSession.bulk.selected": same("Выбрано: {{count}}", SLAVIC_FORMS),
  "importSession.bulk.import": slavic({
    one: "Импортировать {{count}} сессию",
    few: "Импортировать {{count}} сессии",
    many: "Импортировать {{count}} сессий",
  }),
  "importSession.bulk.retryFailed": slavic({
    one: "Повторить {{count}} неудачную",
    few: "Повторить {{count}} неудачные",
    many: "Повторить {{count}} неудачных",
  }),
  "importSession.bulk.failed": same("Не удалось: {{count}}", SLAVIC_FORMS),
  "sidebar.project.attentionCount": slavic({
    one: "{{count}} рабочая область требует внимания",
    few: "{{count}} рабочие области требуют внимания",
    many: "{{count}} рабочих областей требуют внимания",
  }),
  "sidebar.workspace.actions.closeFinishedChats": slavic({
    one: "Закрыть завершённый чат ({{count}})",
    few: "Закрыть завершённые чаты ({{count}})",
    many: "Закрыть завершённые чаты ({{count}})",
  }),
  "settings.general.preview.hours": slavic({
    one: "{{count}} час",
    few: "{{count}} часа",
    many: "{{count}} часов",
  }),
  "settings.host.modelOrchestration.crossHostTask.startOnComputers": slavic({
    one: "Запустить на {{count}} компьютере",
    few: "Запустить на {{count}} компьютерах",
    many: "Запустить на {{count}} компьютерах",
  }),
  "settings.host.modelOrchestration.crossHostTask.workerCount": same(
    "Помощников: {{count}} · компьютеров: {{computers}} · лимит: {{limit}}",
    SLAVIC_FORMS,
  ),
  "settings.host.remoteDesktop.apps.selectedCount": same("Выбрано: {{count}}", SLAVIC_FORMS),
  "settings.host.remoteDesktop.apps.scopeMore": same("+{{count}} ещё", SLAVIC_FORMS),
  "settings.host.remoteDesktop.apps.scopeUnavailable": same(
    "Недоступных проектов: {{count}}",
    SLAVIC_FORMS,
  ),
  "settings.aiAgents.tools.paste.detected": slavic({
    one: "Найден {{count}} сервер",
    few: "Найдено {{count}} сервера",
    many: "Найдено {{count}} серверов",
  }),
  "settings.aiAgents.tools.paste.addValid": slavic({
    one: "Добавить {{count}} инструмент",
    few: "Добавить {{count}} инструмента",
    many: "Добавить {{count}} инструментов",
  }),
  "designContext.use": slavic({
    one: "Добавить в запрос {{count}} материал",
    few: "Добавить в запрос {{count}} материала",
    many: "Добавить в запрос {{count}} материалов",
  }),
  "activity.headline.needs": slavic({
    one: "{{count}} ждёт вас",
    few: "{{count}} ждут вас",
    many: "{{count}} ждут вас",
  }),
  "activity.headline.review": slavic({
    one: "{{count}} готов к проверке",
    few: "{{count}} готовы к проверке",
    many: "{{count}} готовы к проверке",
  }),
  "activity.headline.working": same("{{count}} в работе", SLAVIC_FORMS),
  "activity.pending": slavic({
    one: "{{count}} запрос ожидает",
    few: "{{count}} запроса ожидают",
    many: "{{count}} запросов ожидают",
  }),
  "orchestrate.attachmentsTravel": slavic({
    one: "{{count}} вложение этого чата передаётся вместе с запуском.",
    few: "{{count}} вложения этого чата передаются вместе с запуском.",
    many: "{{count}} вложений этого чата передаются вместе с запуском.",
  }),
  "orchestrate.attachmentsStayInChat": slavic({
    one: "Этот режим использует текст задачи. {{count}} вложение этого чата остаётся в чате.",
    few: "Этот режим использует текст задачи. {{count}} вложения этого чата остаются в чате.",
    many: "Этот режим использует текст задачи. {{count}} вложений этого чата остаются в чате.",
  }),
  "orchestrate.attachmentsUnsupported": slavic({
    one: "Этот режим не может передать {{count}} вложение этого чата. Удалите его или выберите «На этом компьютере».",
    few: "Этот режим не может передать {{count}} вложения этого чата. Удалите их или выберите «На этом компьютере».",
    many: "Этот режим не может передать {{count}} вложений этого чата. Удалите их или выберите «На этом компьютере».",
  }),
  "artifactsLibrary.results": slavic({
    one: "{{count}} артефакт · даты показывают последнюю сохранённую ссылку",
    few: "{{count}} артефакта · даты показывают последнюю сохранённую ссылку",
    many: "{{count}} артефактов · даты показывают последнюю сохранённую ссылку",
  }),
  "artifactsLibrary.resultsSoFar": slavic({
    one: "{{count}} артефакт на данный момент · поиск не завершён",
    few: "{{count}} артефакта на данный момент · поиск не завершён",
    many: "{{count}} артефактов на данный момент · поиск не завершён",
  }),
};

const uk: FormMap = {
  "composer.attachments.kindImage": same("Зображень: {{count}}", SLAVIC_FORMS),
  "sidebar.heartbeatCount": same("Періодичних сигналів: {{count}}", SLAVIC_FORMS),
  "sidebar.project.confirmations.workspaceCount": same(
    "Робочих просторів: {{count}}",
    SLAVIC_FORMS,
  ),
  "sidebar.project.confirmations.agentCount": same("Агентів: {{count}}", SLAVIC_FORMS),
  "sidebar.project.confirmations.runningAgentCount": same(
    "Запущених агентів: {{count}}",
    SLAVIC_FORMS,
  ),
};

type Nested = { [key: string]: string | Nested };

/** Expands "a.b.key" with its forms into { a: { b: { key_one: "...", key_other: "..." } } }. */
function nest(map: FormMap): Nested {
  const root: Nested = {};
  for (const [path, forms] of Object.entries(map)) {
    const parts = path.split(".");
    const leaf = parts.pop() as string;
    let node = root;
    for (const part of parts) {
      const next = node[part];
      node = typeof next === "object" ? next : (node[part] = {});
    }
    for (const [form, text] of Object.entries(forms)) {
      node[`${leaf}_${form}`] = text;
    }
  }
  return root;
}

export const pluralFormResources: { ar: object; ru: object; uk: object } = {
  ar: nest(ar),
  ru: nest(ru),
  uk: nest(uk),
};
