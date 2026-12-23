// The card for a reply that failed, and Claude's retrying line, in every supported locale.
// The English wording is adapted from Hermes Conduit (MIT), Conduit/Views/TurnFailureCard.swift.
// Copyright (c) 2026 Hermes Conduit
export const failedReplyResources = {
  en: {
    resetsAt: "Resets at {{time}}",
    inHoursMinutes: "{{hours}}h {{minutes}}m",
    inMinutes: "{{minutes}}m",
    retryAction: "Retry",
    continueAction: "Continue",
    continueMessage: "Continue from where you stopped. Don't run steps that already finished.",
    switchModel: "Switch model",
    details: "Details",
    copy: "Copy",
    copied: "Copied",
    confirmRetry: {
      title: "Retry this reply?",
      message: "Steps ran for this reply, and retrying runs them again.",
      cancel: "Cancel",
    },
    retry: {
      retrying: "Retrying in {{seconds}}s (attempt {{attempt}}/{{max}})",
      rateLimited: "Rate limited, retrying in {{seconds}}s (attempt {{attempt}}/{{max}})",
      reconnected: "Reconnected",
      reconnectedAfter: "Reconnected (attempts: {{attempts}}, waited {{seconds}}s)",
      gaveUp: "Gave up (attempts: {{attempts}}, waited {{seconds}}s)",
      stoppedAfter: "Stopped (attempts: {{attempts}}, waited {{seconds}}s)",
    },
    kind: {
      limit: {
        title: "Usage limit reached",
        body: "Try again in a few minutes, or switch to another model.",
      },
      busy: {
        title: "The model service is busy",
        body: "Try again in a few minutes, or switch to another model.",
      },
      budget: {
        title: "Model budget used up",
        body: "Add credits or raise the limit with the provider.",
      },
      outage: {
        title: "The model service is having trouble",
        body: "Try again in a few minutes, or switch to another model.",
      },
      rejected: {
        title: "The model service refused this request",
        body: "Trying again the same way will likely fail. Switch to another model or start a new chat.",
      },
      too_long: {
        title: "This chat is too long for the model",
        body: "Start a new chat, or send /compact to shorten this one.",
      },
      no_model: {
        title: "This model isn’t available",
        body: "Switch to another model to keep going.",
      },
      auth: {
        title: "Couldn’t connect to the model service",
        body: "Check the account or API key for this provider in Settings.",
      },
      generic: {
        title: "Couldn’t get a reply",
        body: "Try again in a few minutes, or switch to another model.",
      },
    },
  },
  ar: {
    resetsAt: "يُعاد الضبط في {{time}}",
    inHoursMinutes: "{{hours}} س {{minutes}} د",
    inMinutes: "{{minutes}} د",
    retryAction: "إعادة المحاولة",
    continueAction: "متابعة",
    continueMessage: "تابع من حيث توقفت. لا تُعد تنفيذ الخطوات التي اكتملت.",
    switchModel: "تغيير النموذج",
    details: "التفاصيل",
    copy: "نسخ",
    copied: "تم النسخ",
    confirmRetry: {
      title: "إعادة محاولة هذا الرد؟",
      message: "نُفذت خطوات لهذا الرد، وإعادة المحاولة تنفذها مجددًا.",
      cancel: "إلغاء",
    },
    retry: {
      retrying: "إعادة المحاولة خلال {{seconds}} ث (المحاولة {{attempt}}/{{max}})",
      rateLimited: "بلغ حد المعدل، إعادة المحاولة خلال {{seconds}} ث (المحاولة {{attempt}}/{{max}})",
      reconnected: "عاد الاتصال",
      reconnectedAfter: "عاد الاتصال (المحاولات: {{attempts}}، الانتظار {{seconds}} ث)",
      gaveUp: "توقفت المحاولة (المحاولات: {{attempts}}، الانتظار {{seconds}} ث)",
      stoppedAfter: "أُوقفت (المحاولات: {{attempts}}، الانتظار {{seconds}} ث)",
    },
    kind: {
      limit: { title: "بلغت حد الاستخدام", body: "حاول بعد بضع دقائق، أو انتقل إلى نموذج آخر." },
      busy: { title: "خدمة النموذج مشغولة", body: "حاول بعد بضع دقائق، أو انتقل إلى نموذج آخر." },
      budget: { title: "نفدت ميزانية النموذج", body: "أضف رصيدًا أو ارفع الحد لدى المزوّد." },
      outage: {
        title: "خدمة النموذج تواجه مشكلة",
        body: "حاول بعد بضع دقائق، أو انتقل إلى نموذج آخر.",
      },
      rejected: {
        title: "رفضت خدمة النموذج هذا الطلب",
        body: "غالبًا ستفشل المحاولة بالطريقة نفسها. انتقل إلى نموذج آخر أو ابدأ محادثة جديدة.",
      },
      too_long: {
        title: "هذه المحادثة أطول مما يقبله النموذج",
        body: "ابدأ محادثة جديدة، أو أرسل /compact لتقصير هذه.",
      },
      no_model: { title: "هذا النموذج غير متاح", body: "انتقل إلى نموذج آخر للمتابعة." },
      auth: {
        title: "تعذر الاتصال بخدمة النموذج",
        body: "تحقق من الحساب أو مفتاح API لهذا المزوّد في الإعدادات.",
      },
      generic: { title: "تعذر الحصول على رد", body: "حاول بعد بضع دقائق، أو انتقل إلى نموذج آخر." },
    },
  },
  es: {
    resetsAt: "Se restablece a las {{time}}",
    inHoursMinutes: "{{hours}} h {{minutes}} min",
    inMinutes: "{{minutes}} min",
    retryAction: "Reintentar",
    continueAction: "Continuar",
    continueMessage: "Continúa donde lo dejaste. No repitas los pasos que ya terminaron.",
    switchModel: "Cambiar modelo",
    details: "Detalles",
    copy: "Copiar",
    copied: "Copiado",
    confirmRetry: {
      title: "¿Reintentar esta respuesta?",
      message: "Se ejecutaron pasos para esta respuesta, y reintentar los ejecuta otra vez.",
      cancel: "Cancelar",
    },
    retry: {
      retrying: "Reintentando en {{seconds}} s (intento {{attempt}}/{{max}})",
      rateLimited:
        "Límite de frecuencia, reintentando en {{seconds}} s (intento {{attempt}}/{{max}})",
      reconnected: "Reconectado",
      reconnectedAfter: "Reconectado (intentos: {{attempts}}, espera de {{seconds}} s)",
      gaveUp: "Se rindió (intentos: {{attempts}}, espera de {{seconds}} s)",
      stoppedAfter: "Detenido (intentos: {{attempts}}, espera de {{seconds}} s)",
    },
    kind: {
      limit: {
        title: "Límite de uso alcanzado",
        body: "Inténtalo en unos minutos o cambia a otro modelo.",
      },
      busy: {
        title: "El servicio del modelo está ocupado",
        body: "Inténtalo en unos minutos o cambia a otro modelo.",
      },
      budget: {
        title: "Presupuesto del modelo agotado",
        body: "Añade créditos o sube el límite en el proveedor.",
      },
      outage: {
        title: "El servicio del modelo tiene problemas",
        body: "Inténtalo en unos minutos o cambia a otro modelo.",
      },
      rejected: {
        title: "El servicio del modelo rechazó esta solicitud",
        body: "Reintentar igual probablemente fallará. Cambia a otro modelo o empieza un chat nuevo.",
      },
      too_long: {
        title: "Este chat es demasiado largo para el modelo",
        body: "Empieza un chat nuevo o envía /compact para acortar este.",
      },
      no_model: {
        title: "Este modelo no está disponible",
        body: "Cambia a otro modelo para continuar.",
      },
      auth: {
        title: "No se pudo conectar con el servicio del modelo",
        body: "Revisa la cuenta o la clave de API de este proveedor en Ajustes.",
      },
      generic: {
        title: "No se pudo obtener respuesta",
        body: "Inténtalo en unos minutos o cambia a otro modelo.",
      },
    },
  },
  fr: {
    resetsAt: "Réinitialisation : {{time}}",
    inHoursMinutes: "{{hours}} h {{minutes}} min",
    inMinutes: "{{minutes}} min",
    retryAction: "Réessayer",
    continueAction: "Continuer",
    continueMessage:
      "Reprenez là où vous vous êtes arrêté. Ne relancez pas les étapes déjà terminées.",
    switchModel: "Changer de modèle",
    details: "Détails",
    copy: "Copier",
    copied: "Copié",
    confirmRetry: {
      title: "Réessayer cette réponse ?",
      message: "Des étapes ont été exécutées pour cette réponse, et réessayer les relance.",
      cancel: "Annuler",
    },
    retry: {
      retrying: "Nouvel essai dans {{seconds}} s (essai {{attempt}}/{{max}})",
      rateLimited: "Débit limité, nouvel essai dans {{seconds}} s (essai {{attempt}}/{{max}})",
      reconnected: "Reconnecté",
      reconnectedAfter: "Reconnecté (tentatives : {{attempts}}, attente de {{seconds}} s)",
      gaveUp: "Abandon (tentatives : {{attempts}}, attente de {{seconds}} s)",
      stoppedAfter: "Arrêté (tentatives : {{attempts}}, attente de {{seconds}} s)",
    },
    kind: {
      limit: {
        title: "Limite d’utilisation atteinte",
        body: "Réessayez dans quelques minutes, ou changez de modèle.",
      },
      busy: {
        title: "Le service du modèle est occupé",
        body: "Réessayez dans quelques minutes, ou changez de modèle.",
      },
      budget: {
        title: "Budget du modèle épuisé",
        body: "Ajoutez des crédits ou relevez la limite chez le fournisseur.",
      },
      outage: {
        title: "Le service du modèle rencontre un problème",
        body: "Réessayez dans quelques minutes, ou changez de modèle.",
      },
      rejected: {
        title: "Le service du modèle a refusé cette requête",
        body: "Réessayer à l’identique échouera probablement. Changez de modèle ou démarrez un nouveau chat.",
      },
      too_long: {
        title: "Ce chat est trop long pour le modèle",
        body: "Démarrez un nouveau chat, ou envoyez /compact pour raccourcir celui-ci.",
      },
      no_model: {
        title: "Ce modèle n’est pas disponible",
        body: "Changez de modèle pour continuer.",
      },
      auth: {
        title: "Impossible de joindre le service du modèle",
        body: "Vérifiez le compte ou la clé API de ce fournisseur dans les Réglages.",
      },
      generic: {
        title: "Impossible d’obtenir une réponse",
        body: "Réessayez dans quelques minutes, ou changez de modèle.",
      },
    },
  },
  ja: {
    resetsAt: "{{time}} にリセット",
    inHoursMinutes: "{{hours}}時間{{minutes}}分",
    inMinutes: "{{minutes}}分",
    retryAction: "再試行",
    continueAction: "続行",
    continueMessage: "中断したところから続けてください。完了した手順は再実行しないでください。",
    switchModel: "モデルを切り替え",
    details: "詳細",
    copy: "コピー",
    copied: "コピーしました",
    confirmRetry: {
      title: "この返信を再試行しますか？",
      message: "この返信ではすでに手順が実行されています。再試行するともう一度実行されます。",
      cancel: "キャンセル",
    },
    retry: {
      retrying: "{{seconds}}秒後に再試行します ({{attempt}}/{{max}}回目)",
      rateLimited: "レート制限中。{{seconds}}秒後に再試行します ({{attempt}}/{{max}}回目)",
      reconnected: "再接続しました",
      reconnectedAfter: "再接続しました（試行 {{attempts}} 回、待機 {{seconds}} 秒）",
      gaveUp: "あきらめました（試行 {{attempts}} 回、待機 {{seconds}} 秒）",
      stoppedAfter: "停止しました（試行 {{attempts}} 回、待機 {{seconds}} 秒）",
    },
    kind: {
      limit: {
        title: "使用上限に達しました",
        body: "数分後にもう一度試すか、別のモデルに切り替えてください。",
      },
      busy: {
        title: "モデルサービスが混み合っています",
        body: "数分後にもう一度試すか、別のモデルに切り替えてください。",
      },
      budget: {
        title: "モデルの予算を使い切りました",
        body: "プロバイダーでクレジットを追加するか、上限を上げてください。",
      },
      outage: {
        title: "モデルサービスに問題が起きています",
        body: "数分後にもう一度試すか、別のモデルに切り替えてください。",
      },
      rejected: {
        title: "モデルサービスがこのリクエストを拒否しました",
        body: "同じ方法で再試行しても失敗する可能性があります。別のモデルに切り替えるか、新しいチャットを始めてください。",
      },
      too_long: {
        title: "このチャットはモデルには長すぎます",
        body: "新しいチャットを始めるか、/compact を送ってこのチャットを短くしてください。",
      },
      no_model: {
        title: "このモデルは利用できません",
        body: "別のモデルに切り替えて続けてください。",
      },
      auth: {
        title: "モデルサービスに接続できませんでした",
        body: "設定でこのプロバイダーのアカウントまたはAPIキーを確認してください。",
      },
      generic: {
        title: "返信を取得できませんでした",
        body: "数分後にもう一度試すか、別のモデルに切り替えてください。",
      },
    },
  },
  ko: {
    resetsAt: "{{time}}에 재설정",
    inHoursMinutes: "{{hours}}시간 {{minutes}}분",
    inMinutes: "{{minutes}}분",
    retryAction: "다시 시도",
    continueAction: "계속",
    continueMessage: "중단한 곳부터 계속하세요. 이미 끝난 단계는 다시 실행하지 마세요.",
    switchModel: "모델 변경",
    details: "세부 정보",
    copy: "복사",
    copied: "복사됨",
    confirmRetry: {
      title: "이 답변을 다시 시도할까요?",
      message: "이 답변에서 이미 단계가 실행되었으며, 다시 시도하면 또 실행됩니다.",
      cancel: "취소",
    },
    retry: {
      retrying: "{{seconds}}초 후 다시 시도 ({{attempt}}/{{max}}회)",
      rateLimited: "속도 제한, {{seconds}}초 후 다시 시도 ({{attempt}}/{{max}}회)",
      reconnected: "다시 연결됨",
      reconnectedAfter: "다시 연결됨 (시도 {{attempts}}회, 대기 {{seconds}}초)",
      gaveUp: "포기함 (시도 {{attempts}}회, 대기 {{seconds}}초)",
      stoppedAfter: "중지됨 (시도 {{attempts}}회, 대기 {{seconds}}초)",
    },
    kind: {
      limit: {
        title: "사용 한도에 도달함",
        body: "몇 분 후 다시 시도하거나 다른 모델로 바꾸세요.",
      },
      busy: {
        title: "모델 서비스가 혼잡함",
        body: "몇 분 후 다시 시도하거나 다른 모델로 바꾸세요.",
      },
      budget: {
        title: "모델 예산 소진",
        body: "제공업체에서 크레딧을 추가하거나 한도를 높이세요.",
      },
      outage: {
        title: "모델 서비스에 문제가 있음",
        body: "몇 분 후 다시 시도하거나 다른 모델로 바꾸세요.",
      },
      rejected: {
        title: "모델 서비스가 이 요청을 거부함",
        body: "같은 방식으로 다시 시도해도 실패할 수 있습니다. 다른 모델로 바꾸거나 새 채팅을 시작하세요.",
      },
      too_long: {
        title: "이 채팅은 모델에 비해 너무 김",
        body: "새 채팅을 시작하거나 /compact를 보내 이 채팅을 줄이세요.",
      },
      no_model: { title: "이 모델을 사용할 수 없음", body: "계속하려면 다른 모델로 바꾸세요." },
      auth: {
        title: "모델 서비스에 연결할 수 없음",
        body: "설정에서 이 제공업체의 계정 또는 API 키를 확인하세요.",
      },
      generic: {
        title: "답변을 받지 못함",
        body: "몇 분 후 다시 시도하거나 다른 모델로 바꾸세요.",
      },
    },
  },
  "pt-BR": {
    resetsAt: "Redefine às {{time}}",
    inHoursMinutes: "{{hours}} h {{minutes}} min",
    inMinutes: "{{minutes}} min",
    retryAction: "Tentar de novo",
    continueAction: "Continuar",
    continueMessage: "Continue de onde parou. Não repita as etapas já concluídas.",
    switchModel: "Trocar modelo",
    details: "Detalhes",
    copy: "Copiar",
    copied: "Copiado",
    confirmRetry: {
      title: "Tentar esta resposta de novo?",
      message: "Etapas foram executadas para esta resposta, e tentar de novo as executa outra vez.",
      cancel: "Cancelar",
    },
    retry: {
      retrying: "Tentando de novo em {{seconds}} s (tentativa {{attempt}}/{{max}})",
      rateLimited:
        "Limite de taxa, tentando de novo em {{seconds}} s (tentativa {{attempt}}/{{max}})",
      reconnected: "Reconectado",
      reconnectedAfter: "Reconectado (tentativas: {{attempts}}, espera de {{seconds}} s)",
      gaveUp: "Desistiu (tentativas: {{attempts}}, espera de {{seconds}} s)",
      stoppedAfter: "Interrompido (tentativas: {{attempts}}, espera de {{seconds}} s)",
    },
    kind: {
      limit: {
        title: "Limite de uso atingido",
        body: "Tente em alguns minutos ou troque para outro modelo.",
      },
      busy: {
        title: "O serviço do modelo está ocupado",
        body: "Tente em alguns minutos ou troque para outro modelo.",
      },
      budget: {
        title: "Orçamento do modelo esgotado",
        body: "Adicione créditos ou aumente o limite no provedor.",
      },
      outage: {
        title: "O serviço do modelo está com problemas",
        body: "Tente em alguns minutos ou troque para outro modelo.",
      },
      rejected: {
        title: "O serviço do modelo recusou este pedido",
        body: "Tentar do mesmo jeito provavelmente vai falhar. Troque de modelo ou comece outra conversa.",
      },
      too_long: {
        title: "Esta conversa é longa demais para o modelo",
        body: "Comece outra conversa ou envie /compact para encurtar esta.",
      },
      no_model: {
        title: "Este modelo não está disponível",
        body: "Troque para outro modelo para continuar.",
      },
      auth: {
        title: "Não foi possível conectar ao serviço do modelo",
        body: "Confira a conta ou a chave de API deste provedor nos Ajustes.",
      },
      generic: {
        title: "Não foi possível obter uma resposta",
        body: "Tente em alguns minutos ou troque para outro modelo.",
      },
    },
  },
  ru: {
    resetsAt: "Сброс: {{time}}",
    inHoursMinutes: "{{hours}} ч {{minutes}} мин",
    inMinutes: "{{minutes}} мин",
    retryAction: "Повторить",
    continueAction: "Продолжить",
    continueMessage:
      "Продолжите с того места, где остановились. Не выполняйте повторно завершённые шаги.",
    switchModel: "Сменить модель",
    details: "Подробности",
    copy: "Копировать",
    copied: "Скопировано",
    confirmRetry: {
      title: "Повторить этот ответ?",
      message: "Для этого ответа уже выполнялись шаги, и повтор выполнит их снова.",
      cancel: "Отмена",
    },
    retry: {
      retrying: "Повтор через {{seconds}} с (попытка {{attempt}}/{{max}})",
      rateLimited: "Ограничение частоты, повтор через {{seconds}} с (попытка {{attempt}}/{{max}})",
      reconnected: "Подключение восстановлено",
      reconnectedAfter: "Соединение восстановлено (попыток: {{attempts}}, ожидание {{seconds}} с)",
      gaveUp: "Попытки прекращены (попыток: {{attempts}}, ожидание {{seconds}} с)",
      stoppedAfter: "Остановлено (попыток: {{attempts}}, ожидание {{seconds}} с)",
    },
    kind: {
      limit: {
        title: "Достигнут лимит использования",
        body: "Повторите через несколько минут или выберите другую модель.",
      },
      busy: {
        title: "Сервис модели занят",
        body: "Повторите через несколько минут или выберите другую модель.",
      },
      budget: {
        title: "Бюджет модели исчерпан",
        body: "Пополните кредиты или поднимите лимит у провайдера.",
      },
      outage: {
        title: "У сервиса модели неполадки",
        body: "Повторите через несколько минут или выберите другую модель.",
      },
      rejected: {
        title: "Сервис модели отклонил этот запрос",
        body: "Повтор в том же виде, скорее всего, не поможет. Выберите другую модель или начните новый чат.",
      },
      too_long: {
        title: "Чат слишком длинный для модели",
        body: "Начните новый чат или отправьте /compact, чтобы сократить этот.",
      },
      no_model: {
        title: "Эта модель недоступна",
        body: "Выберите другую модель, чтобы продолжить.",
      },
      auth: {
        title: "Не удалось подключиться к сервису модели",
        body: "Проверьте аккаунт или ключ API этого провайдера в настройках.",
      },
      generic: {
        title: "Не удалось получить ответ",
        body: "Повторите через несколько минут или выберите другую модель.",
      },
    },
  },
  uk: {
    resetsAt: "Скидання: {{time}}",
    inHoursMinutes: "{{hours}} год {{minutes}} хв",
    inMinutes: "{{minutes}} хв",
    retryAction: "Повторити",
    continueAction: "Продовжити",
    continueMessage:
      "Продовжте з того місця, де зупинилися. Не виконуйте повторно завершені кроки.",
    switchModel: "Змінити модель",
    details: "Подробиці",
    copy: "Копіювати",
    copied: "Скопійовано",
    confirmRetry: {
      title: "Повторити цю відповідь?",
      message: "Для цієї відповіді вже виконувалися кроки, і повтор виконає їх знову.",
      cancel: "Скасувати",
    },
    retry: {
      retrying: "Повтор за {{seconds}} с (спроба {{attempt}}/{{max}})",
      rateLimited: "Обмеження частоти, повтор за {{seconds}} с (спроба {{attempt}}/{{max}})",
      reconnected: "З’єднання відновлено",
      reconnectedAfter: "З’єднання відновлено (спроб: {{attempts}}, очікування {{seconds}} с)",
      gaveUp: "Спроби припинено (спроб: {{attempts}}, очікування {{seconds}} с)",
      stoppedAfter: "Зупинено (спроб: {{attempts}}, очікування {{seconds}} с)",
    },
    kind: {
      limit: {
        title: "Досягнуто ліміту використання",
        body: "Спробуйте за кілька хвилин або виберіть іншу модель.",
      },
      busy: {
        title: "Сервіс моделі зайнятий",
        body: "Спробуйте за кілька хвилин або виберіть іншу модель.",
      },
      budget: {
        title: "Бюджет моделі вичерпано",
        body: "Поповніть кредити або підніміть ліміт у постачальника.",
      },
      outage: {
        title: "У сервісу моделі неполадки",
        body: "Спробуйте за кілька хвилин або виберіть іншу модель.",
      },
      rejected: {
        title: "Сервіс моделі відхилив цей запит",
        body: "Повтор у тому самому вигляді, найімовірніше, не допоможе. Виберіть іншу модель або почніть новий чат.",
      },
      too_long: {
        title: "Чат задовгий для моделі",
        body: "Почніть новий чат або надішліть /compact, щоб скоротити цей.",
      },
      no_model: { title: "Ця модель недоступна", body: "Виберіть іншу модель, щоб продовжити." },
      auth: {
        title: "Не вдалося підключитися до сервісу моделі",
        body: "Перевірте обліковий запис або ключ API цього постачальника в налаштуваннях.",
      },
      generic: {
        title: "Не вдалося отримати відповідь",
        body: "Спробуйте за кілька хвилин або виберіть іншу модель.",
      },
    },
  },
  "zh-CN": {
    resetsAt: "{{time}} 重置",
    inHoursMinutes: "{{hours}} 小时 {{minutes}} 分钟",
    inMinutes: "{{minutes}} 分钟",
    retryAction: "重试",
    continueAction: "继续",
    continueMessage: "从中断处继续。不要重新执行已完成的步骤。",
    switchModel: "切换模型",
    details: "详情",
    copy: "复制",
    copied: "已复制",
    confirmRetry: {
      title: "重试这条回复？",
      message: "这条回复已执行过一些步骤，重试会再次执行它们。",
      cancel: "取消",
    },
    retry: {
      retrying: "{{seconds}} 秒后重试（第 {{attempt}}/{{max}} 次）",
      rateLimited: "触发限流，{{seconds}} 秒后重试（第 {{attempt}}/{{max}} 次）",
      reconnected: "已重新连接",
      reconnectedAfter: "已重新连接（尝试 {{attempts}} 次，等待 {{seconds}} 秒）",
      gaveUp: "已放弃（尝试 {{attempts}} 次，等待 {{seconds}} 秒）",
      stoppedAfter: "已停止（尝试 {{attempts}} 次，等待 {{seconds}} 秒）",
    },
    kind: {
      limit: { title: "已达到用量上限", body: "几分钟后再试，或切换到其他模型。" },
      busy: { title: "模型服务繁忙", body: "几分钟后再试，或切换到其他模型。" },
      budget: { title: "模型预算已用完", body: "请在服务商处充值或提高上限。" },
      outage: { title: "模型服务出现问题", body: "几分钟后再试，或切换到其他模型。" },
      rejected: {
        title: "模型服务拒绝了此请求",
        body: "原样重试很可能仍会失败。请切换到其他模型或新建对话。",
      },
      too_long: { title: "此对话对该模型来说太长", body: "新建对话，或发送 /compact 缩短此对话。" },
      no_model: { title: "此模型不可用", body: "切换到其他模型以继续。" },
      auth: { title: "无法连接到模型服务", body: "请在设置中检查该服务商的账号或 API 密钥。" },
      generic: { title: "未能获得回复", body: "几分钟后再试，或切换到其他模型。" },
    },
  },
} as const;
