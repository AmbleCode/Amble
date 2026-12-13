// Settings > Notifications > Encrypted push, in every supported locale.
export const pushEncryptionResources = {
  en: {
    title: "Encrypted push",
    enabled: {
      label: "Encrypt notifications",
      hint: "Your computer encrypts each notification for this phone. Expo, Apple and Google carry only ciphertext; they still see that one was sent, when, and the app icon number.",
    },
    preview: {
      title: "Show in notifications",
      generic: {
        label: "Generic",
        hint: "Only what happened. Approvals can be denied here, not approved.",
      },
      names: {
        label: "Chat names",
        hint: "What happened and which chat or Bot. Approvals can be denied here, not approved.",
      },
      full: {
        label: "Full previews",
        hint: "The words of the reply or request, with Approve and Deny.",
      },
    },
    oldHost:
      "Update Amble on this computer. It sends this phone no notifications while encryption is on.",
    failed: "Amble couldn't save this setting on this phone. Try again.",
  },
  ar: {
    title: "الإشعارات المشفّرة",
    enabled: {
      label: "تشفير الإشعارات",
      hint: "يشفّر حاسوبك كل إشعار لهذا الهاتف. لا تنقل Expo وApple وGoogle إلا نصًا مشفّرًا، لكنها ترى أن إشعارًا أُرسل ووقت إرساله ورقم أيقونة التطبيق.",
    },
    preview: {
      title: "ما يظهر في الإشعارات",
      generic: { label: "عام", hint: "ما حدث فقط. يمكن هنا رفض طلبات الموافقة لا قبولها." },
      names: {
        label: "أسماء المحادثات",
        hint: "ما حدث وأي محادثة أو Bot. يمكن هنا رفض طلبات الموافقة لا قبولها.",
      },
      full: { label: "معاينة كاملة", hint: "نص الرد أو الطلب، مع زرَّي الموافقة والرفض." },
    },
    oldHost: "حدّث Amble على هذا الحاسوب. لن يرسل إشعارات إلى هذا الهاتف ما دام التشفير مفعّلًا.",
    failed: "تعذّر على Amble حفظ هذا الإعداد على الهاتف. حاول مرة أخرى.",
  },
  es: {
    title: "Notificaciones cifradas",
    enabled: {
      label: "Cifrar las notificaciones",
      hint: "Tu ordenador cifra cada notificación para este teléfono. Expo, Apple y Google solo transportan texto cifrado; aun así ven que se envió una, cuándo y el número del icono.",
    },
    preview: {
      title: "Mostrar en las notificaciones",
      generic: {
        label: "Genérico",
        hint: "Solo lo que pasó. Aquí las aprobaciones se pueden denegar, no aprobar.",
      },
      names: {
        label: "Nombres de chat",
        hint: "Lo que pasó y en qué chat o Bot. Aquí las aprobaciones se pueden denegar, no aprobar.",
      },
      full: {
        label: "Vista completa",
        hint: "El texto de la respuesta o la petición, con Aprobar y Denegar.",
      },
    },
    oldHost:
      "Actualiza Amble en este ordenador. No envía notificaciones a este teléfono mientras el cifrado esté activado.",
    failed: "Amble no pudo guardar este ajuste en el teléfono. Inténtalo de nuevo.",
  },
  fr: {
    title: "Notifications chiffrées",
    enabled: {
      label: "Chiffrer les notifications",
      hint: "Votre ordinateur chiffre chaque notification pour ce téléphone. Expo, Apple et Google ne transportent que du texte chiffré ; ils voient toujours qu'une notification est partie, quand, et le numéro de l'icône.",
    },
    preview: {
      title: "Afficher dans les notifications",
      generic: {
        label: "Générique",
        hint: "Seulement ce qui s'est passé. Ici, une approbation peut être refusée, pas accordée.",
      },
      names: {
        label: "Noms des discussions",
        hint: "Ce qui s'est passé et dans quelle discussion ou quel Bot. Ici, une approbation peut être refusée, pas accordée.",
      },
      full: {
        label: "Aperçu complet",
        hint: "Le texte de la réponse ou de la demande, avec Approuver et Refuser.",
      },
    },
    oldHost:
      "Mettez à jour Amble sur cet ordinateur. Il n'envoie aucune notification à ce téléphone tant que le chiffrement est activé.",
    failed: "Amble n'a pas pu enregistrer ce réglage sur ce téléphone. Réessayez.",
  },
  ja: {
    title: "暗号化された通知",
    enabled: {
      label: "通知を暗号化する",
      hint: "コンピュータが通知をこの端末向けに暗号化します。Expo、Apple、Google が運ぶのは暗号文だけです。ただし、送信されたこと、その時刻、アプリアイコンの数字は見えます。",
    },
    preview: {
      title: "通知に表示する内容",
      generic: {
        label: "概要のみ",
        hint: "何が起きたかだけを表示します。ここでは承認リクエストの拒否のみでき、承認はできません。",
      },
      names: {
        label: "チャット名",
        hint: "何が起きたかと、どのチャットまたは Bot かを表示します。ここでは拒否のみできます。",
      },
      full: {
        label: "全文プレビュー",
        hint: "返信やリクエストの本文と、承認・拒否ボタンを表示します。",
      },
    },
    oldHost:
      "このコンピュータの Amble を更新してください。暗号化がオンの間、この端末には通知を送りません。",
    failed: "この端末に設定を保存できませんでした。もう一度お試しください。",
  },
  ko: {
    title: "암호화된 알림",
    enabled: {
      label: "알림 암호화",
      hint: "컴퓨터가 이 휴대폰용으로 알림을 암호화합니다. Expo, Apple, Google은 암호문만 전달하지만, 알림이 전송된 사실과 시각, 앱 아이콘 숫자는 볼 수 있습니다.",
    },
    preview: {
      title: "알림에 표시할 내용",
      generic: {
        label: "일반",
        hint: "무슨 일이 있었는지만 표시합니다. 여기서는 승인 요청을 거부할 수만 있습니다.",
      },
      names: {
        label: "채팅 이름",
        hint: "무슨 일이 어느 채팅 또는 Bot에서 있었는지 표시합니다. 여기서는 거부만 할 수 있습니다.",
      },
      full: { label: "전체 미리보기", hint: "답변이나 요청 내용과 승인, 거부 버튼을 표시합니다." },
    },
    oldHost:
      "이 컴퓨터의 Amble을 업데이트하세요. 암호화가 켜져 있는 동안에는 이 휴대폰에 알림을 보내지 않습니다.",
    failed: "이 휴대폰에 설정을 저장하지 못했습니다. 다시 시도하세요.",
  },
  "pt-BR": {
    title: "Notificações criptografadas",
    enabled: {
      label: "Criptografar notificações",
      hint: "Seu computador criptografa cada notificação para este telefone. Expo, Apple e Google transportam apenas texto cifrado; eles ainda veem que uma foi enviada, quando e o número do ícone.",
    },
    preview: {
      title: "Mostrar nas notificações",
      generic: {
        label: "Genérico",
        hint: "Só o que aconteceu. Aqui as aprovações podem ser negadas, não aprovadas.",
      },
      names: {
        label: "Nomes das conversas",
        hint: "O que aconteceu e em qual conversa ou Bot. Aqui as aprovações podem ser negadas, não aprovadas.",
      },
      full: {
        label: "Prévia completa",
        hint: "O texto da resposta ou do pedido, com Aprovar e Negar.",
      },
    },
    oldHost:
      "Atualize o Amble neste computador. Ele não envia notificações a este telefone enquanto a criptografia estiver ativada.",
    failed: "O Amble não conseguiu salvar esta opção no telefone. Tente novamente.",
  },
  ru: {
    title: "Зашифрованные уведомления",
    enabled: {
      label: "Шифровать уведомления",
      hint: "Компьютер шифрует каждое уведомление для этого телефона. Expo, Apple и Google передают только шифртекст, но видят, что уведомление отправлено, когда и число на значке.",
    },
    preview: {
      title: "Что показывать в уведомлениях",
      generic: {
        label: "Общее",
        hint: "Только что произошло. Здесь запрос можно отклонить, но не одобрить.",
      },
      names: {
        label: "Названия чатов",
        hint: "Что произошло и в каком чате или у какого Bot. Здесь запрос можно отклонить, но не одобрить.",
      },
      full: {
        label: "Полный текст",
        hint: "Текст ответа или запроса и кнопки «Одобрить» и «Отклонить».",
      },
    },
    oldHost:
      "Обновите Amble на этом компьютере. Пока шифрование включено, он не присылает уведомления на этот телефон.",
    failed: "Amble не удалось сохранить настройку на телефоне. Повторите попытку.",
  },
  uk: {
    title: "Зашифровані сповіщення",
    enabled: {
      label: "Шифрувати сповіщення",
      hint: "Комп'ютер шифрує кожне сповіщення для цього телефона. Expo, Apple і Google передають лише шифротекст, але бачать, що сповіщення надіслано, коли та число на значку.",
    },
    preview: {
      title: "Що показувати у сповіщеннях",
      generic: {
        label: "Загальне",
        hint: "Лише те, що сталося. Тут запит можна відхилити, але не схвалити.",
      },
      names: {
        label: "Назви чатів",
        hint: "Що сталося і в якому чаті чи в якого Bot. Тут запит можна відхилити, але не схвалити.",
      },
      full: {
        label: "Повний текст",
        hint: "Текст відповіді або запиту та кнопки «Схвалити» і «Відхилити».",
      },
    },
    oldHost:
      "Оновіть Amble на цьому комп'ютері. Поки шифрування ввімкнено, він не надсилає сповіщень на цей телефон.",
    failed: "Amble не вдалося зберегти налаштування на телефоні. Спробуйте ще раз.",
  },
  "zh-CN": {
    title: "加密推送",
    enabled: {
      label: "加密通知",
      hint: "你的电脑会为这部手机加密每条通知。Expo、Apple 和 Google 只传送密文，但仍能看到发送了通知、发送时间以及应用图标上的数字。",
    },
    preview: {
      title: "通知中显示",
      generic: { label: "通用", hint: "只显示发生了什么。此处只能拒绝审批请求，不能批准。" },
      names: {
        label: "聊天名称",
        hint: "显示发生了什么以及哪个聊天或 Bot。此处只能拒绝，不能批准。",
      },
      full: { label: "完整预览", hint: "显示回复或请求的内容，并提供批准和拒绝按钮。" },
    },
    oldHost: "请在这台电脑上更新 Amble。开启加密期间，它不会向这部手机发送通知。",
    failed: "Amble 无法在手机上保存此设置。请重试。",
  },
};
