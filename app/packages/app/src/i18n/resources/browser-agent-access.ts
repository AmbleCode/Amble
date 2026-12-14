/**
 * Settings text for choosing which agents may use the Amble browser, every supported locale.
 */
export const browserAgentAccessResources = {
  en: {
    label: "Only agents I allow can use the browser",
    hintAll:
      "Every agent can use the Amble browser while browser tools are on.",
    hintListed:
      "Only the agents and workspaces listed below can use the Amble browser.",
    listLabel: "Allowed agents and workspaces",
    listHelp:
      "One per line, as agent:ID or workspace:ID. An agent that another agent creates is not allowed unless it or its workspace is listed.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "Let every agent use the browser?",
    confirmMessage:
      "Every agent on this computer will be able to use the Amble browser, including agents that other agents create.",
    confirmAction: "Allow all agents",
    invalid: "Could not read: {{lines}}. Use agent:ID or workspace:ID.",
    status: {
      loading: "Loading…",
      saved: "Saved.",
      failed: "Couldn't reach the host.",
    },
  },
  ar: {
    label: "فقط الوكلاء الذين أسمح لهم يمكنهم استخدام المتصفح",
    hintAll: "يمكن لكل وكيل استخدام متصفح Amble ما دامت أدوات المتصفح مفعّلة.",
    hintListed:
      "فقط الوكلاء ومساحات العمل المدرجة أدناه يمكنهم استخدام متصفح Amble.",
    listLabel: "الوكلاء ومساحات العمل المسموح بها",
    listHelp:
      "واحد في كل سطر، بصيغة agent:ID أو workspace:ID. الوكيل الذي ينشئه وكيل آخر غير مسموح ما لم يُدرج هو أو مساحة عمله.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "السماح لكل وكيل باستخدام المتصفح؟",
    confirmMessage:
      "سيتمكن كل وكيل على هذا الكمبيوتر من استخدام متصفح Amble، بما في ذلك الوكلاء الذين ينشئهم وكلاء آخرون.",
    confirmAction: "السماح لكل الوكلاء",
    invalid: "تعذرت القراءة: {{lines}}. استخدم agent:ID أو workspace:ID.",
    status: {
      loading: "جارٍ التحميل…",
      saved: "تم الحفظ.",
      failed: "تعذر الوصول إلى المضيف.",
    },
  },
  es: {
    label: "Solo los agentes que permito pueden usar el navegador",
    hintAll:
      "Todos los agentes pueden usar el navegador de Amble mientras las herramientas del navegador estén activadas.",
    hintListed:
      "Solo los agentes y espacios de trabajo de la lista pueden usar el navegador de Amble.",
    listLabel: "Agentes y espacios de trabajo permitidos",
    listHelp:
      "Uno por línea, como agent:ID o workspace:ID. Un agente creado por otro agente no tiene permiso a menos que él o su espacio de trabajo figuren en la lista.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "¿Permitir que todos los agentes usen el navegador?",
    confirmMessage:
      "Todos los agentes de este equipo podrán usar el navegador de Amble, incluidos los que creen otros agentes.",
    confirmAction: "Permitir a todos los agentes",
    invalid: "No se pudo leer: {{lines}}. Usa agent:ID o workspace:ID.",
    status: {
      loading: "Cargando…",
      saved: "Guardado.",
      failed: "No se pudo contactar con el host.",
    },
  },
  fr: {
    label: "Seuls les agents que j’autorise peuvent utiliser le navigateur",
    hintAll:
      "Tous les agents peuvent utiliser le navigateur Amble tant que les outils du navigateur sont activés.",
    hintListed:
      "Seuls les agents et espaces de travail listés ci-dessous peuvent utiliser le navigateur Amble.",
    listLabel: "Agents et espaces de travail autorisés",
    listHelp:
      "Un par ligne, sous la forme agent:ID ou workspace:ID. Un agent créé par un autre agent n’est pas autorisé, sauf s’il ou son espace de travail figure dans la liste.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "Autoriser tous les agents à utiliser le navigateur ?",
    confirmMessage:
      "Tous les agents de cet ordinateur pourront utiliser le navigateur Amble, y compris ceux créés par d’autres agents.",
    confirmAction: "Autoriser tous les agents",
    invalid:
      "Lecture impossible : {{lines}}. Utilisez agent:ID ou workspace:ID.",
    status: {
      loading: "Chargement…",
      saved: "Enregistré.",
      failed: "Impossible de joindre l’hôte.",
    },
  },
  ja: {
    label: "許可したエージェントだけがブラウザを使えます",
    hintAll:
      "ブラウザツールがオンの間は、すべてのエージェントが Amble ブラウザを使えます。",
    hintListed:
      "下のリストにあるエージェントとワークスペースだけが Amble ブラウザを使えます。",
    listLabel: "許可するエージェントとワークスペース",
    listHelp:
      "1 行に 1 件、agent:ID または workspace:ID の形式で入力します。別のエージェントが作成したエージェントは、そのエージェントまたはワークスペースがリストにない限り許可されません。",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "すべてのエージェントにブラウザの使用を許可しますか？",
    confirmMessage:
      "このコンピューター上のすべてのエージェントが、他のエージェントが作成したものも含め、Amble ブラウザを使えるようになります。",
    confirmAction: "すべてのエージェントを許可",
    invalid:
      "読み取れませんでした: {{lines}}。agent:ID または workspace:ID を使ってください。",
    status: {
      loading: "読み込み中…",
      saved: "保存しました。",
      failed: "ホストに接続できませんでした。",
    },
  },
  ko: {
    label: "허용한 에이전트만 브라우저를 사용할 수 있습니다",
    hintAll:
      "브라우저 도구가 켜져 있는 동안 모든 에이전트가 Amble 브라우저를 사용할 수 있습니다.",
    hintListed:
      "아래 목록에 있는 에이전트와 작업 공간만 Amble 브라우저를 사용할 수 있습니다.",
    listLabel: "허용된 에이전트와 작업 공간",
    listHelp:
      "한 줄에 하나씩 agent:ID 또는 workspace:ID 형식으로 입력하세요. 다른 에이전트가 만든 에이전트는 해당 에이전트나 작업 공간이 목록에 없으면 허용되지 않습니다.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "모든 에이전트가 브라우저를 사용하도록 허용할까요?",
    confirmMessage:
      "이 컴퓨터의 모든 에이전트가 다른 에이전트가 만든 에이전트를 포함해 Amble 브라우저를 사용할 수 있게 됩니다.",
    confirmAction: "모든 에이전트 허용",
    invalid:
      "읽을 수 없음: {{lines}}. agent:ID 또는 workspace:ID를 사용하세요.",
    status: {
      loading: "불러오는 중…",
      saved: "저장했습니다.",
      failed: "호스트에 연결할 수 없습니다.",
    },
  },
  "pt-BR": {
    label: "Somente os agentes que eu permitir podem usar o navegador",
    hintAll:
      "Todos os agentes podem usar o navegador do Amble enquanto as ferramentas do navegador estiverem ativadas.",
    hintListed:
      "Somente os agentes e espaços de trabalho listados abaixo podem usar o navegador do Amble.",
    listLabel: "Agentes e espaços de trabalho permitidos",
    listHelp:
      "Um por linha, como agent:ID ou workspace:ID. Um agente criado por outro agente não é permitido, a menos que ele ou o espaço de trabalho dele esteja na lista.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "Permitir que todos os agentes usem o navegador?",
    confirmMessage:
      "Todos os agentes neste computador poderão usar o navegador do Amble, inclusive os agentes criados por outros agentes.",
    confirmAction: "Permitir todos os agentes",
    invalid: "Não foi possível ler: {{lines}}. Use agent:ID ou workspace:ID.",
    status: {
      loading: "Carregando…",
      saved: "Salvo.",
      failed: "Não foi possível alcançar o host.",
    },
  },
  ru: {
    label: "Браузер доступен только разрешённым мной агентам",
    hintAll:
      "Пока инструменты браузера включены, браузер Amble доступен всем агентам.",
    hintListed:
      "Браузер Amble доступен только агентам и рабочим пространствам из списка ниже.",
    listLabel: "Разрешённые агенты и рабочие пространства",
    listHelp:
      "По одному в строке: agent:ID или workspace:ID. Агент, созданный другим агентом, не получает доступ, пока он сам или его рабочее пространство не внесены в список.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "Разрешить браузер всем агентам?",
    confirmMessage:
      "Все агенты на этом компьютере смогут использовать браузер Amble, включая агентов, созданных другими агентами.",
    confirmAction: "Разрешить всем агентам",
    invalid:
      "Не удалось прочитать: {{lines}}. Используйте agent:ID или workspace:ID.",
    status: {
      loading: "Загрузка…",
      saved: "Сохранено.",
      failed: "Не удалось связаться с хостом.",
    },
  },
  uk: {
    label: "Браузер доступний лише дозволеним мною агентам",
    hintAll:
      "Поки інструменти браузера ввімкнено, браузер Amble доступний усім агентам.",
    hintListed:
      "Браузер Amble доступний лише агентам і робочим просторам зі списку нижче.",
    listLabel: "Дозволені агенти та робочі простори",
    listHelp:
      "По одному в рядку: agent:ID або workspace:ID. Агент, створений іншим агентом, не отримує доступу, доки він сам або його робочий простір не внесені до списку.",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "Дозволити браузер усім агентам?",
    confirmMessage:
      "Усі агенти на цьому комп’ютері зможуть користуватися браузером Amble, зокрема агенти, створені іншими агентами.",
    confirmAction: "Дозволити всім агентам",
    invalid:
      "Не вдалося прочитати: {{lines}}. Використовуйте agent:ID або workspace:ID.",
    status: {
      loading: "Завантаження…",
      saved: "Збережено.",
      failed: "Не вдалося зв’язатися з хостом.",
    },
  },
  "zh-CN": {
    label: "只有我允许的智能体可以使用浏览器",
    hintAll: "只要浏览器工具已开启，所有智能体都可以使用 Amble 浏览器。",
    hintListed: "只有下方列出的智能体和工作区可以使用 Amble 浏览器。",
    listLabel: "允许的智能体和工作区",
    listHelp:
      "每行一项，格式为 agent:ID 或 workspace:ID。由其他智能体创建的智能体不被允许，除非它本身或其工作区在列表中。",
    placeholder: "workspace:my-workspace-id",
    confirmTitle: "允许所有智能体使用浏览器？",
    confirmMessage:
      "这台电脑上的所有智能体都将能使用 Amble 浏览器，包括由其他智能体创建的智能体。",
    confirmAction: "允许所有智能体",
    invalid: "无法读取：{{lines}}。请使用 agent:ID 或 workspace:ID。",
    status: {
      loading: "正在加载…",
      saved: "已保存。",
      failed: "无法连接到主机。",
    },
  },
  de: {
    label: "Nur Agenten, die ich erlaube, können den Browser verwenden",
    hintAll:
      "Jeder Agent kann den Browser Amble verwenden, während die Browser-Tools aktiviert sind.",
    hintListed:
      "Nur die unten aufgeführten Agenten und Arbeitsbereiche können den Browser Amble verwenden.",
    listLabel: "Zulässige Agenten und Arbeitsbereiche",
    listHelp:
      "Eine pro Zeile, als agent:ID oder workspace:ID. Ein Agent, den ein anderer Agent erstellt, ist nicht zulässig, es sei denn, er oder sein Arbeitsbereich sind aufgeführt.",
    placeholder: "Arbeitsbereich:meine-Arbeitsbereich-ID",
    confirmTitle: "Lassen Sie jeden Agenten den Browser verwenden?",
    confirmMessage:
      "Jeder Agent auf diesem Computer kann den Browser Amble verwenden, einschließlich Agenten, die andere Agenten erstellen.",
    confirmAction: "Alle Agenten zulassen",
    invalid:
      "Konnte nicht lesen: {{lines}}. Verwenden Sie agent:ID oder workspace:ID.",
    status: {
      loading: "Wird geladen …",
      saved: "Gespeichert.",
      failed: "Der Host konnte nicht erreicht werden.",
    },
  },
  id: {
    label: "Hanya agen yang saya izinkan yang dapat menggunakan browser",
    hintAll:
      "Setiap agen dapat menggunakan browser Amble saat alat browser aktif.",
    hintListed:
      "Hanya agen dan ruang kerja yang tercantum di bawah ini yang dapat menggunakan browser Amble.",
    listLabel: "Agen dan ruang kerja yang diizinkan",
    listHelp:
      "Satu per baris, sebagai agen:ID atau ruang kerja:ID. Agen yang dibuat oleh agen lain tidak diperbolehkan kecuali agen tersebut atau ruang kerjanya terdaftar. agent:ID workspace:ID",
    placeholder: "ruang kerja:id-ruang kerja saya",
    confirmTitle: "Izinkan setiap agen menggunakan browser?",
    confirmMessage:
      "Setiap agen di komputer ini akan dapat menggunakan browser Amble, termasuk agen yang dibuat oleh agen lain.",
    confirmAction: "Izinkan semua agen",
    invalid:
      "Tidak dapat membaca: {{lines}}. Gunakan agen:ID atau ruang kerja:ID. agent:ID workspace:ID",
    status: {
      loading: "Memuat…",
      saved: "Disimpan.",
      failed: "Tidak dapat menghubungi tuan rumah.",
    },
  },
  it: {
    label: "Solo gli agenti da me autorizzati possono utilizzare il browser",
    hintAll:
      "Ogni agente può utilizzare il browser Amble mentre gli strumenti del browser sono attivi.",
    hintListed:
      "Solo gli agenti e gli spazi di lavoro elencati di seguito possono utilizzare il browser Amble.",
    listLabel: "Agenti e aree di lavoro consentiti",
    listHelp:
      "Uno per riga, come agente:ID o area di lavoro:ID. Un agente creato da un altro agente non è consentito a meno che esso o la sua area di lavoro non siano elencati. agent:ID workspace:ID",
    placeholder: "area di lavoro:id-area-di-lavoro",
    confirmTitle: "Consentire a ogni agente di utilizzare il browser?",
    confirmMessage:
      "Ogni agente su questo computer sarà in grado di utilizzare il browser Amble, inclusi gli agenti creati da altri agenti.",
    confirmAction: "Consenti a tutti gli agenti",
    invalid:
      "Impossibile leggere: {{lines}}. Utilizza agente:ID o area di lavoro:ID. agent:ID workspace:ID",
    status: {
      loading: "Caricamento…",
      saved: "Salvato.",
      failed: "Impossibile raggiungere l'host.",
    },
  },
  pl: {
    label: "Tylko agenci, którym zezwolę, mogą korzystać z przeglądarki",
    hintAll:
      "Każdy agent może korzystać z przeglądarki Amble, gdy narzędzia przeglądarki są włączone.",
    hintListed:
      "Z przeglądarki Amble mogą korzystać wyłącznie agenci i obszary robocze wymienione poniżej.",
    listLabel: "Dozwolone agenty i obszary robocze",
    listHelp:
      "Po jednym w wierszu, jako agent:ID lub obszar roboczy:ID. Agent utworzony przez innego agenta jest niedozwolony, chyba że on lub jego obszar roboczy znajduje się na liście. workspace:ID",
    placeholder: "obszar roboczy: identyfikator mojego obszaru roboczego",
    confirmTitle: "Pozwolić każdemu agentowi korzystać z przeglądarki?",
    confirmMessage:
      "Każdy agent na tym komputerze będzie mógł korzystać z przeglądarki Amble, łącznie z agentami utworzonymi przez innych agentów.",
    confirmAction: "Zezwalaj na wszystkich agentów",
    invalid:
      "Nie można odczytać: {{lines}}. Użyj agenta:ID lub workspace:ID. agent:ID",
    status: {
      loading: "Wczytywanie…",
      saved: "Zapisano.",
      failed: "Nie udało się skontaktować z gospodarzem.",
    },
  },
  tr: {
    label: "Yalnızca izin verdiğim aracılar tarayıcıyı kullanabilir",
    hintAll:
      "Tarayıcı araçları açıkken her temsilci Amble tarayıcısını kullanabilir.",
    hintListed:
      "Yalnızca aşağıda listelenen aracılar ve çalışma alanları Amble tarayıcısını kullanabilir.",
    listLabel: "İzin verilen aracılar ve çalışma alanları",
    listHelp:
      "Her satıra bir tane, aracı:ID veya çalışma alanı:ID olarak. Başka bir aracının oluşturduğu bir aracıya, kendisi veya çalışma alanı listelenmediği sürece izin verilmez. agent:ID workspace:ID",
    placeholder: "çalışma alanı:çalışma alanı kimliğim",
    confirmTitle: "Her temsilcinin tarayıcıyı kullanmasına izin verilsin mi?",
    confirmMessage:
      "Bu bilgisayardaki her aracı, diğer aracıların oluşturduğu aracılar dahil, Amble tarayıcısını kullanabilecektir.",
    confirmAction: "Tüm aracılara izin ver",
    invalid:
      "Okunamadı: {{lines}}. Aracı:ID veya çalışma alanı:ID kullanın. agent:ID workspace:ID",
    status: {
      loading: "Yükleniyor…",
      saved: "Kaydedildi.",
      failed: "Ev sahibine ulaşılamadı.",
    },
  },
  "zh-TW": {
    label: "只有我允許的代理才能使用瀏覽器",
    hintAll: "當瀏覽器工具開啟時，每個代理程式都可以使用 Amble 瀏覽器。",
    hintListed: "只有下面列出的代理程式和工作區可以使用 Amble 瀏覽器。",
    listLabel: "允許的代理和工作區",
    listHelp:
      "每行一個，作為代理：ID 或工作區：ID。除非列出了另一個代理程式建立的代理程式或其工作區，否則不允許使用該代理程式。 agent:ID workspace:ID",
    placeholder: "工作空間：我的工作空間 ID",
    confirmTitle: "讓每個代理程式都使用瀏覽器？",
    confirmMessage:
      "此電腦上的每個代理程式都將能夠使用 Amble 瀏覽器，包括其他代理程式建立的代理程式。",
    confirmAction: "允許所有代理",
    invalid:
      "無法讀取：{{lines}}。使用代理：ID 或工作區：ID。 agent:ID workspace:ID",
    status: {
      loading: "正在載入⋯",
      saved: "已儲存。",
      failed: "無法聯繫到主機。",
    },
  },
};
