// Next-prompt ghost text and inline past-prompt completion, adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous Research).
export const promptSuggestionsResources = {
  en: {
    acceptLabel: "Use suggested prompt: {{suggestion}}",
    setting: "Suggest next prompts",
    hint: "After a settled reply, show ghost text for the next message in an empty box and complete past prompts inline while typing. Tab, Right, or click fills an editable draft; Esc dismisses. Replaces suggested-reply chips while on, and each ghost text costs one small model call.",
  },
  ar: {
    acceptLabel: "استخدم الاقتراح: {{suggestion}}",
    setting: "اقتراح المطالبات التالية",
    hint: "بعد رد مكتمل، اعرض نصًا شبحًا للمطالبة التالية في مربع فارغ وأكمل المطالبات السابقة أثناء الكتابة. يملأ Tab أو Right أو النقر مسودة قابلة للتعديل؛ يغلق Esc الاقتراح. يستبدل اقتراحات الردود عند التشغيل، وكل اقتراح شبح يكلف استدعاءً صغيرًا للنموذج.",
  },
  es: {
    acceptLabel: "Usar indicación sugerida: {{suggestion}}",
    setting: "Sugerir siguientes indicaciones",
    hint: "Después de una respuesta completada, muestra texto fantasma para el siguiente mensaje en un cuadro vacío y completa indicaciones anteriores mientras escribes. Tab, Right o un clic rellenan un borrador editable; Esc lo descarta. Sustituye las sugerencias de respuesta mientras está activo, y cada texto fantasma cuesta una pequeña llamada al modelo.",
  },
  fr: {
    acceptLabel: "Utiliser l’invite suggérée : {{suggestion}}",
    setting: "Suggérer les prochaines invites",
    hint: "Après une réponse terminée, affiche un texte fantôme pour le prochain message dans un champ vide et complète les invites précédentes pendant la saisie. Tab, Right ou un clic remplissent un brouillon modifiable ; Esc le ferme. Remplace les réponses suggérées lorsqu’activé, et chaque texte fantôme coûte un petit appel au modèle.",
  },
  ja: {
    acceptLabel: "提案されたプロンプトを使用: {{suggestion}}",
    setting: "次のプロンプトを提案",
    hint: "回答が落ち着いた後、空の入力欄に次のメッセージのゴーストテキストを表示し、入力中は過去のプロンプトをインライン補完します。Tab、右矢印、またはクリックで編集可能な下書きに入り、Esc で閉じます。オンにすると返信候補を置き換え、ゴーストテキストごとに小さなモデル呼び出しが1回発生します。",
  },
  ko: {
    acceptLabel: "제안된 프롬프트 사용: {{suggestion}}",
    setting: "다음 프롬프트 제안",
    hint: "답변이 끝나면 빈 입력창에 다음 메시지의 고스트 텍스트를 표시하고 입력 중에는 이전 프롬프트를 인라인으로 완성합니다. Tab, 오른쪽 화살표 또는 클릭으로 편집 가능한 초안을 채우고 Esc로 닫습니다. 켜면 답장 추천을 대체하며 고스트 텍스트마다 작은 모델 호출이 한 번 발생합니다.",
  },
  "pt-BR": {
    acceptLabel: "Usar prompt sugerido: {{suggestion}}",
    setting: "Sugerir próximos prompts",
    hint: "Depois de uma resposta concluída, mostra texto fantasma para a próxima mensagem em uma caixa vazia e completa prompts anteriores enquanto digita. Tab, Right ou clique preenchem um rascunho editável; Esc fecha. Substitui as respostas sugeridas quando ativado, e cada texto fantasma custa uma pequena chamada ao modelo.",
  },
  ru: {
    acceptLabel: "Использовать предложенный запрос: {{suggestion}}",
    setting: "Предлагать следующие запросы",
    hint: "После завершённого ответа показывает призрачный текст следующего сообщения в пустом поле и дополняет прошлые запросы при вводе. Tab, стрелка вправо или клик заполняют редактируемый черновик; Esc закрывает. Заменяет подсказки ответов, пока включено, и каждый призрачный текст стоит одного небольшого вызова модели.",
  },
  uk: {
    acceptLabel: "Використати запропонований запит: {{suggestion}}",
    setting: "Пропонувати наступні запити",
    hint: "Після завершеної відповіді показує примарний текст наступного повідомлення в порожньому полі та доповнює попередні запити під час введення. Tab, стрілка праворуч або клік заповнюють редагований чернетку; Esc закриває. Замінює підказки відповідей, коли увімкнено, і кожен примарний текст коштує одного невеликого виклику моделі.",
  },
  "zh-CN": {
    acceptLabel: "使用建议的提示：{{suggestion}}",
    setting: "建议下一个提示",
    hint: "在回复完成后，于空输入框中显示下一条消息的幽灵文本，并在输入时内联补全历史提示。按 Tab、右方向键或单击可填入可编辑草稿；按 Esc 关闭。开启时会替代建议回复按钮，每条幽灵文本消耗一次小型模型调用。",
  },
} as const;
