// The owner's switch for letting an agent control Amble itself, every supported locale.
export const computerUseAmbleResources = {
  en: {
    title: "Let agents control Amble",
    hint: "Off by default. When on, an agent can read and operate the Amble window like any other app.",
    warning:
      "Controlling Amble lets an agent change Amble itself, including its settings. Only turn this on if you trust the agents you run.",
    modeLabel: "How control of Amble is approved",
    modeAsk: "Always ask",
    modeAskHint: "You approve every action on Amble, each time. An Allow covers that one action.",
    modeAllowed: "Allowed apps",
    modeAllowedHint:
      "Amble is controlled without asking while Amble is in the allowed apps list. If it is not listed, an agent has to ask, like for any other app.",
    safeguards:
      "While any approval is waiting for you, agents cannot act on Amble. Settings that widen this are refused while an agent is acting on Amble.",
    saveFailed:
      "Could not save. If an agent is acting on Amble right now, press Stop on it and try again. The switch shows what is saved.",
    confirmTitle: "Let agents control Amble?",
    confirmMessage:
      "An agent will be able to read and operate Amble itself, including its settings. An agent you trust less could change things you did not intend. You can switch this off at any time.",
    confirmAction: "Switch on",
    botsTitle: "Let Bots control Amble",
    botsHint: "Bots follow the same mode as agents: Always ask or Allowed apps.",
    botsNeedsMain: "Turn on “Let agents control Amble” in Settings > Computer use first.",
    botsWarning: "A Bot can be steered by the messages and data it reads.",
    botsInfoTitle: "Potentially dangerous",
    botsInfo:
      "Bots work directly with your connections, so anyone who can send you an email or other data could use it to steer a Bot into acting in Amble. Only turn this on if you are comfortable with that risk.",
    botsInfoLabel: "About letting Bots control Amble",
    botsConfirmTitle: "Let Bots control Amble?",
  },
  ar: {
    title: "السماح للوكلاء بالتحكم في Amble",
    hint: "متوقف افتراضيًا. عند تشغيله يمكن للوكيل قراءة نافذة Amble وتشغيلها مثل أي تطبيق آخر.",
    warning:
      "التحكم في Amble يتيح للوكيل تغيير Amble نفسه، بما في ذلك إعداداته. شغّل هذا فقط إذا كنت تثق بالوكلاء الذين تشغّلهم.",
    modeLabel: "كيف تتم الموافقة على التحكم في Amble",
    modeAsk: "اسأل دائمًا",
    modeAskHint: "توافق على كل إجراء في Amble في كل مرة. تشمل الموافقة ذلك الإجراء وحده.",
    modeAllowed: "التطبيقات المسموح بها",
    modeAllowedHint:
      "يُتحكَّم في Amble دون سؤال ما دام Amble في قائمة التطبيقات المسموح بها. وإن لم يكن مدرجًا فعلى الوكيل أن يطلب الإذن كما مع أي تطبيق آخر.",
    safeguards:
      "ما دامت أي موافقة بانتظار ردك، لا يستطيع الوكلاء التصرف في Amble. وتُرفض الإعدادات التي توسّع هذا الوصول أثناء تصرف وكيل في Amble.",
    saveFailed:
      "تعذّر الحفظ. إذا كان وكيل يتصرف في Amble الآن، فاضغط إيقاف عليه وحاول مرة أخرى. يعرض المفتاح ما هو محفوظ.",
    confirmTitle: "السماح للوكلاء بالتحكم في Amble؟",
    confirmMessage:
      "سيتمكن وكيل من قراءة Amble نفسه وتشغيله، بما في ذلك إعداداته. وقد يغيّر وكيل تثق به أقل أشياء لم تقصدها. يمكنك إيقاف هذا في أي وقت.",
    confirmAction: "تشغيل",
    botsTitle: "السماح للروبوتات بالتحكم في Amble",
    botsHint: "تتبع الروبوتات الوضع نفسه الذي يتبعه الوكلاء: اسأل دائمًا أو التطبيقات المسموح بها.",
    botsNeedsMain: "شغّل «السماح للوكلاء بالتحكم في Amble» في الإعدادات > استخدام الحاسوب أولًا.",
    botsWarning: "يمكن توجيه الروبوت بالرسائل والبيانات التي يقرؤها.",
    botsInfoTitle: "قد يكون خطيرًا",
    botsInfo:
      "تعمل الروبوتات مباشرة مع اتصالاتك، لذا يمكن لأي شخص يستطيع أن يرسل إليك بريدًا إلكترونيًا أو بيانات أخرى استخدامها لتوجيه روبوت إلى التصرف داخل Amble. شغّل هذا فقط إذا كنت مرتاحًا لهذه المخاطرة.",
    botsInfoLabel: "حول السماح للروبوتات بالتحكم في Amble",
    botsConfirmTitle: "السماح للروبوتات بالتحكم في Amble؟",
  },
  es: {
    title: "Permitir que los agentes controlen Amble",
    hint: "Desactivado por defecto. Al activarlo, un agente puede leer y manejar la ventana de Amble como cualquier otra app.",
    warning:
      "Controlar Amble permite que un agente cambie Amble, incluidos sus ajustes. Actívalo solo si confías en los agentes que ejecutas.",
    modeLabel: "Cómo se aprueba el control de Amble",
    modeAsk: "Preguntar siempre",
    modeAskHint: "Apruebas cada acción en Amble, cada vez. Un Permitir cubre solo esa acción.",
    modeAllowed: "Apps permitidas",
    modeAllowedHint:
      "Amble se controla sin preguntar mientras Amble esté en la lista de apps permitidas. Si no figura, el agente debe pedirlo, como con cualquier otra app.",
    safeguards:
      "Mientras haya una aprobación esperando tu respuesta, los agentes no pueden actuar en Amble. Los ajustes que amplían esto se rechazan mientras un agente actúa en Amble.",
    saveFailed:
      "No se pudo guardar. Si un agente está actuando en Amble ahora, pulsa Detener en él y vuelve a intentarlo. El interruptor muestra lo guardado.",
    confirmTitle: "¿Permitir que los agentes controlen Amble?",
    confirmMessage:
      "Un agente podrá leer y manejar Amble, incluidos sus ajustes. Un agente en el que confíes menos podría cambiar cosas que no querías. Puedes desactivarlo en cualquier momento.",
    confirmAction: "Activar",
    botsTitle: "Permitir que los Bots controlen Amble",
    botsHint: "Los Bots siguen el mismo modo que los agentes: Preguntar siempre o Apps permitidas.",
    botsNeedsMain:
      "Activa primero «Permitir que los agentes controlen Amble» en Ajustes > Uso del ordenador.",
    botsWarning: "Un Bot puede ser dirigido por los mensajes y datos que lee.",
    botsInfoTitle: "Potencialmente peligroso",
    botsInfo:
      "Los Bots trabajan directamente con tus conexiones, así que cualquiera que pueda enviarte un correo u otros datos podría usarlos para dirigir a un Bot a actuar en Amble. Actívalo solo si aceptas ese riesgo.",
    botsInfoLabel: "Sobre permitir que los Bots controlen Amble",
    botsConfirmTitle: "¿Permitir que los Bots controlen Amble?",
  },
  fr: {
    title: "Laisser les agents contrôler Amble",
    hint: "Désactivé par défaut. Une fois activé, un agent peut lire et utiliser la fenêtre d’Amble comme n’importe quelle autre app.",
    warning:
      "Contrôler Amble permet à un agent de modifier Amble lui-même, y compris ses réglages. Activez-le seulement si vous faites confiance aux agents que vous lancez.",
    modeLabel: "Comment le contrôle d’Amble est approuvé",
    modeAsk: "Toujours demander",
    modeAskHint:
      "Vous approuvez chaque action dans Amble, à chaque fois. Un Autoriser ne couvre que cette action.",
    modeAllowed: "Apps autorisées",
    modeAllowedHint:
      "Amble est contrôlé sans demander tant qu’Amble figure dans la liste des apps autorisées. S’il n’y figure pas, l’agent doit demander, comme pour toute autre app.",
    safeguards:
      "Tant qu’une approbation attend votre réponse, les agents ne peuvent pas agir dans Amble. Les réglages qui élargissent cet accès sont refusés pendant qu’un agent agit dans Amble.",
    saveFailed:
      "Enregistrement impossible. Si un agent agit dans Amble en ce moment, appuyez sur Arrêter sur lui et réessayez. L’interrupteur montre ce qui est enregistré.",
    confirmTitle: "Laisser les agents contrôler Amble ?",
    confirmMessage:
      "Un agent pourra lire et utiliser Amble lui-même, y compris ses réglages. Un agent en qui vous avez moins confiance pourrait modifier des choses non voulues. Vous pouvez le désactiver à tout moment.",
    confirmAction: "Activer",
    botsTitle: "Laisser les Bots contrôler Amble",
    botsHint:
      "Les Bots suivent le même mode que les agents : Toujours demander ou Apps autorisées.",
    botsNeedsMain:
      "Activez d’abord « Laisser les agents contrôler Amble » dans Réglages > Utilisation de l’ordinateur.",
    botsWarning: "Un Bot peut être piloté par les messages et les données qu’il lit.",
    botsInfoTitle: "Potentiellement dangereux",
    botsInfo:
      "Les Bots travaillent directement avec vos connexions : toute personne pouvant vous envoyer un e-mail ou d’autres données pourrait s’en servir pour pousser un Bot à agir dans Amble. N’activez ceci que si vous acceptez ce risque.",
    botsInfoLabel: "À propos de laisser les Bots contrôler Amble",
    botsConfirmTitle: "Laisser les Bots contrôler Amble ?",
  },
  ja: {
    title: "エージェントによる Amble の操作を許可",
    hint: "既定ではオフです。オンにすると、エージェントは Amble のウィンドウを他のアプリと同じように読み取り、操作できます。",
    warning:
      "Amble を操作できると、エージェントは設定を含む Amble 自体を変更できます。実行するエージェントを信頼できる場合のみオンにしてください。",
    modeLabel: "Amble の操作を承認する方法",
    modeAsk: "毎回確認",
    modeAskHint: "Amble での操作は毎回あなたが承認します。許可はその1回の操作だけに有効です。",
    modeAllowed: "許可するアプリ",
    modeAllowedHint:
      "Amble が許可するアプリの一覧にある間は、確認なしで操作されます。一覧にない場合は、他のアプリと同様にエージェントが許可を求めます。",
    safeguards:
      "承認が返答待ちの間は、エージェントは Amble を操作できません。エージェントが Amble を操作している間は、この権限を広げる設定は拒否されます。",
    saveFailed:
      "保存できませんでした。エージェントが今 Amble を操作している場合は、そのエージェントで停止を押してからもう一度お試しください。スイッチは保存済みの状態を示しています。",
    confirmTitle: "エージェントによる Amble の操作を許可しますか?",
    confirmMessage:
      "エージェントは設定を含む Amble 自体を読み取り、操作できるようになります。信頼度の低いエージェントが意図しない変更を行う可能性があります。いつでもオフにできます。",
    confirmAction: "オンにする",
    botsTitle: "Bot による Amble の操作を許可",
    botsHint: "Bot もエージェントと同じモード(毎回確認または許可するアプリ)に従います。",
    botsNeedsMain:
      "先に「設定 > コンピュータの利用」で「エージェントによる Amble の操作を許可」をオンにしてください。",
    botsWarning: "Bot は読み取るメッセージやデータに誘導される可能性があります。",
    botsInfoTitle: "危険になる可能性があります",
    botsInfo:
      "Bot はあなたの接続先と直接やり取りするため、あなたにメールやその他のデータを送れる人なら誰でも、Bot を誘導して Amble 内で操作させられる可能性があります。このリスクを許容できる場合のみオンにしてください。",
    botsInfoLabel: "Bot による Amble の操作の許可について",
    botsConfirmTitle: "Bot による Amble の操作を許可しますか?",
  },
  ko: {
    title: "에이전트의 Amble 제어 허용",
    hint: "기본값은 꺼짐입니다. 켜면 에이전트가 다른 앱처럼 Amble 창을 읽고 조작할 수 있습니다.",
    warning:
      "Amble을 제어하면 에이전트가 설정을 포함해 Amble 자체를 바꿀 수 있습니다. 실행하는 에이전트를 신뢰할 때만 켜세요.",
    modeLabel: "Amble 제어를 승인하는 방식",
    modeAsk: "항상 묻기",
    modeAskHint: "Amble에서의 모든 작업을 매번 승인합니다. 허용은 해당 작업 한 번에만 적용됩니다.",
    modeAllowed: "허용된 앱",
    modeAllowedHint:
      "Amble이 허용된 앱 목록에 있는 동안은 묻지 않고 제어됩니다. 목록에 없으면 다른 앱처럼 에이전트가 허락을 요청해야 합니다.",
    safeguards:
      "승인이 답변을 기다리는 동안에는 에이전트가 Amble에서 작업할 수 없습니다. 에이전트가 Amble에서 작업 중일 때는 이 권한을 넓히는 설정이 거부됩니다.",
    saveFailed:
      "저장하지 못했습니다. 에이전트가 지금 Amble에서 작업 중이라면 해당 에이전트에서 중지를 누른 뒤 다시 시도하세요. 스위치는 저장된 상태를 보여줍니다.",
    confirmTitle: "에이전트의 Amble 제어를 허용할까요?",
    confirmMessage:
      "에이전트가 설정을 포함해 Amble 자체를 읽고 조작할 수 있게 됩니다. 덜 신뢰하는 에이전트가 의도하지 않은 것을 바꿀 수 있습니다. 언제든 끌 수 있습니다.",
    confirmAction: "켜기",
    botsTitle: "봇의 Amble 제어 허용",
    botsHint: "봇도 에이전트와 같은 모드(항상 묻기 또는 허용된 앱)를 따릅니다.",
    botsNeedsMain: "먼저 설정 > 컴퓨터 사용에서 “에이전트의 Amble 제어 허용”을 켜세요.",
    botsWarning: "봇은 읽는 메시지와 데이터에 의해 조종될 수 있습니다.",
    botsInfoTitle: "위험할 수 있음",
    botsInfo:
      "봇은 연결된 서비스와 직접 작업하므로, 이메일이나 다른 데이터를 보낼 수 있는 누구든 이를 이용해 봇이 Amble에서 행동하도록 유도할 수 있습니다. 이 위험을 감수할 수 있을 때만 켜세요.",
    botsInfoLabel: "봇의 Amble 제어 허용에 대하여",
    botsConfirmTitle: "봇의 Amble 제어를 허용할까요?",
  },
  "pt-BR": {
    title: "Permitir que agentes controlem o Amble",
    hint: "Desativado por padrão. Ativado, um agente pode ler e operar a janela do Amble como qualquer outro app.",
    warning:
      "Controlar o Amble permite que um agente altere o próprio Amble, inclusive suas configurações. Ative apenas se você confia nos agentes que executa.",
    modeLabel: "Como o controle do Amble é aprovado",
    modeAsk: "Sempre perguntar",
    modeAskHint:
      "Você aprova cada ação no Amble, todas as vezes. Um Permitir vale só para essa ação.",
    modeAllowed: "Apps permitidos",
    modeAllowedHint:
      "O Amble é controlado sem perguntar enquanto o Amble estiver na lista de apps permitidos. Se não estiver na lista, o agente precisa pedir, como com qualquer outro app.",
    safeguards:
      "Enquanto qualquer aprovação aguarda sua resposta, os agentes não podem agir no Amble. Configurações que ampliam esse acesso são recusadas enquanto um agente age no Amble.",
    saveFailed:
      "Não foi possível salvar. Se um agente está agindo no Amble agora, toque em Parar nele e tente de novo. A chave mostra o que está salvo.",
    confirmTitle: "Permitir que agentes controlem o Amble?",
    confirmMessage:
      "Um agente poderá ler e operar o próprio Amble, inclusive suas configurações. Um agente em quem você confia menos poderia mudar coisas que você não queria. Você pode desativar a qualquer momento.",
    confirmAction: "Ativar",
    botsTitle: "Permitir que Bots controlem o Amble",
    botsHint: "Os Bots seguem o mesmo modo dos agentes: Sempre perguntar ou Apps permitidos.",
    botsNeedsMain:
      "Ative primeiro “Permitir que agentes controlem o Amble” em Configurações > Uso do computador.",
    botsWarning: "Um Bot pode ser direcionado pelas mensagens e dados que lê.",
    botsInfoTitle: "Potencialmente perigoso",
    botsInfo:
      "Os Bots trabalham diretamente com suas conexões, então qualquer pessoa que possa enviar um e-mail ou outros dados a você pode usá-los para levar um Bot a agir no Amble. Ative apenas se aceitar esse risco.",
    botsInfoLabel: "Sobre permitir que Bots controlem o Amble",
    botsConfirmTitle: "Permitir que Bots controlem o Amble?",
  },
  ru: {
    title: "Разрешить агентам управлять Amble",
    hint: "По умолчанию выключено. Если включить, агент сможет читать окно Amble и работать в нём, как в любом другом приложении.",
    warning:
      "Управление Amble позволяет агенту менять сам Amble, включая его настройки. Включайте, только если доверяете запускаемым агентам.",
    modeLabel: "Как одобряется управление Amble",
    modeAsk: "Всегда спрашивать",
    modeAskHint:
      "Вы одобряете каждое действие в Amble каждый раз. Разрешение действует только на это действие.",
    modeAllowed: "Разрешённые приложения",
    modeAllowedHint:
      "Amble управляется без вопросов, пока Amble есть в списке разрешённых приложений. Если его нет в списке, агент должен спросить, как и для любого другого приложения.",
    safeguards:
      "Пока любое одобрение ждёт вашего ответа, агенты не могут действовать в Amble. Настройки, расширяющие этот доступ, отклоняются, пока агент действует в Amble.",
    saveFailed:
      "Не удалось сохранить. Если агент сейчас действует в Amble, нажмите у него «Стоп» и повторите. Переключатель показывает сохранённое.",
    confirmTitle: "Разрешить агентам управлять Amble?",
    confirmMessage:
      "Агент сможет читать сам Amble и работать в нём, включая настройки. Менее надёжный агент может изменить то, чего вы не хотели. Выключить можно в любой момент.",
    confirmAction: "Включить",
    botsTitle: "Разрешить ботам управлять Amble",
    botsHint:
      "Боты работают в том же режиме, что и агенты: «Всегда спрашивать» или «Разрешённые приложения».",
    botsNeedsMain:
      "Сначала включите «Разрешить агентам управлять Amble» в Настройки > Управление компьютером.",
    botsWarning: "Ботом можно управлять через сообщения и данные, которые он читает.",
    botsInfoTitle: "Потенциально опасно",
    botsInfo:
      "Боты работают напрямую с вашими подключениями, поэтому любой, кто может отправить вам письмо или другие данные, способен подтолкнуть бота к действиям в Amble. Включайте, только если готовы принять этот риск.",
    botsInfoLabel: "О разрешении ботам управлять Amble",
    botsConfirmTitle: "Разрешить ботам управлять Amble?",
  },
  uk: {
    title: "Дозволити агентам керувати Amble",
    hint: "За замовчуванням вимкнено. Якщо ввімкнути, агент зможе читати вікно Amble і працювати в ньому, як у будь-якому іншому застосунку.",
    warning:
      "Керування Amble дозволяє агенту змінювати сам Amble, зокрема його налаштування. Вмикайте, лише якщо довіряєте агентам, яких запускаєте.",
    modeLabel: "Як схвалюється керування Amble",
    modeAsk: "Завжди питати",
    modeAskHint: "Ви схвалюєте кожну дію в Amble щоразу. Дозвіл діє лише на цю одну дію.",
    modeAllowed: "Дозволені застосунки",
    modeAllowedHint:
      "Amble керується без запитань, доки Amble є в списку дозволених застосунків. Якщо його немає в списку, агент має попросити, як і для будь-якого іншого застосунку.",
    safeguards:
      "Доки будь-яке схвалення чекає на вашу відповідь, агенти не можуть діяти в Amble. Налаштування, що розширюють цей доступ, відхиляються, поки агент діє в Amble.",
    saveFailed:
      "Не вдалося зберегти. Якщо агент зараз діє в Amble, натисніть у нього «Зупинити» й повторіть. Перемикач показує збережене.",
    confirmTitle: "Дозволити агентам керувати Amble?",
    confirmMessage:
      "Агент зможе читати сам Amble і працювати в ньому, зокрема з налаштуваннями. Менш надійний агент може змінити те, чого ви не хотіли. Вимкнути можна будь-коли.",
    confirmAction: "Увімкнути",
    botsTitle: "Дозволити ботам керувати Amble",
    botsHint:
      "Боти працюють у тому самому режимі, що й агенти: «Завжди питати» або «Дозволені застосунки».",
    botsNeedsMain:
      "Спершу ввімкніть «Дозволити агентам керувати Amble» в Налаштування > Керування комп’ютером.",
    botsWarning: "Ботом можна керувати через повідомлення й дані, які він читає.",
    botsInfoTitle: "Потенційно небезпечно",
    botsInfo:
      "Боти працюють безпосередньо з вашими підключеннями, тож будь-хто, хто може надіслати вам лист чи інші дані, здатен підштовхнути бота до дій в Amble. Вмикайте, лише якщо готові прийняти цей ризик.",
    botsInfoLabel: "Про дозвіл ботам керувати Amble",
    botsConfirmTitle: "Дозволити ботам керувати Amble?",
  },
  "zh-CN": {
    title: "允许智能体控制 Amble",
    hint: "默认关闭。开启后,智能体可以像操作其他应用一样读取并操作 Amble 窗口。",
    warning:
      "控制 Amble 会让智能体修改 Amble 本身,包括它的设置。仅在你信任所运行的智能体时才开启。",
    modeLabel: "如何批准对 Amble 的控制",
    modeAsk: "始终询问",
    modeAskHint: "你每次都要批准在 Amble 中的每一个操作。一次允许只对该操作有效。",
    modeAllowed: "允许的应用",
    modeAllowedHint:
      "只要 Amble 在允许的应用列表中,就无需询问即可控制。如果不在列表中,智能体需要像对其他应用一样先请求。",
    safeguards:
      "只要有任何批准在等你回应,智能体就不能操作 Amble。智能体正在操作 Amble 时,会拒绝扩大此权限的设置。",
    saveFailed:
      "无法保存。如果智能体此刻正在操作 Amble,请在它上面点击停止后重试。开关显示的是已保存的状态。",
    confirmTitle: "允许智能体控制 Amble?",
    confirmMessage:
      "智能体将能够读取并操作 Amble 本身,包括它的设置。不太可信的智能体可能改动你不希望的内容。你可以随时关闭。",
    confirmAction: "开启",
    botsTitle: "允许机器人控制 Amble",
    botsHint: "机器人与智能体使用相同的模式:始终询问或允许的应用。",
    botsNeedsMain: "请先在 设置 > 电脑使用 中开启“允许智能体控制 Amble”。",
    botsWarning: "机器人可能被它读取的消息和数据所操纵。",
    botsInfoTitle: "可能有危险",
    botsInfo:
      "机器人直接与你的连接配合工作,因此任何能给你发邮件或其他数据的人,都可能借此诱导机器人在 Amble 中执行操作。只有在你能接受这一风险时才开启。",
    botsInfoLabel: "关于允许机器人控制 Amble",
    botsConfirmTitle: "允许机器人控制 Amble?",
  },
};
