import type { SupportedLocale } from "../locales";

const en = {
  menu: "Share chat",
  shareEntry: "Share",
  snapshotTitle: "Share a snapshot",
  snapshotHint: "Read-only copy you send as a code",
  inviteTitle: "Invite to this chat",
  inviteHint: "Live: people join in Amble and take part",
  chooserUnavailable:
    "Not available here: this chat can't be shared this way, or this computer needs an update.",
  title: "Share this chat",
  intro:
    "Let another chat on this computer read this one. It sees the messages and replies only, not tool output, files or attachments. Read-only, and it ends on its own.",
  lasts: "Lasts",
  minutes15: "15 minutes",
  hour1: "1 hour",
  hours4: "4 hours",
  create: "Create chat code",
  creating: "Creating code...",
  codeLabel: "Chat code",
  copyPrompt: "Copy prompt",
  copied: "Prompt copied",
  how: "Paste the prompt into the other chat. This code is shown once.",
  active: "Active codes",
  none: "No active codes.",
  detail: "Ends {{time}} · {{reads}} of {{max}} reads used",
  revoke: "Stop sharing",
  done: "Done",
  unavailable:
    "Chat sharing needs a newer version on this computer. Update it to share chats. (CHAT_SHARE_UNAVAILABLE)",
  limit:
    "This chat already has the most active codes. Stop sharing one first. (CHAT_SHARE_LIMIT)",
  failed:
    "Could not update sharing. Your chat is unchanged. (CHAT_SHARE_FAILED)",
  hostedLabel: "Also let my other computers read it",
  hostedDetail:
    "Uploads an encrypted copy to your account's service so a computer that isn't connected to this one can read it. Only the code opens it. The copy is a snapshot and is deleted when the code ends.",
  hostedBadge: "Other computers",
  signIn:
    "Sign in to your account to share with other computers. (CHAT_SHARE_SIGN_IN_REQUIRED)",
};

type Copy = typeof en;

export const chatShareResources: Record<SupportedLocale, Copy> = {
  en,
  ar: {
    menu: "مشاركة المحادثة",
    shareEntry: "مشاركة",
    snapshotTitle: "مشاركة لقطة",
    snapshotHint: "نسخة للقراءة فقط ترسلها على شكل رمز",
    inviteTitle: "دعوة إلى هذه المحادثة",
    inviteHint: "مباشر: ينضم الأشخاص في Amble ويشاركون",
    chooserUnavailable:
      "غير متاح هنا: لا يمكن مشاركة هذه المحادثة بهذه الطريقة، أو يحتاج هذا الكمبيوتر إلى تحديث.",
    title: "مشاركة هذه المحادثة",
    intro:
      "اسمح لمحادثة أخرى على هذا الكمبيوتر بقراءة هذه المحادثة. ترى الرسائل والردود فقط، دون مخرجات الأدوات أو الملفات أو المرفقات. للقراءة فقط وتنتهي تلقائيًا.",
    lasts: "المدة",
    minutes15: "15 دقيقة",
    hour1: "ساعة واحدة",
    hours4: "4 ساعات",
    create: "إنشاء رمز المحادثة",
    creating: "جارٍ إنشاء الرمز...",
    codeLabel: "رمز المحادثة",
    copyPrompt: "نسخ الطلب",
    copied: "تم نسخ الطلب",
    how: "الصق الطلب في المحادثة الأخرى. يظهر هذا الرمز مرة واحدة.",
    active: "الرموز النشطة",
    none: "لا توجد رموز نشطة.",
    detail: "تنتهي {{time}} · استُخدمت {{reads}} من {{max}} قراءات",
    revoke: "إيقاف المشاركة",
    done: "تم",
    unavailable:
      "تتطلب مشاركة المحادثة إصدارًا أحدث على هذا الكمبيوتر. حدّثه لمشاركة المحادثات. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "لدى هذه المحادثة أقصى عدد من الرموز النشطة. أوقف مشاركة أحدها أولًا. (CHAT_SHARE_LIMIT)",
    failed: "تعذر تحديث المشاركة. لم تتغير المحادثة. (CHAT_SHARE_FAILED)",
    hostedLabel: "السماح لأجهزتي الأخرى بقراءتها أيضًا",
    hostedDetail:
      "يرفع نسخة مشفّرة إلى خدمة حسابك ليتمكن كمبيوتر غير متصل بهذا الكمبيوتر من قراءتها. لا يفتحها إلا الرمز. النسخة لقطة وتُحذف عند انتهاء الرمز.",
    hostedBadge: "أجهزة أخرى",
    signIn:
      "سجّل الدخول إلى حسابك للمشاركة مع أجهزة أخرى. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  es: {
    menu: "Compartir chat",
    shareEntry: "Compartir",
    snapshotTitle: "Compartir una instantánea",
    snapshotHint: "Copia de solo lectura que envías como código",
    inviteTitle: "Invitar a este chat",
    inviteHint: "En vivo: se unen en Amble y participan",
    chooserUnavailable:
      "No disponible aquí: este chat no se puede compartir así, o este equipo necesita una actualización.",
    title: "Compartir este chat",
    intro:
      "Permite que otro chat de este equipo lea este. Solo ve los mensajes y las respuestas, no la salida de herramientas, archivos ni adjuntos. Es de solo lectura y termina solo.",
    lasts: "Dura",
    minutes15: "15 minutos",
    hour1: "1 hora",
    hours4: "4 horas",
    create: "Crear código de chat",
    creating: "Creando código...",
    codeLabel: "Código de chat",
    copyPrompt: "Copiar mensaje",
    copied: "Mensaje copiado",
    how: "Pega el mensaje en el otro chat. Este código se muestra una sola vez.",
    active: "Códigos activos",
    none: "No hay códigos activos.",
    detail: "Termina {{time}} · {{reads}} de {{max}} lecturas usadas",
    revoke: "Dejar de compartir",
    done: "Listo",
    unavailable:
      "Compartir chats requiere una versión más reciente en este equipo. Actualízalo para compartir. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Este chat ya tiene el máximo de códigos activos. Deja de compartir uno primero. (CHAT_SHARE_LIMIT)",
    failed:
      "No se pudo actualizar el uso compartido. Tu chat no cambió. (CHAT_SHARE_FAILED)",
    hostedLabel: "Permitir también que mis otros equipos lo lean",
    hostedDetail:
      "Sube una copia cifrada al servicio de tu cuenta para que un equipo no conectado a este pueda leerla. Solo el código la abre. La copia es una instantánea y se elimina cuando termina el código.",
    hostedBadge: "Otros equipos",
    signIn:
      "Inicia sesión en tu cuenta para compartir con otros equipos. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  fr: {
    menu: "Partager la discussion",
    shareEntry: "Partager",
    snapshotTitle: "Partager un instantané",
    snapshotHint: "Copie en lecture seule que vous envoyez sous forme de code",
    inviteTitle: "Inviter dans cette discussion",
    inviteHint: "En direct : on la rejoint dans Amble et on y participe",
    chooserUnavailable:
      "Indisponible ici : cette discussion ne peut pas être partagée ainsi, ou cet ordinateur doit être mis à jour.",
    title: "Partager cette discussion",
    intro:
      "Laissez une autre discussion sur cet ordinateur lire celle-ci. Elle voit uniquement les messages et les réponses, pas la sortie des outils, les fichiers ni les pièces jointes. Lecture seule, avec fin automatique.",
    lasts: "Durée",
    minutes15: "15 minutes",
    hour1: "1 heure",
    hours4: "4 heures",
    create: "Créer un code de discussion",
    creating: "Création du code...",
    codeLabel: "Code de discussion",
    copyPrompt: "Copier le message",
    copied: "Message copié",
    how: "Collez le message dans l'autre discussion. Ce code ne s'affiche qu'une fois.",
    active: "Codes actifs",
    none: "Aucun code actif.",
    detail: "Se termine {{time}} · {{reads}} lectures utilisées sur {{max}}",
    revoke: "Arrêter le partage",
    done: "Terminé",
    unavailable:
      "Le partage de discussion nécessite une version plus récente sur cet ordinateur. Mettez-le à jour pour partager. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Cette discussion a déjà le maximum de codes actifs. Arrêtez d'abord d'en partager un. (CHAT_SHARE_LIMIT)",
    failed:
      "Impossible de mettre à jour le partage. Votre discussion n'a pas changé. (CHAT_SHARE_FAILED)",
    hostedLabel: "Laisser aussi mes autres ordinateurs la lire",
    hostedDetail:
      "Envoie une copie chiffrée au service de votre compte pour qu'un ordinateur non connecté à celui-ci puisse la lire. Seul le code l'ouvre. La copie est un instantané et est supprimée à la fin du code.",
    hostedBadge: "Autres ordinateurs",
    signIn:
      "Connectez-vous à votre compte pour partager avec d'autres ordinateurs. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  ja: {
    menu: "チャットを共有",
    shareEntry: "共有",
    snapshotTitle: "スナップショットを共有",
    snapshotHint: "コードで送る読み取り専用のコピー",
    inviteTitle: "このチャットに招待",
    inviteHint: "ライブ：Ambleで参加して一緒に使えます",
    chooserUnavailable:
      "ここでは利用できません。このチャットはこの方法で共有できないか、このコンピューターの更新が必要です。",
    title: "このチャットを共有",
    intro:
      "このコンピュータ上の別のチャットに、このチャットを読ませます。見えるのはメッセージと返信だけで、ツールの出力、ファイル、添付は含まれません。読み取り専用で、自動的に終了します。",
    lasts: "有効期間",
    minutes15: "15分",
    hour1: "1時間",
    hours4: "4時間",
    create: "チャットコードを作成",
    creating: "コードを作成中...",
    codeLabel: "チャットコード",
    copyPrompt: "プロンプトをコピー",
    copied: "プロンプトをコピーしました",
    how: "プロンプトを別のチャットに貼り付けてください。このコードは一度だけ表示されます。",
    active: "有効なコード",
    none: "有効なコードはありません。",
    detail: "{{time}} に終了 · 読み取り {{reads}}/{{max}} 回使用",
    revoke: "共有を停止",
    done: "完了",
    unavailable:
      "チャットの共有には、このコンピュータのより新しいバージョンが必要です。更新してください。(CHAT_SHARE_UNAVAILABLE)",
    limit:
      "このチャットの有効なコードは上限に達しています。先に1つ共有を停止してください。(CHAT_SHARE_LIMIT)",
    failed:
      "共有を更新できませんでした。チャットは変更されていません。(CHAT_SHARE_FAILED)",
    hostedLabel: "他のコンピュータからも読めるようにする",
    hostedDetail:
      "暗号化したコピーをアカウントのサービスにアップロードし、このコンピュータと接続していないコンピュータでも読めるようにします。開けるのはコードだけです。コピーはスナップショットで、コードの終了時に削除されます。",
    hostedBadge: "他のコンピュータ",
    signIn:
      "他のコンピュータと共有するにはアカウントにサインインしてください。(CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  ko: {
    menu: "채팅 공유",
    shareEntry: "공유",
    snapshotTitle: "스냅샷 공유",
    snapshotHint: "코드로 보내는 읽기 전용 사본",
    inviteTitle: "이 채팅에 초대",
    inviteHint: "실시간: Amble에서 참여해 함께 대화합니다",
    chooserUnavailable:
      "여기서는 사용할 수 없습니다. 이 채팅은 이 방식으로 공유할 수 없거나 이 컴퓨터를 업데이트해야 합니다.",
    title: "이 채팅 공유",
    intro:
      "이 컴퓨터의 다른 채팅이 이 채팅을 읽도록 허용합니다. 메시지와 답변만 보이며 도구 출력, 파일, 첨부 파일은 포함되지 않습니다. 읽기 전용이며 자동으로 종료됩니다.",
    lasts: "유효 시간",
    minutes15: "15분",
    hour1: "1시간",
    hours4: "4시간",
    create: "채팅 코드 만들기",
    creating: "코드 만드는 중...",
    codeLabel: "채팅 코드",
    copyPrompt: "프롬프트 복사",
    copied: "프롬프트를 복사했습니다",
    how: "프롬프트를 다른 채팅에 붙여넣으세요. 이 코드는 한 번만 표시됩니다.",
    active: "활성 코드",
    none: "활성 코드가 없습니다.",
    detail: "{{time}}에 종료 · 읽기 {{reads}}/{{max}}회 사용",
    revoke: "공유 중지",
    done: "완료",
    unavailable:
      "채팅 공유에는 이 컴퓨터의 더 최신 버전이 필요합니다. 업데이트한 뒤 공유하세요. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "이 채팅의 활성 코드가 최대치입니다. 먼저 하나의 공유를 중지하세요. (CHAT_SHARE_LIMIT)",
    failed:
      "공유를 업데이트할 수 없습니다. 채팅은 변경되지 않았습니다. (CHAT_SHARE_FAILED)",
    hostedLabel: "내 다른 컴퓨터에서도 읽을 수 있게 하기",
    hostedDetail:
      "암호화된 사본을 계정 서비스에 업로드하여 이 컴퓨터와 연결되지 않은 컴퓨터도 읽을 수 있게 합니다. 코드로만 열 수 있습니다. 사본은 스냅샷이며 코드가 끝나면 삭제됩니다.",
    hostedBadge: "다른 컴퓨터",
    signIn:
      "다른 컴퓨터와 공유하려면 계정에 로그인하세요. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  "pt-BR": {
    menu: "Compartilhar chat",
    shareEntry: "Compartilhar",
    snapshotTitle: "Compartilhar um instantâneo",
    snapshotHint: "Cópia somente leitura que você envia como código",
    inviteTitle: "Convidar para este chat",
    inviteHint: "Ao vivo: entram pelo Amble e participam",
    chooserUnavailable:
      "Indisponível aqui: este chat não pode ser compartilhado assim, ou este computador precisa de atualização.",
    title: "Compartilhar este chat",
    intro:
      "Permita que outro chat neste computador leia este. Ele vê apenas as mensagens e as respostas, não a saída de ferramentas, arquivos nem anexos. Somente leitura e termina sozinho.",
    lasts: "Duração",
    minutes15: "15 minutos",
    hour1: "1 hora",
    hours4: "4 horas",
    create: "Criar código do chat",
    creating: "Criando código...",
    codeLabel: "Código do chat",
    copyPrompt: "Copiar prompt",
    copied: "Prompt copiado",
    how: "Cole o prompt no outro chat. Este código aparece apenas uma vez.",
    active: "Códigos ativos",
    none: "Nenhum código ativo.",
    detail: "Termina {{time}} · {{reads}} de {{max}} leituras usadas",
    revoke: "Parar de compartilhar",
    done: "Concluído",
    unavailable:
      "Compartilhar chats exige uma versão mais recente neste computador. Atualize para compartilhar. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Este chat já tem o máximo de códigos ativos. Pare de compartilhar um primeiro. (CHAT_SHARE_LIMIT)",
    failed:
      "Não foi possível atualizar o compartilhamento. Seu chat não mudou. (CHAT_SHARE_FAILED)",
    hostedLabel: "Permitir também que meus outros computadores leiam",
    hostedDetail:
      "Envia uma cópia criptografada ao serviço da sua conta para que um computador não conectado a este possa lê-la. Só o código a abre. A cópia é um instantâneo e é excluída quando o código termina.",
    hostedBadge: "Outros computadores",
    signIn:
      "Entre na sua conta para compartilhar com outros computadores. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  ru: {
    menu: "Поделиться чатом",
    shareEntry: "Поделиться",
    snapshotTitle: "Поделиться снимком",
    snapshotHint: "Копия только для чтения, которую вы отправляете кодом",
    inviteTitle: "Пригласить в этот чат",
    inviteHint: "В реальном времени: подключаются через Amble и участвуют",
    chooserUnavailable:
      "Здесь недоступно: этим способом чат поделить нельзя, либо этому компьютеру нужно обновление.",
    title: "Поделиться этим чатом",
    intro:
      "Позвольте другому чату на этом компьютере прочитать этот. Он увидит только сообщения и ответы, без вывода инструментов, файлов и вложений. Только чтение, завершается автоматически.",
    lasts: "Срок действия",
    minutes15: "15 минут",
    hour1: "1 час",
    hours4: "4 часа",
    create: "Создать код чата",
    creating: "Создание кода...",
    codeLabel: "Код чата",
    copyPrompt: "Копировать запрос",
    copied: "Запрос скопирован",
    how: "Вставьте запрос в другой чат. Этот код показывается один раз.",
    active: "Активные коды",
    none: "Нет активных кодов.",
    detail: "Заканчивается {{time}} · использовано {{reads}} из {{max}} чтений",
    revoke: "Прекратить доступ",
    done: "Готово",
    unavailable:
      "Для обмена чатами нужна более новая версия на этом компьютере. Обновите её. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "У этого чата уже максимум активных кодов. Сначала прекратите доступ по одному. (CHAT_SHARE_LIMIT)",
    failed: "Не удалось изменить доступ. Чат не изменён. (CHAT_SHARE_FAILED)",
    hostedLabel: "Разрешить читать и другим моим компьютерам",
    hostedDetail:
      "Загружает зашифрованную копию в сервис вашей учётной записи, чтобы её мог прочитать компьютер, не подключённый к этому. Открыть её можно только кодом. Копия — это снимок, она удаляется, когда код перестаёт действовать.",
    hostedBadge: "Другие компьютеры",
    signIn:
      "Войдите в учётную запись, чтобы делиться с другими компьютерами. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  uk: {
    menu: "Поділитися чатом",
    shareEntry: "Поділитися",
    snapshotTitle: "Поділитися знімком",
    snapshotHint: "Копія лише для читання, яку ви надсилаєте кодом",
    inviteTitle: "Запросити до цього чату",
    inviteHint: "Наживо: приєднуються через Amble і беруть участь",
    chooserUnavailable:
      "Тут недоступно: цим способом чат поділити не можна, або цьому комп'ютеру потрібне оновлення.",
    title: "Поділитися цим чатом",
    intro:
      "Дозвольте іншому чату на цьому комп'ютері прочитати цей. Він бачить лише повідомлення та відповіді, без виводу інструментів, файлів і вкладень. Лише читання, завершується автоматично.",
    lasts: "Термін дії",
    minutes15: "15 хвилин",
    hour1: "1 година",
    hours4: "4 години",
    create: "Створити код чату",
    creating: "Створення коду...",
    codeLabel: "Код чату",
    copyPrompt: "Копіювати запит",
    copied: "Запит скопійовано",
    how: "Вставте запит в інший чат. Цей код показується один раз.",
    active: "Активні коди",
    none: "Немає активних кодів.",
    detail: "Закінчується {{time}} · використано {{reads}} з {{max}} читань",
    revoke: "Припинити доступ",
    done: "Готово",
    unavailable:
      "Для спільного доступу до чатів потрібна новіша версія на цьому комп'ютері. Оновіть її. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "У цього чату вже максимум активних кодів. Спершу припиніть доступ за одним. (CHAT_SHARE_LIMIT)",
    failed: "Не вдалося змінити доступ. Чат не змінено. (CHAT_SHARE_FAILED)",
    hostedLabel: "Дозволити читати й іншим моїм комп'ютерам",
    hostedDetail:
      "Завантажує зашифровану копію в сервіс вашого облікового запису, щоб її міг прочитати комп'ютер, не підключений до цього. Відкрити її можна лише кодом. Копія — це знімок, вона видаляється, коли код перестає діяти.",
    hostedBadge: "Інші комп'ютери",
    signIn:
      "Увійдіть в обліковий запис, щоб ділитися з іншими комп'ютерами. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  "zh-CN": {
    menu: "共享聊天",
    shareEntry: "共享",
    snapshotTitle: "共享快照",
    snapshotHint: "以代码发送的只读副本",
    inviteTitle: "邀请加入此聊天",
    inviteHint: "实时：对方在 Amble 中加入并参与",
    chooserUnavailable:
      "此处不可用：此聊天无法以这种方式共享，或这台电脑需要更新。",
    title: "共享此聊天",
    intro:
      "允许此电脑上的另一个聊天读取本聊天。对方只能看到消息和回复，看不到工具输出、文件或附件。只读，并会自动结束。",
    lasts: "有效期",
    minutes15: "15 分钟",
    hour1: "1 小时",
    hours4: "4 小时",
    create: "创建聊天代码",
    creating: "正在创建代码...",
    codeLabel: "聊天代码",
    copyPrompt: "复制提示",
    copied: "已复制提示",
    how: "将提示粘贴到另一个聊天中。此代码只显示一次。",
    active: "有效代码",
    none: "没有有效代码。",
    detail: "{{time}} 结束 · 已使用 {{reads}}/{{max}} 次读取",
    revoke: "停止共享",
    done: "完成",
    unavailable:
      "共享聊天需要此电脑上更新的版本。请先更新。(CHAT_SHARE_UNAVAILABLE)",
    limit: "此聊天的有效代码已达上限。请先停止共享其中一个。(CHAT_SHARE_LIMIT)",
    failed: "无法更新共享。你的聊天未更改。(CHAT_SHARE_FAILED)",
    hostedLabel: "同时允许我的其他电脑读取",
    hostedDetail:
      "将加密副本上传到你账户的服务，使未与此电脑连接的电脑也能读取。只有代码能打开它。副本是快照，代码结束时会被删除。",
    hostedBadge: "其他电脑",
    signIn: "登录账户后才能与其他电脑共享。(CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  de: {
    menu: "Chat teilen",
    shareEntry: "Teilen",
    snapshotTitle: "Teilen Sie einen Schnappschuss",
    snapshotHint: "Schreibgeschützte Kopie, die Sie als Code senden",
    inviteTitle: "Zu diesem Chat einladen",
    inviteHint: "Live: Menschen machen mit Amble und machen mit",
    chooserUnavailable:
      "Hier nicht verfügbar: Dieser Chat kann auf diese Weise nicht geteilt werden oder dieser Computer benötigt ein Update.",
    title: "Teilen Sie diesen Chat",
    intro:
      "Lassen Sie einen anderen Chat auf diesem Computer diesen lesen. Es sieht nur die Nachrichten und Antworten, nicht die Tool-Ausgabe, Dateien oder Anhänge. Schreibgeschützt und endet von selbst.",
    lasts: "Hält",
    minutes15: "15 Minuten",
    hour1: "1 Stunde",
    hours4: "4 Stunden",
    create: "Chat-Code erstellen",
    creating: "Code erstellen...",
    codeLabel: "Chat-Code",
    copyPrompt: "Prompt kopieren",
    copied: "Prompt kopiert",
    how: "Fügen Sie die Eingabeaufforderung in den anderen Chat ein. Dieser Code wird einmal angezeigt.",
    active: "Aktive Codes",
    none: "Keine aktiven Codes.",
    detail: "Endet {{time}} · {{reads}} von {{max}} verwendeten Lesevorgängen",
    revoke: "Hören Sie auf zu teilen",
    done: "Fertig",
    unavailable:
      "Für die Chatfreigabe ist eine neuere Version auf diesem Computer erforderlich. Aktualisieren Sie es, um Chats zu teilen. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Dieser Chat hat bereits die aktivsten Codes. Hören Sie zuerst auf, eines zu teilen. (CHAT_SHARE_LIMIT)",
    failed:
      "Die Freigabe konnte nicht aktualisiert werden. Ihr Chat bleibt unverändert. (CHAT_SHARE_FAILED)",
    hostedLabel: "Lassen Sie es auch von meinen anderen Computern lesen",
    hostedDetail:
      "Lädt eine verschlüsselte Kopie in den Dienst Ihres Kontos hoch, damit ein Computer, der nicht mit diesem verbunden ist, sie lesen kann. Nur der Code öffnet es. Die Kopie ist ein Snapshot und wird gelöscht, wenn der Code endet.",
    hostedBadge: "Andere Computer",
    signIn:
      "Melden Sie sich bei Ihrem Konto an, um es mit anderen Computern zu teilen. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  id: {
    menu: "Bagikan obrolan",
    shareEntry: "Bagikan",
    snapshotTitle: "Bagikan cuplikan",
    snapshotHint: "Salinan hanya-baca yang Anda kirim sebagai kode",
    inviteTitle: "Undang ke obrolan ini",
    inviteHint: "Langsung: orang-orang bergabung dalam Amble dan ambil bagian",
    chooserUnavailable:
      "Tidak tersedia di sini: obrolan ini tidak dapat dibagikan dengan cara ini, atau komputer ini memerlukan pembaruan.",
    title: "Bagikan obrolan ini",
    intro:
      "Biarkan obrolan lain di komputer ini membaca yang ini. Ia melihat pesan dan balasan saja, bukan keluaran alat, file, atau lampiran. Hanya baca, dan berakhir dengan sendirinya.",
    lasts: "Berlangsung",
    minutes15: "15 menit",
    hour1: "1 jam",
    hours4: "4 jam",
    create: "Buat kode obrolan",
    creating: "Membuat kode...",
    codeLabel: "Kode obrolan",
    copyPrompt: "Salin Prompt",
    copied: "Prompt disalin",
    how: "Tempel perintah tersebut ke obrolan lain. Kode ini ditampilkan satu kali.",
    active: "Kode aktif",
    none: "Tidak ada kode aktif.",
    detail: "Berakhir {{time}} · {{reads}} dari {{max}} bacaan yang digunakan",
    revoke: "Berhenti berbagi",
    done: "Selesai",
    unavailable:
      "Berbagi obrolan memerlukan versi yang lebih baru di komputer ini. Perbarui untuk berbagi obrolan. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Obrolan ini sudah memiliki kode paling aktif. Berhenti membagikannya dulu. (CHAT_SHARE_LIMIT)",
    failed:
      "Tidak dapat memperbarui berbagi. Obrolan Anda tidak berubah. (CHAT_SHARE_FAILED)",
    hostedLabel: "Biarkan juga komputer saya yang lain membacanya",
    hostedDetail:
      "Mengunggah salinan terenkripsi ke layanan akun Anda sehingga komputer yang tidak tersambung ke layanan ini dapat membacanya. Hanya kode yang membukanya. Salinannya adalah cuplikan dan dihapus ketika kode berakhir.",
    hostedBadge: "Komputer lain",
    signIn:
      "Masuk ke akun Anda untuk berbagi dengan komputer lain. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  it: {
    menu: "Condividi chat",
    shareEntry: "Condividi",
    snapshotTitle: "Condividi un'istantanea",
    snapshotHint: "Copia di sola lettura inviata come codice",
    inviteTitle: "Invita a questa chat",
    inviteHint: "Dal vivo: le persone si uniscono a Amble e prendono parte",
    chooserUnavailable:
      "Non disponibile qui: questa chat non può essere condivisa in questo modo o questo computer necessita di un aggiornamento.",
    title: "Condividi questa chat",
    intro:
      "Lascia che un'altra chat su questo computer legga questo. Vede solo i messaggi e le risposte, non l'output dello strumento, i file o gli allegati. Di sola lettura e termina da solo.",
    lasts: "Dura",
    minutes15: "15 minuti",
    hour1: "1 ora",
    hours4: "4 ore",
    create: "Crea codice chat",
    creating: "Creazione del codice...",
    codeLabel: "Codice chat",
    copyPrompt: "Copia prompt",
    copied: "Richiesta copiata",
    how: "Incolla il messaggio nell'altra chat. Questo codice viene mostrato una volta.",
    active: "Codici attivi",
    none: "Nessun codice attivo.",
    detail: "Termina {{time}} · {{reads}} di {{max}} letture utilizzate",
    revoke: "Smetti di condividere",
    done: "Fatto",
    unavailable:
      "Per la condivisione della chat è necessaria una versione più recente su questo computer. Aggiornalo per condividere le chat. (CHAT_SHARE_UNAVAILABLE DISPONIBILE)",
    limit:
      "Questa chat ha già i codici più attivi. Prima smetti di condividerne uno. (CHAT_SHARE_LIMIT)",
    failed:
      "Impossibile aggiornare la condivisione. La tua chat è rimasta invariata. (CHAT_SHARE_FAILED)",
    hostedLabel: "Lascia che lo leggano anche gli altri miei computer",
    hostedDetail:
      "Carica una copia crittografata sul servizio del tuo account in modo che un computer non connesso a questo possa leggerla. Solo il codice lo apre. La copia è un'istantanea e viene eliminata al termine del codice.",
    hostedBadge: "Altri computer",
    signIn:
      "Accedi al tuo account per condividere con altri computer. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  pl: {
    menu: "Udostępnij czat",
    shareEntry: "Udostępniaj",
    snapshotTitle: "Udostępnij migawkę",
    snapshotHint: "Kopia tylko do odczytu, którą wysyłasz jako kod",
    inviteTitle: "Zaproś do tego czatu",
    inviteHint: "Na żywo: ludzie przyłączają się Amble i biorą udział",
    chooserUnavailable:
      "Niedostępne tutaj: tego czatu nie można udostępniać w ten sposób lub ten komputer wymaga aktualizacji.",
    title: "Udostępnij ten czat",
    intro:
      "Niech inny czat na tym komputerze przeczyta ten. Widzi tylko wiadomości i odpowiedzi, a nie dane wyjściowe narzędzia, pliki czy załączniki. Tylko do odczytu i kończy się samoistnie.",
    lasts: "Trwa",
    minutes15: "15 minut",
    hour1: "1 godzina",
    hours4: "4 godziny",
    create: "Utwórz kod czatu",
    creating: "Tworzenie kodu...",
    codeLabel: "Kod czatu",
    copyPrompt: "Kopiuj prompt",
    copied: "Monit skopiowany",
    how: "Wklej monit do drugiego czatu. Ten kod jest wyświetlany raz.",
    active: "Aktywne kody",
    none: "Brak aktywnych kodów.",
    detail: "Kończy się {{time}} · {{reads}} z {{max}} wykorzystanych odczytów",
    revoke: "Przestań się dzielić",
    done: "Gotowe",
    unavailable:
      "Udostępnianie czatu wymaga nowszej wersji na tym komputerze. Zaktualizuj go, aby udostępniać czaty. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Na tym czacie jest już najwięcej aktywnych kodów. Najpierw przestań udostępniać jeden. (CHAT_SHARE_LIMIT)",
    failed:
      "Nie udało się zaktualizować udostępniania. Twój czat pozostaje niezmieniony. (CHAT_SHARE_FAILED)",
    hostedLabel: "Niech też przeczytają to inne moje komputery",
    hostedDetail:
      "Przesyła zaszyfrowaną kopię do usługi Twojego konta, aby komputer, który nie jest z nią połączony, mógł ją odczytać. Otwiera go tylko kod. Kopia jest migawką i jest usuwana po zakończeniu kodu.",
    hostedBadge: "Inne komputery",
    signIn:
      "Zaloguj się na swoje konto, aby udostępnić innym komputerom. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  tr: {
    menu: "Sohbeti paylaş",
    shareEntry: "Paylaş",
    snapshotTitle: "Anlık görüntü paylaşın",
    snapshotHint: "Kod olarak gönderdiğiniz salt okunur kopya",
    inviteTitle: "Bu sohbete davet et",
    inviteHint: "Canlı: insanlar Amble'e katılıyor ve katılıyor",
    chooserUnavailable:
      "Burada mevcut değil: Bu sohbet bu şekilde paylaşılamaz veya bu bilgisayarın güncellenmesi gerekiyor.",
    title: "Bu sohbeti paylaş",
    intro:
      "Bu bilgisayardaki başka bir sohbetin bunu okumasına izin verin. Araç çıktısını, dosyaları veya ekleri değil, yalnızca mesajları ve yanıtları görür. Salt okunurdur ve kendi kendine sona erer.",
    lasts: "sürer",
    minutes15: "15 dakika",
    hour1: "1 saat",
    hours4: "4 saat",
    create: "Sohbet kodu oluştur",
    creating: "Kod oluşturuluyor...",
    codeLabel: "Sohbet kodu",
    copyPrompt: "İstemi Kopyala",
    copied: "İstem kopyalandı",
    how: "İstemi diğer sohbete yapıştırın. Bu kod bir kez gösterilir.",
    active: "Aktif kodlar",
    none: "Aktif kod yok.",
    detail: "Kullanılan {{time}} · {{reads}} / {{max}} okumanın sonu",
    revoke: "Paylaşımı durdur",
    done: "Bitti",
    unavailable:
      "Bu bilgisayarda sohbet paylaşımının daha yeni bir sürüme ihtiyacı var. Sohbetleri paylaşmak için güncelleyin. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Bu sohbet zaten en aktif kodlara sahip. Önce bir tanesini paylaşmayı bırakın. (CHAT_SHARE_LIMIT)",
    failed:
      "Paylaşım güncellenemedi. Sohbetiniz değişmedi. (CHAT_SHARE_FAILED)",
    hostedLabel: "Ayrıca diğer bilgisayarlarımın da okumasına izin ver",
    hostedDetail:
      "Hesabınızın hizmetine şifrelenmiş bir kopya yükler, böylece buna bağlı olmayan bir bilgisayar bunu okuyabilir. Yalnızca kod onu açar. Kopya bir anlık görüntüdür ve kod sona erdiğinde silinir.",
    hostedBadge: "Diğer bilgisayarlar",
    signIn:
      "Diğer bilgisayarlarla paylaşmak için hesabınızda oturum açın. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  "zh-TW": {
    menu: "分享聊天",
    shareEntry: "分享",
    snapshotTitle: "分享快照",
    snapshotHint: "您作為代碼發送的唯讀副本",
    inviteTitle: "邀請加入此聊天",
    inviteHint: "直播：人們加入 Amble 並參與",
    chooserUnavailable:
      "這裡不可用：無法以這種方式共享此聊天，或此電腦需要更新。",
    title: "分享此聊天記錄",
    intro:
      "讓這台電腦上的另一位聊天者閱讀此內容。它只能看到訊息和回复，不能看到工具輸出、文件或附件。只讀，並且它會自行結束。",
    lasts: "持續",
    minutes15: "15分鐘",
    hour1: "1小時",
    hours4: "4小時",
    create: "建立聊天程式碼",
    creating: "建立代碼...",
    codeLabel: "聊天碼",
    copyPrompt: "拷貝提示詞",
    copied: "提示已複製",
    how: "將提示貼到其他聊天中。此代碼僅顯示一次。",
    active: "活動代碼",
    none: "沒有有效代碼。",
    detail: "結束 {{time}} · 使用 {{max}} 個讀數的 {{reads}}",
    revoke: "停止分享",
    done: "完成",
    unavailable:
      "聊天共享需要此電腦上的較新版本。更新它以共享聊天。 (CHAT_SHARE_UNAVAILABLE)",
    limit: "該聊天室已經擁有最活躍的程式碼。先別再分享了。 (CHAT_SHARE_LIMIT)",
    failed:
      "無法更新共享。您的聊天內容沒有改變。 (聊天_分享_失敗) (CHAT_SHARE_FAILED)",
    hostedLabel: "也讓我的其他電腦讀取它",
    hostedDetail:
      "將加密副本上傳到您帳戶的服務，以便未連接到該帳戶的電腦可以讀取它。只有代碼才能打開它。該副本是快照，並在程式碼結束時被刪除。",
    hostedBadge: "其他電腦",
    signIn: "登入您的帳戶以與其他電腦共用。 （CHAT_SHARE_SIGN_IN_REQUIRED）",
  },
};
