// Running with the window closed and Quick Ask, in every supported locale.
export const desktopBackgroundResources = {
  en: {
    keepRunning: {
      label: "Keep running when the window is closed",
      hintAgentsStop:
        "On: Amble stays in the tray or menu bar and agents keep working. Off: closing quits Amble and stops agents on this computer.",
      hintAgentsStay:
        "On: Amble stays in the tray or menu bar. Off: closing quits Amble. Agents keep running either way.",
    },
    keepAwakeWhileAgents: {
      label: "Keep awake while agents work",
      hint: "Stops idle sleep while agents are starting or running. The display can still sleep.",
    },
    shortcut: {
      label: "Quick Ask shortcut",
      hint: "Ask from any app. The question opens as a new chat.",
      change: "Change the Quick Ask shortcut",
      turnOff: "Turn off",
      off: "Off",
      listening: "Press new keys",
      refused: "Another app uses those keys. The previous shortcut is unchanged.",
      taken: "Another app uses these keys. Choose different ones.",
      failed: "The shortcut could not be read or saved.",
    },
    askSection: "Ask from any app",
    model: {
      title: "Model",
      unavailable: "Models are unavailable",
      default: "Default model",
      useDefault: "Use default",
      choose: "Choose a model",
      effort: "Effort",
      loading: "Loading models…",
      done: "Done",
      cannotAnswer: "Can't answer about your screen. Use a Claude account or an OpenAI API key.",
    },
    quickAsk: {
      placeholder: "Ask Amble",
      hint: "Enter to ask, Esc to close",
      failed: "That could not be sent. Try again.",
    },
  },
  ar: {
    keepRunning: {
      label: "الاستمرار في العمل بعد إغلاق النافذة",
      hintAgentsStop:
        "عند التشغيل: يبقى Amble في علبة النظام أو شريط القوائم ويستمر الوكلاء في العمل. عند الإيقاف: يؤدي الإغلاق إلى إنهاء Amble وإيقاف الوكلاء على هذا الكمبيوتر.",
      hintAgentsStay:
        "عند التشغيل: يبقى Amble في علبة النظام أو شريط القوائم. عند الإيقاف: يؤدي الإغلاق إلى إنهاء Amble. يستمر الوكلاء في العمل في الحالتين.",
    },
    keepAwakeWhileAgents: {
      label: "إبقاء الكمبيوتر مستيقظًا أثناء عمل الوكلاء",
      hint: "يمنع السكون أثناء بدء الوكلاء أو عملهم. يمكن للشاشة أن تنام.",
    },
    shortcut: {
      label: "اختصار السؤال السريع",
      hint: "اسأل من أي تطبيق. يُفتح السؤال في محادثة جديدة.",
      change: "تغيير اختصار السؤال السريع",
      turnOff: "إيقاف",
      off: "متوقف",
      listening: "اضغط المفاتيح الجديدة",
      refused: "تطبيق آخر يستخدم هذه المفاتيح. لم يتغير الاختصار السابق.",
      taken: "تطبيق آخر يستخدم هذه المفاتيح. اختر غيرها.",
      failed: "تعذّرت قراءة الاختصار أو حفظه.",
    },
    askSection: "اسأل من أي تطبيق",
    model: {
      title: "النموذج",
      unavailable: "النماذج غير متاحة",
      default: "النموذج الافتراضي",
      useDefault: "استخدام الافتراضي",
      choose: "اختر نموذجًا",
      effort: "الجهد",
      loading: "جارٍ تحميل النماذج…",
      done: "تم",
      cannotAnswer: "لا يمكنه الإجابة عن شاشتك. استخدم حساب Claude أو مفتاح OpenAI API.",
    },
    quickAsk: {
      placeholder: "اسأل Amble",
      hint: "‏Enter للسؤال، Esc للإغلاق",
      failed: "تعذّر الإرسال. حاول مرة أخرى.",
    },
  },
  es: {
    keepRunning: {
      label: "Seguir en ejecución al cerrar la ventana",
      hintAgentsStop:
        "Activado: Amble sigue en la bandeja o barra de menús y los agentes continúan. Desactivado: al cerrar se sale de Amble y se detienen los agentes de este equipo.",
      hintAgentsStay:
        "Activado: Amble sigue en la bandeja o barra de menús. Desactivado: al cerrar se sale de Amble. Los agentes continúan en ambos casos.",
    },
    keepAwakeWhileAgents: {
      label: "Mantener despierto mientras trabajan los agentes",
      hint: "Evita el reposo mientras los agentes se inician o trabajan. La pantalla puede apagarse.",
    },
    shortcut: {
      label: "Atajo de pregunta rápida",
      hint: "Pregunta desde cualquier app. La pregunta se abre en un chat nuevo.",
      change: "Cambiar el atajo de pregunta rápida",
      turnOff: "Desactivar",
      off: "Desactivado",
      listening: "Pulsa las nuevas teclas",
      refused: "Otra app usa esas teclas. El atajo anterior no ha cambiado.",
      taken: "Otra app usa estas teclas. Elige otras.",
      failed: "No se pudo leer o guardar el atajo.",
    },
    askSection: "Preguntar desde cualquier app",
    model: {
      title: "Modelo",
      unavailable: "Los modelos no están disponibles",
      default: "Modelo predeterminado",
      useDefault: "Usar predeterminado",
      choose: "Elegir un modelo",
      effort: "Esfuerzo",
      loading: "Cargando modelos…",
      done: "Listo",
      cannotAnswer:
        "No puede responder sobre tu pantalla. Usa una cuenta de Claude o una clave de API de OpenAI.",
    },
    quickAsk: {
      placeholder: "Pregunta a Amble",
      hint: "Intro para preguntar, Esc para cerrar",
      failed: "No se pudo enviar. Inténtalo de nuevo.",
    },
  },
  fr: {
    keepRunning: {
      label: "Continuer à fonctionner quand la fenêtre est fermée",
      hintAgentsStop:
        "Activé : Amble reste dans la zone de notification ou la barre des menus et les agents continuent. Désactivé : fermer quitte Amble et arrête les agents de cet ordinateur.",
      hintAgentsStay:
        "Activé : Amble reste dans la zone de notification ou la barre des menus. Désactivé : fermer quitte Amble. Les agents continuent dans les deux cas.",
    },
    keepAwakeWhileAgents: {
      label: "Garder éveillé pendant le travail des agents",
      hint: "Empêche la veille pendant le démarrage ou le travail des agents. L’écran peut toujours s’éteindre.",
    },
    shortcut: {
      label: "Raccourci de question rapide",
      hint: "Posez une question depuis n'importe quelle app. Elle s'ouvre dans une nouvelle discussion.",
      change: "Modifier le raccourci de question rapide",
      turnOff: "Désactiver",
      off: "Désactivé",
      listening: "Appuyez sur les nouvelles touches",
      refused: "Une autre app utilise ces touches. Le raccourci précédent est conservé.",
      taken: "Une autre app utilise ces touches. Choisissez-en d'autres.",
      failed: "Impossible de lire ou d'enregistrer le raccourci.",
    },
    askSection: "Demander depuis n’importe quelle app",
    model: {
      title: "Modèle",
      unavailable: "Les modèles sont indisponibles",
      default: "Modèle par défaut",
      useDefault: "Utiliser par défaut",
      choose: "Choisir un modèle",
      effort: "Effort",
      loading: "Chargement des modèles…",
      done: "Terminé",
      cannotAnswer:
        "Ne peut pas répondre sur votre écran. Utilisez un compte Claude ou une clé d’API OpenAI.",
    },
    quickAsk: {
      placeholder: "Demandez à Amble",
      hint: "Entrée pour demander, Échap pour fermer",
      failed: "Envoi impossible. Réessayez.",
    },
  },
  ja: {
    keepRunning: {
      label: "ウィンドウを閉じても実行を続ける",
      hintAgentsStop:
        "オン：Amble はトレイまたはメニューバーに残り、エージェントは動作し続けます。オフ：閉じると Amble が終了し、このコンピューターのエージェントも停止します。",
      hintAgentsStay:
        "オン：Amble はトレイまたはメニューバーに残ります。オフ：閉じると Amble が終了します。どちらの場合もエージェントは動作し続けます。",
    },
    keepAwakeWhileAgents: {
      label: "エージェントの作業中はスリープしない",
      hint: "エージェントの起動中や実行中にアイドルスリープを防ぎます。画面はオフにできます。",
    },
    shortcut: {
      label: "クイック質問のショートカット",
      hint: "どのアプリからでも質問できます。質問は新しいチャットで開きます。",
      change: "クイック質問のショートカットを変更",
      turnOff: "オフにする",
      off: "オフ",
      listening: "新しいキーを押してください",
      refused: "そのキーは別のアプリが使用しています。以前のショートカットのままです。",
      taken: "このキーは別のアプリが使用しています。別のキーを選んでください。",
      failed: "ショートカットを読み込みまたは保存できませんでした。",
    },
    askSection: "どのアプリからでも質問",
    model: {
      title: "モデル",
      unavailable: "モデルを利用できません",
      default: "既定のモデル",
      useDefault: "既定を使用",
      choose: "モデルを選択",
      effort: "推論レベル",
      loading: "モデルを読み込み中…",
      done: "完了",
      cannotAnswer:
        "画面についての質問には対応できません。Claude アカウントか OpenAI API キーを使ってください。",
    },
    quickAsk: {
      placeholder: "Amble に質問",
      hint: "Enter で質問、Esc で閉じる",
      failed: "送信できませんでした。もう一度お試しください。",
    },
  },
  ko: {
    keepRunning: {
      label: "창을 닫아도 계속 실행",
      hintAgentsStop:
        "켬: Amble이 트레이 또는 메뉴 막대에 남고 에이전트가 계속 작업합니다. 끔: 닫으면 Amble이 종료되고 이 컴퓨터의 에이전트도 중지됩니다.",
      hintAgentsStay:
        "켬: Amble이 트레이 또는 메뉴 막대에 남습니다. 끔: 닫으면 Amble이 종료됩니다. 에이전트는 어느 경우에나 계속 실행됩니다.",
    },
    keepAwakeWhileAgents: {
      label: "에이전트가 작업하는 동안 절전 방지",
      hint: "에이전트가 시작되거나 실행되는 동안 유휴 절전을 막습니다. 화면은 꺼질 수 있습니다.",
    },
    shortcut: {
      label: "빠른 질문 단축키",
      hint: "어느 앱에서든 질문하세요. 질문은 새 채팅으로 열립니다.",
      change: "빠른 질문 단축키 변경",
      turnOff: "끄기",
      off: "꺼짐",
      listening: "새 키를 누르세요",
      refused: "다른 앱이 해당 키를 사용 중입니다. 이전 단축키는 그대로입니다.",
      taken: "다른 앱이 이 키를 사용 중입니다. 다른 키를 선택하세요.",
      failed: "단축키를 읽거나 저장할 수 없습니다.",
    },
    askSection: "어느 앱에서나 질문",
    model: {
      title: "모델",
      unavailable: "모델을 사용할 수 없습니다",
      default: "기본 모델",
      useDefault: "기본값 사용",
      choose: "모델 선택",
      effort: "추론 강도",
      loading: "모델 불러오는 중…",
      done: "완료",
      cannotAnswer:
        "화면에 대한 질문에 답할 수 없습니다. Claude 계정이나 OpenAI API 키를 사용하세요.",
    },
    quickAsk: {
      placeholder: "Amble에게 질문",
      hint: "Enter로 질문, Esc로 닫기",
      failed: "보내지 못했습니다. 다시 시도하세요.",
    },
  },
  "pt-BR": {
    keepRunning: {
      label: "Continuar em execução com a janela fechada",
      hintAgentsStop:
        "Ativado: o Amble fica na bandeja ou barra de menus e os agentes continuam. Desativado: fechar encerra o Amble e para os agentes deste computador.",
      hintAgentsStay:
        "Ativado: o Amble fica na bandeja ou barra de menus. Desativado: fechar encerra o Amble. Os agentes continuam nos dois casos.",
    },
    keepAwakeWhileAgents: {
      label: "Manter ligado enquanto os agentes trabalham",
      hint: "Impede a suspensão ociosa enquanto os agentes iniciam ou trabalham. A tela ainda pode dormir.",
    },
    shortcut: {
      label: "Atalho de pergunta rápida",
      hint: "Pergunte de qualquer app. A pergunta abre em uma nova conversa.",
      change: "Alterar o atalho de pergunta rápida",
      turnOff: "Desativar",
      off: "Desativado",
      listening: "Pressione as novas teclas",
      refused: "Outro app usa essas teclas. O atalho anterior não mudou.",
      taken: "Outro app usa estas teclas. Escolha outras.",
      failed: "Não foi possível ler ou salvar o atalho.",
    },
    askSection: "Perguntar de qualquer app",
    model: {
      title: "Modelo",
      unavailable: "Modelos indisponíveis",
      default: "Modelo padrão",
      useDefault: "Usar padrão",
      choose: "Escolher um modelo",
      effort: "Esforço",
      loading: "Carregando modelos…",
      done: "Concluído",
      cannotAnswer:
        "Não responde sobre sua tela. Use uma conta Claude ou uma chave de API da OpenAI.",
    },
    quickAsk: {
      placeholder: "Pergunte ao Amble",
      hint: "Enter para perguntar, Esc para fechar",
      failed: "Não foi possível enviar. Tente novamente.",
    },
  },
  ru: {
    keepRunning: {
      label: "Продолжать работу после закрытия окна",
      hintAgentsStop:
        "Вкл.: Amble остаётся в трее или строке меню, агенты продолжают работу. Выкл.: закрытие завершает Amble и останавливает агентов на этом компьютере.",
      hintAgentsStay:
        "Вкл.: Amble остаётся в трее или строке меню. Выкл.: закрытие завершает Amble. Агенты продолжают работу в обоих случаях.",
    },
    keepAwakeWhileAgents: {
      label: "Не давать компьютеру уснуть, пока работают агенты",
      hint: "Не допускает спящий режим, пока агенты запускаются или работают. Экран может отключаться.",
    },
    shortcut: {
      label: "Сочетание для быстрого вопроса",
      hint: "Спрашивайте из любого приложения. Вопрос открывается в новом чате.",
      change: "Изменить сочетание для быстрого вопроса",
      turnOff: "Отключить",
      off: "Отключено",
      listening: "Нажмите новые клавиши",
      refused: "Эти клавиши занимает другое приложение. Прежнее сочетание не изменилось.",
      taken: "Эти клавиши занимает другое приложение. Выберите другие.",
      failed: "Не удалось прочитать или сохранить сочетание.",
    },
    askSection: "Спросить из любого приложения",
    model: {
      title: "Модель",
      unavailable: "Модели недоступны",
      default: "Модель по умолчанию",
      useDefault: "По умолчанию",
      choose: "Выберите модель",
      effort: "Усилие",
      loading: "Загрузка моделей…",
      done: "Готово",
      cannotAnswer: "Не может отвечать о вашем экране. Нужен аккаунт Claude или ключ API OpenAI.",
    },
    quickAsk: {
      placeholder: "Спросите Amble",
      hint: "Enter — спросить, Esc — закрыть",
      failed: "Не удалось отправить. Повторите попытку.",
    },
  },
  "zh-CN": {
    keepRunning: {
      label: "关闭窗口后继续运行",
      hintAgentsStop:
        "开启：Amble 留在托盘或菜单栏，智能体继续工作。关闭：关闭窗口即退出 Amble，并停止此电脑上的智能体。",
      hintAgentsStay:
        "开启：Amble 留在托盘或菜单栏。关闭：关闭窗口即退出 Amble。两种情况下智能体都继续运行。",
    },
    keepAwakeWhileAgents: {
      label: "智能体工作时保持唤醒",
      hint: "在智能体启动或运行期间防止空闲休眠。屏幕仍可关闭。",
    },
    shortcut: {
      label: "快速提问快捷键",
      hint: "在任何应用中提问，问题会在新对话中打开。",
      change: "更改快速提问快捷键",
      turnOff: "关闭",
      off: "已关闭",
      listening: "请按新按键",
      refused: "这些按键已被其他应用占用，原快捷键保持不变。",
      taken: "这些按键已被其他应用占用，请选择其他按键。",
      failed: "无法读取或保存快捷键。",
    },
    askSection: "在任何应用中提问",
    model: {
      title: "模型",
      unavailable: "模型不可用",
      default: "默认模型",
      useDefault: "使用默认",
      choose: "选择模型",
      effort: "推理强度",
      loading: "正在加载模型…",
      done: "完成",
      cannotAnswer: "无法回答屏幕相关问题。请使用 Claude 账号或 OpenAI API 密钥。",
    },
    quickAsk: {
      placeholder: "向 Amble 提问",
      hint: "按 Enter 提问，按 Esc 关闭",
      failed: "发送失败，请重试。",
    },
  },
  uk: {
    keepRunning: {
      label: "Працювати далі після закриття вікна",
      hintAgentsStop:
        "Увімкнено: Amble лишається в треї або рядку меню, агенти працюють далі. Вимкнено: закриття завершує Amble і зупиняє агентів на цьому комп’ютері.",
      hintAgentsStay:
        "Увімкнено: Amble лишається в треї або рядку меню. Вимкнено: закриття завершує Amble. Агенти працюють далі в обох випадках.",
    },
    keepAwakeWhileAgents: {
      label: "Не давати комп’ютеру заснути, поки працюють агенти",
      hint: "Запобігає сплячому режиму, поки агенти запускаються або працюють. Екран може вимикатися.",
    },
    shortcut: {
      label: "Сполучення для швидкого запитання",
      hint: "Запитуйте з будь-якої програми. Запитання відкривається в новому чаті.",
      change: "Змінити сполучення для швидкого запитання",
      turnOff: "Вимкнути",
      off: "Вимкнено",
      listening: "Натисніть нові клавіші",
      refused: "Ці клавіші використовує інша програма. Попереднє сполучення не змінено.",
      taken: "Ці клавіші використовує інша програма. Виберіть інші.",
      failed: "Не вдалося прочитати або зберегти сполучення.",
    },
    askSection: "Запитати з будь-якої програми",
    model: {
      title: "Модель",
      unavailable: "Моделі недоступні",
      default: "Типова модель",
      useDefault: "Типова",
      choose: "Виберіть модель",
      effort: "Зусилля",
      loading: "Завантаження моделей…",
      done: "Готово",
      cannotAnswer:
        "Не може відповідати про ваш екран. Потрібен обліковий запис Claude або ключ API OpenAI.",
    },
    quickAsk: {
      placeholder: "Запитайте Amble",
      hint: "Enter — запитати, Esc — закрити",
      failed: "Не вдалося надіслати. Спробуйте ще раз.",
    },
  },
};
