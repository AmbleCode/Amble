/** Reading and asking about documents: image blocking, find, quotes and open documents. */
export const documentToolsResources = {
  en: {
    remoteImages: {
      notice: "Web images blocked: {{count}}",
      load: "Load images",
      loadLabel: "Load the blocked web images in this document",
      blockedLabel: "Remote image blocked",
    },
    quoteAsk: {
      action: "Quote and ask",
      actionLabel: "Ask about the selected passage in a new chat",
      busy: "Starting chat…",
      note: "Sends only the selected passage and this file's path to a new chat when you press the button. Nothing else from the document is shared.",
      noModel: "No model is available for a new chat. Open a chat in this workspace first.",
      disconnected: "Not connected to the host. Try again when it is back.",
      failed: "Could not start the chat. Try again.",
    },
    openDocuments: {
      all: "All {{count}}",
      label: "Open documents: {{count}}",
    },
  },
  ar: {
    remoteImages: {
      notice: "صور الويب المحظورة: {{count}}",
      load: "تحميل الصور",
      loadLabel: "تحميل صور الويب المحظورة في هذا المستند",
      blockedLabel: "صورة بعيدة محظورة",
    },
    quoteAsk: {
      action: "اقتباس وسؤال",
      actionLabel: "اسأل عن المقطع المحدد في دردشة جديدة",
      busy: "جارٍ بدء الدردشة…",
      note: "يرسل المقطع المحدد ومسار هذا الملف فقط إلى دردشة جديدة عند الضغط على الزر. لا تتم مشاركة أي شيء آخر من المستند.",
      noModel: "لا يتوفر نموذج لدردشة جديدة. افتح دردشة في مساحة العمل هذه أولاً.",
      disconnected: "غير متصل بالمضيف. حاول مرة أخرى عند عودته.",
      failed: "تعذر بدء الدردشة. حاول مرة أخرى.",
    },
    openDocuments: {
      all: "الكل {{count}}",
      label: "المستندات المفتوحة: {{count}}",
    },
  },
  es: {
    remoteImages: {
      notice: "Imágenes web bloqueadas: {{count}}",
      load: "Cargar imágenes",
      loadLabel: "Cargar las imágenes web bloqueadas de este documento",
      blockedLabel: "Imagen remota bloqueada",
    },
    quoteAsk: {
      action: "Citar y preguntar",
      actionLabel: "Preguntar sobre el pasaje seleccionado en un chat nuevo",
      busy: "Iniciando el chat…",
      note: "Al pulsar el botón, solo se envían el pasaje seleccionado y la ruta de este archivo a un chat nuevo. No se comparte nada más del documento.",
      noModel:
        "No hay ningún modelo disponible para un chat nuevo. Abre antes un chat en este espacio de trabajo.",
      disconnected: "Sin conexión con el host. Inténtalo de nuevo cuando vuelva.",
      failed: "No se pudo iniciar el chat. Inténtalo de nuevo.",
    },
    openDocuments: {
      all: "Todos {{count}}",
      label: "Documentos abiertos: {{count}}",
    },
  },
  fr: {
    remoteImages: {
      notice: "Images web bloquées : {{count}}",
      load: "Charger les images",
      loadLabel: "Charger les images web bloquées de ce document",
      blockedLabel: "Image distante bloquée",
    },
    quoteAsk: {
      action: "Citer et demander",
      actionLabel: "Poser une question sur le passage sélectionné dans une nouvelle discussion",
      busy: "Démarrage de la discussion…",
      note: "Seuls le passage sélectionné et le chemin de ce fichier sont envoyés à une nouvelle discussion quand vous appuyez sur le bouton. Rien d'autre du document n'est partagé.",
      noModel:
        "Aucun modèle n'est disponible pour une nouvelle discussion. Ouvrez d'abord une discussion dans cet espace de travail.",
      disconnected: "Non connecté à l'hôte. Réessayez à son retour.",
      failed: "Impossible de démarrer la discussion. Réessayez.",
    },
    openDocuments: {
      all: "Tous {{count}}",
      label: "Documents ouverts : {{count}}",
    },
  },
  ja: {
    remoteImages: {
      notice: "ブロックした Web 画像: {{count}}",
      load: "画像を読み込む",
      loadLabel: "このドキュメントでブロックした Web 画像を読み込む",
      blockedLabel: "リモート画像をブロックしました",
    },
    quoteAsk: {
      action: "引用して質問",
      actionLabel: "選択した箇所について新しいチャットで質問する",
      busy: "チャットを開始しています…",
      note: "ボタンを押すと、選択した箇所とこのファイルのパスだけが新しいチャットに送られます。ドキュメントのそれ以外の内容は共有されません。",
      noModel:
        "新しいチャットで使えるモデルがありません。先にこのワークスペースでチャットを開いてください。",
      disconnected: "ホストに接続されていません。復旧後にもう一度お試しください。",
      failed: "チャットを開始できませんでした。もう一度お試しください。",
    },
    openDocuments: {
      all: "すべて {{count}}",
      label: "開いているドキュメント: {{count}}",
    },
  },
  ko: {
    remoteImages: {
      notice: "차단된 웹 이미지: {{count}}",
      load: "이미지 불러오기",
      loadLabel: "이 문서에서 차단된 웹 이미지 불러오기",
      blockedLabel: "원격 이미지 차단됨",
    },
    quoteAsk: {
      action: "인용하고 질문하기",
      actionLabel: "선택한 구절에 대해 새 채팅에서 질문하기",
      busy: "채팅을 시작하는 중…",
      note: "버튼을 누르면 선택한 구절과 이 파일의 경로만 새 채팅으로 전송됩니다. 문서의 다른 내용은 공유되지 않습니다.",
      noModel: "새 채팅에 사용할 수 있는 모델이 없습니다. 먼저 이 작업 공간에서 채팅을 여세요.",
      disconnected: "호스트에 연결되어 있지 않습니다. 연결이 복구되면 다시 시도하세요.",
      failed: "채팅을 시작할 수 없습니다. 다시 시도하세요.",
    },
    openDocuments: {
      all: "전체 {{count}}",
      label: "열린 문서: {{count}}",
    },
  },
  "pt-BR": {
    remoteImages: {
      notice: "Imagens da web bloqueadas: {{count}}",
      load: "Carregar imagens",
      loadLabel: "Carregar as imagens da web bloqueadas neste documento",
      blockedLabel: "Imagem remota bloqueada",
    },
    quoteAsk: {
      action: "Citar e perguntar",
      actionLabel: "Perguntar sobre o trecho selecionado em um novo chat",
      busy: "Iniciando o chat…",
      note: "Ao pressionar o botão, apenas o trecho selecionado e o caminho deste arquivo são enviados a um novo chat. Nada mais do documento é compartilhado.",
      noModel:
        "Nenhum modelo está disponível para um novo chat. Abra antes um chat neste espaço de trabalho.",
      disconnected: "Sem conexão com o host. Tente de novo quando ele voltar.",
      failed: "Não foi possível iniciar o chat. Tente novamente.",
    },
    openDocuments: {
      all: "Todos {{count}}",
      label: "Documentos abertos: {{count}}",
    },
  },
  ru: {
    remoteImages: {
      notice: "Заблокировано веб-изображений: {{count}}",
      load: "Загрузить изображения",
      loadLabel: "Загрузить заблокированные веб-изображения этого документа",
      blockedLabel: "Внешнее изображение заблокировано",
    },
    quoteAsk: {
      action: "Процитировать и спросить",
      actionLabel: "Задать вопрос о выделенном фрагменте в новом чате",
      busy: "Запуск чата…",
      note: "При нажатии кнопки в новый чат отправляются только выделенный фрагмент и путь к этому файлу. Больше ничего из документа не передаётся.",
      noModel:
        "Для нового чата нет доступной модели. Сначала откройте чат в этом рабочем пространстве.",
      disconnected: "Нет связи с хостом. Повторите попытку, когда он вернётся.",
      failed: "Не удалось запустить чат. Повторите попытку.",
    },
    openDocuments: {
      all: "Все {{count}}",
      label: "Открытые документы: {{count}}",
    },
  },
  uk: {
    remoteImages: {
      notice: "Заблоковано вебзображень: {{count}}",
      load: "Завантажити зображення",
      loadLabel: "Завантажити заблоковані вебзображення цього документа",
      blockedLabel: "Віддалене зображення заблоковано",
    },
    quoteAsk: {
      action: "Цитувати й запитати",
      actionLabel: "Поставити запитання про виділений уривок у новому чаті",
      busy: "Запуск чату…",
      note: "Після натискання кнопки до нового чату надсилаються лише виділений уривок і шлях до цього файлу. Більше нічого з документа не передається.",
      noModel:
        "Для нового чату немає доступної моделі. Спершу відкрийте чат у цьому робочому просторі.",
      disconnected: "Немає зв'язку з хостом. Повторіть спробу, коли він повернеться.",
      failed: "Не вдалося запустити чат. Повторіть спробу.",
    },
    openDocuments: {
      all: "Усі {{count}}",
      label: "Відкриті документи: {{count}}",
    },
  },
  "zh-CN": {
    remoteImages: {
      notice: "已拦截的网络图片：{{count}}",
      load: "加载图片",
      loadLabel: "加载此文档中被拦截的网络图片",
      blockedLabel: "已拦截远程图片",
    },
    quoteAsk: {
      action: "引用并提问",
      actionLabel: "在新聊天中询问所选段落",
      busy: "正在开始聊天…",
      note: "按下按钮后，只有所选段落和此文件的路径会发送到新聊天。文档中的其他内容不会共享。",
      noModel: "没有可用于新聊天的模型。请先在此工作区打开一个聊天。",
      disconnected: "未连接到主机。恢复后请重试。",
      failed: "无法开始聊天。请重试。",
    },
    openDocuments: {
      all: "全部 {{count}}",
      label: "打开的文档：{{count}}",
    },
  },
} as const;
