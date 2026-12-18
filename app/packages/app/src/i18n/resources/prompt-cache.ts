// Prompt cache mark, adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit).
export const promptCacheResources = {
  en: {
    live: "Cache live · {{time}}",
    cold: "Cache cold",
    liveHint: "Prompt cache live, {{time}} left: your next message reuses it and starts faster.",
    coldHint: "Prompt cache cold: your next message processes the whole prompt again.",
    setting: "Show prompt cache",
    hint: "A small mark beside the context meter says whether the chat's prompt cache is still live and how long it has left.",
  },
  ar: {
    live: "ذاكرة السياق حيّة · {{time}}",
    cold: "ذاكرة السياق باردة",
    liveHint: "ذاكرة السياق حيّة، بقي {{time}}: رسالتك التالية تعيد استخدامها وتبدأ أسرع.",
    coldHint: "ذاكرة السياق باردة: رسالتك التالية تعالج الطلب كاملًا من جديد.",
    setting: "إظهار ذاكرة السياق",
    hint: "علامة صغيرة بجانب مقياس السياق تبيّن إن كانت ذاكرة السياق ما زالت حيّة وكم بقي لها.",
  },
  es: {
    live: "Caché activa · {{time}}",
    cold: "Caché fría",
    liveHint:
      "La caché del prompt está activa, quedan {{time}}: tu próximo mensaje la reutiliza y empieza antes.",
    coldHint: "La caché del prompt está fría: tu próximo mensaje vuelve a procesar todo el prompt.",
    setting: "Mostrar caché del prompt",
    hint: "Una pequeña marca junto al medidor de contexto indica si la caché del prompt sigue activa y cuánto le queda.",
  },
  fr: {
    live: "Cache active · {{time}}",
    cold: "Cache froide",
    liveHint:
      "Le cache du prompt est actif, encore {{time}} : votre prochain message le réutilise et démarre plus vite.",
    coldHint: "Le cache du prompt est froid : votre prochain message retraite tout le prompt.",
    setting: "Afficher le cache du prompt",
    hint: "Une petite marque près du compteur de contexte indique si le cache du prompt est encore actif et le temps restant.",
  },
  ja: {
    live: "キャッシュ有効 · {{time}}",
    cold: "キャッシュなし",
    liveHint:
      "プロンプトキャッシュは有効です（残り {{time}}）。次のメッセージは再利用され、速く始まります。",
    coldHint:
      "プロンプトキャッシュは冷めています。次のメッセージはプロンプト全体を処理し直します。",
    setting: "プロンプトキャッシュを表示",
    hint: "コンテキストメーターの横に、プロンプトキャッシュが有効かどうかと残り時間を表示します。",
  },
  ko: {
    live: "캐시 활성 · {{time}}",
    cold: "캐시 없음",
    liveHint:
      "프롬프트 캐시가 활성 상태이며 {{time}} 남았습니다. 다음 메시지는 캐시를 재사용해 더 빨리 시작합니다.",
    coldHint: "프롬프트 캐시가 식었습니다. 다음 메시지는 전체 프롬프트를 다시 처리합니다.",
    setting: "프롬프트 캐시 표시",
    hint: "컨텍스트 미터 옆에 프롬프트 캐시가 아직 활성인지와 남은 시간을 작게 표시합니다.",
  },
  "pt-BR": {
    live: "Cache ativo · {{time}}",
    cold: "Cache frio",
    liveHint:
      "O cache do prompt está ativo, restam {{time}}: sua próxima mensagem reutiliza o cache e começa mais rápido.",
    coldHint:
      "O cache do prompt está frio: sua próxima mensagem processa o prompt inteiro novamente.",
    setting: "Mostrar cache do prompt",
    hint: "Uma marca pequena ao lado do medidor de contexto mostra se o cache do prompt ainda está ativo e quanto falta.",
  },
  ru: {
    live: "Кэш активен · {{time}}",
    cold: "Кэш остыл",
    liveHint:
      "Кэш запроса активен, осталось {{time}}: следующее сообщение использует его и начнётся быстрее.",
    coldHint: "Кэш запроса остыл: следующее сообщение заново обработает весь запрос.",
    setting: "Показывать кэш запроса",
    hint: "Небольшая отметка рядом с индикатором контекста показывает, активен ли кэш запроса и сколько ему осталось.",
  },
  uk: {
    live: "Кеш активний · {{time}}",
    cold: "Кеш охолов",
    liveHint:
      "Кеш запиту активний, залишилося {{time}}: наступне повідомлення використає його й почнеться швидше.",
    coldHint: "Кеш запиту охолов: наступне повідомлення знову обробить увесь запит.",
    setting: "Показувати кеш запиту",
    hint: "Невелика позначка біля індикатора контексту показує, чи кеш запиту ще активний і скільки йому залишилося.",
  },
  "zh-CN": {
    live: "缓存有效 · {{time}}",
    cold: "缓存已失效",
    liveHint: "提示词缓存有效，还剩 {{time}}：下一条消息会复用它并更快开始。",
    coldHint: "提示词缓存已失效：下一条消息会重新处理整个提示词。",
    setting: "显示提示词缓存",
    hint: "在上下文计量旁显示一个小标记，说明聊天提示词缓存是否仍然有效以及剩余时间。",
  },
} as const;
