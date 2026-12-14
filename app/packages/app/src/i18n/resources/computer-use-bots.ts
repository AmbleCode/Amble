/** The per-Bot switch for this Windows computer (ADR-0398). */
export const computerUseBotsResources = {
  en: {
    title: "Bots on this computer",
    hint: "Bots with connected accounts can't use this computer's computer use tools unless you switch them on. Other Bots follow the switch above. A switched-on Bot can use only the allowed apps; Amble itself and its approval cards are always refused.",
    computerOff: "Computer use is off, so these switches have no effect yet.",
    empty: "No Bot with connected accounts on this computer.",
    loading: "Loading Bots...",
    failed: "Could not load the Bots. Retry, or update Amble on this computer.",
    saveFailed: "Could not save. The switches show what is saved.",
    retry: "Retry",
    unnamed: "Unnamed Bot {{id}}",
    confirmTitle: "Let {{name}} use this computer?",
    confirmMessage:
      "This Bot reads content from its connected accounts and will be able to click and type as you, in the allowed apps only. Amble itself and its approval prompts can never be controlled, and switching the Bot off withdraws a request it already has open. An allowed browser can reach any site. There is no Take over button yet. Switching it off refuses its later computer use calls; one already running finishes.",
    confirmAction: "Switch on",
  },
  ar: {
    title: "الروبوتات على هذا الكمبيوتر",
    hint: "لا يمكن للروبوتات ذات الحسابات المتصلة استخدام أدوات التحكم بهذا الكمبيوتر ما لم تشغّلها. تتبع الروبوتات الأخرى المفتاح أعلاه. في Windows يطابق اسم التطبيق أيضًا عناوين النوافذ، لذا يمكن لروبوت مشغَّل الوصول إلى تطبيقات لم تسمح بها قط، ومنها Amble، ثم الرد على طلبات الموافقة.",
    computerOff: "استخدام الكمبيوتر متوقف، لذا لا تأثير لهذه المفاتيح بعد.",
    empty: "لا يوجد روبوت بحسابات متصلة على هذا الكمبيوتر.",
    loading: "جارٍ تحميل الروبوتات...",
    failed:
      "تعذّر تحميل الروبوتات. أعد المحاولة أو حدّث Amble على هذا الكمبيوتر.",
    saveFailed: "تعذّر الحفظ. تعرض المفاتيح ما هو محفوظ.",
    retry: "إعادة المحاولة",
    unnamed: "روبوت بلا اسم {{id}}",
    confirmTitle: "هل تسمح لـ {{name}} باستخدام هذا الكمبيوتر؟",
    confirmMessage:
      "يقرأ هذا الروبوت محتوى من حساباته المتصلة وسيتمكن من النقر والكتابة باسمك. في Windows لا تقيّده قائمة التطبيقات المسموح بها: يطابق اسم التطبيق أيضًا عناوين النوافذ، لذا يمكنه الوصول إلى تطبيقات لم تسمح بها قط، ومنها Amble، ثم الرد على طلبات الموافقة. يمكن لمتصفح مسموح به الوصول إلى أي موقع. لا يوجد زر لاستعادة التحكم بعد. إيقاف تشغيله يرفض استدعاءاته اللاحقة للتحكم بالكمبيوتر؛ والاستدعاء الجاري يكتمل.",
    confirmAction: "تشغيل",
  },
  es: {
    title: "Bots en este ordenador",
    hint: "Los Bots con cuentas conectadas no pueden usar las herramientas de uso del equipo si no los activas. Los demás Bots siguen el interruptor de arriba. En Windows un nombre de aplicación también coincide con títulos de ventana, así que un Bot activado puede llegar a aplicaciones que nunca permitiste, incluido Amble, y entonces responder solicitudes de aprobación.",
    computerOff:
      "El uso del ordenador está desactivado, así que estos interruptores aún no tienen efecto.",
    empty: "No hay ningún Bot con cuentas conectadas en este ordenador.",
    loading: "Cargando Bots...",
    failed:
      "No se pudieron cargar los Bots. Reintenta o actualiza Amble en este ordenador.",
    saveFailed: "No se pudo guardar. Los interruptores muestran lo guardado.",
    retry: "Reintentar",
    unnamed: "Bot sin nombre {{id}}",
    confirmTitle: "¿Permitir que {{name}} use este ordenador?",
    confirmMessage:
      "Este Bot lee contenido de sus cuentas conectadas y podrá hacer clic y escribir como tú. En Windows la lista de aplicaciones permitidas no lo limita: un nombre de aplicación también coincide con títulos de ventana, así que puede llegar a aplicaciones que nunca permitiste, incluido Amble, y entonces responder solicitudes de aprobación. Un navegador permitido puede abrir cualquier sitio. Aún no hay botón para tomar el control. Al desactivarlo se rechazan sus siguientes llamadas de uso del equipo; la que ya está en curso termina.",
    confirmAction: "Activar",
  },
  fr: {
    title: "Bots sur cet ordinateur",
    hint: "Les Bots avec des comptes connectés ne peuvent pas utiliser les outils d’utilisation de l’ordinateur sans activation. Les autres Bots suivent l’interrupteur ci-dessus. Sous Windows, un nom d’application correspond aussi aux titres de fenêtre : un Bot activé peut atteindre des applications jamais autorisées, dont Amble, puis répondre aux demandes d’approbation.",
    computerOff:
      "L’utilisation de l’ordinateur est désactivée : ces interrupteurs sont encore sans effet.",
    empty: "Aucun Bot avec des comptes connectés sur cet ordinateur.",
    loading: "Chargement des Bots...",
    failed:
      "Impossible de charger les Bots. Réessayez ou mettez à jour Amble sur cet ordinateur.",
    saveFailed:
      "Enregistrement impossible. Les interrupteurs montrent ce qui est enregistré.",
    retry: "Réessayer",
    unnamed: "Bot sans nom {{id}}",
    confirmTitle: "Autoriser {{name}} à utiliser cet ordinateur ?",
    confirmMessage:
      "Ce Bot lit le contenu de ses comptes connectés et pourra cliquer et écrire à votre place. Sous Windows, la liste des applications autorisées ne le limite pas : un nom d’application correspond aussi aux titres de fenêtre, il peut donc atteindre des applications jamais autorisées, dont Amble, puis répondre aux demandes d’approbation. Un navigateur autorisé peut ouvrir n’importe quel site. Il n’y a pas encore de bouton pour reprendre la main. Le désactiver refuse ses prochains appels d’utilisation de l’ordinateur ; celui en cours se termine.",
    confirmAction: "Activer",
  },
  ja: {
    title: "このコンピューターのBot",
    hint: "接続済みアカウントを持つBotは、オンにしない限りこのコンピューターの操作ツールを使えません。その他のBotは上のスイッチに従います。Windowsではアプリ名がウィンドウのタイトルにも一致するため、オンにしたBotはAmbleを含む許可していないアプリに到達でき、承認の要求にも回答できます。",
    computerOff:
      "コンピューター操作がオフのため、これらのスイッチはまだ効果がありません。",
    empty: "このコンピューターに接続済みアカウントを持つBotはありません。",
    loading: "Botを読み込み中...",
    failed:
      "Botを読み込めませんでした。再試行するか、このコンピューターのAmbleを更新してください。",
    saveFailed:
      "保存できませんでした。スイッチは保存済みの状態を示しています。",
    retry: "再試行",
    unnamed: "名前のないBot {{id}}",
    confirmTitle: "{{name}}にこのコンピューターの使用を許可しますか？",
    confirmMessage:
      "このBotは接続済みアカウントの内容を読み取り、あなたとしてクリックや入力ができるようになります。Windowsでは許可アプリの一覧はこのBotを制限しません。アプリ名はウィンドウのタイトルにも一致するため、Ambleを含む許可していないアプリに到達でき、承認の要求にも回答できます。許可したブラウザーはどのサイトにもアクセスできます。操作を引き継ぐボタンはまだありません。オフにすると以後のコンピューター操作の呼び出しは拒否されます。実行中の呼び出しは完了します。",
    confirmAction: "オンにする",
  },
  ko: {
    title: "이 컴퓨터의 Bot",
    hint: "연결된 계정이 있는 Bot은 직접 켜지 않으면 이 컴퓨터의 컴퓨터 사용 도구를 쓸 수 없습니다. 다른 Bot은 위의 스위치를 따릅니다. Windows에서는 앱 이름이 창 제목과도 일치하므로 켜진 Bot은 Amble을 포함해 허용한 적 없는 앱에 접근할 수 있고, 승인 요청에도 응답할 수 있습니다.",
    computerOff: "컴퓨터 사용이 꺼져 있어 이 스위치는 아직 효과가 없습니다.",
    empty: "이 컴퓨터에는 연결된 계정이 있는 Bot이 없습니다.",
    loading: "Bot 불러오는 중...",
    failed:
      "Bot을 불러오지 못했습니다. 다시 시도하거나 이 컴퓨터의 Amble을 업데이트하세요.",
    saveFailed: "저장하지 못했습니다. 스위치는 저장된 상태를 보여줍니다.",
    retry: "다시 시도",
    unnamed: "이름 없는 Bot {{id}}",
    confirmTitle: "{{name}}이(가) 이 컴퓨터를 사용하도록 허용할까요?",
    confirmMessage:
      "이 Bot은 연결된 계정의 콘텐츠를 읽으며 사용자로서 클릭하고 입력할 수 있게 됩니다. Windows에서는 허용 앱 목록이 이 Bot을 제한하지 않습니다. 앱 이름은 창 제목과도 일치하므로 Amble을 포함해 허용한 적 없는 앱에 접근할 수 있고 승인 요청에도 응답할 수 있습니다. 허용된 브라우저는 어떤 사이트에도 접속할 수 있습니다. 아직 제어권을 가져오는 버튼이 없습니다. 끄면 이후의 컴퓨터 사용 호출은 거부되며, 이미 실행 중인 호출은 끝까지 진행됩니다.",
    confirmAction: "켜기",
  },
  "pt-BR": {
    title: "Bots neste computador",
    hint: "Bots com contas conectadas não podem usar as ferramentas de uso do computador sem que você os ative. Os outros Bots seguem a chave acima. No Windows um nome de aplicativo também corresponde a títulos de janela, então um Bot ativado pode alcançar aplicativos que você nunca permitiu, incluindo o Amble, e então responder pedidos de aprovação.",
    computerOff:
      "O uso do computador está desligado, então estas chaves ainda não têm efeito.",
    empty: "Nenhum Bot com contas conectadas neste computador.",
    loading: "Carregando Bots...",
    failed:
      "Não foi possível carregar os Bots. Tente de novo ou atualize o Amble neste computador.",
    saveFailed: "Não foi possível salvar. As chaves mostram o que está salvo.",
    retry: "Tentar de novo",
    unnamed: "Bot sem nome {{id}}",
    confirmTitle: "Permitir que {{name}} use este computador?",
    confirmMessage:
      "Este Bot lê conteúdo das contas conectadas e poderá clicar e digitar como você. No Windows a lista de aplicativos permitidos não o limita: um nome de aplicativo também corresponde a títulos de janela, então ele pode alcançar aplicativos que você nunca permitiu, incluindo o Amble, e então responder pedidos de aprovação. Um navegador permitido pode acessar qualquer site. Ainda não há botão para assumir o controle. Desativá-lo recusa as próximas chamadas de uso do computador; a que já está em andamento termina.",
    confirmAction: "Ativar",
  },
  ru: {
    title: "Боты на этом компьютере",
    hint: "Боты с подключёнными аккаунтами не могут пользоваться инструментами управления этим компьютером, пока вы их не включите. Остальные боты следуют переключателю выше. В Windows имя приложения совпадает и с заголовками окон, поэтому включённый бот может получить доступ к приложениям, которые вы не разрешали, включая Amble, и затем отвечать на запросы подтверждения.",
    computerOff:
      "Управление компьютером выключено, поэтому эти переключатели пока не действуют.",
    empty: "На этом компьютере нет ботов с подключёнными аккаунтами.",
    loading: "Загрузка ботов...",
    failed:
      "Не удалось загрузить ботов. Повторите попытку или обновите Amble на этом компьютере.",
    saveFailed:
      "Не удалось сохранить. Переключатели показывают сохранённое состояние.",
    retry: "Повторить",
    unnamed: "Бот без имени {{id}}",
    confirmTitle: "Разрешить {{name}} использовать этот компьютер?",
    confirmMessage:
      "Этот бот читает содержимое подключённых аккаунтов и сможет нажимать и вводить текст от вашего имени. В Windows список разрешённых приложений его не ограничивает: имя приложения совпадает и с заголовками окон, поэтому он может получить доступ к приложениям, которые вы не разрешали, включая Amble, и затем отвечать на запросы подтверждения. Разрешённый браузер может открыть любой сайт. Кнопки перехвата управления пока нет. После выключения его следующие вызовы управления компьютером отклоняются; уже выполняющийся вызов завершается.",
    confirmAction: "Включить",
  },
  uk: {
    title: "Боти на цьому комп’ютері",
    hint: "Боти з підключеними обліковими записами не можуть користуватися інструментами керування цим комп’ютером, доки ви їх не ввімкнете. Інші боти підкоряються перемикачу вище. У Windows назва програми збігається також із заголовками вікон, тож увімкнений бот може дістатися програм, яких ви не дозволяли, зокрема Amble, і потім відповідати на запити схвалення.",
    computerOff:
      "Керування комп’ютером вимкнено, тому ці перемикачі поки не діють.",
    empty:
      "На цьому комп’ютері немає ботів із підключеними обліковими записами.",
    loading: "Завантаження ботів...",
    failed:
      "Не вдалося завантажити ботів. Спробуйте ще раз або оновіть Amble на цьому комп’ютері.",
    saveFailed: "Не вдалося зберегти. Перемикачі показують збережений стан.",
    retry: "Повторити",
    unnamed: "Бот без назви {{id}}",
    confirmTitle: "Дозволити {{name}} користуватися цим комп’ютером?",
    confirmMessage:
      "Цей бот читає вміст підключених облікових записів і зможе натискати та вводити текст від вашого імені. У Windows список дозволених програм його не обмежує: назва програми збігається також із заголовками вікон, тож він може дістатися програм, яких ви не дозволяли, зокрема Amble, і потім відповідати на запити схвалення. Дозволений браузер може відкрити будь-який сайт. Кнопки перехоплення керування ще немає. Після вимкнення його наступні виклики керування комп’ютером відхиляються; той, що вже виконується, завершується.",
    confirmAction: "Увімкнути",
  },
  "zh-CN": {
    title: "此电脑上的 Bot",
    hint: "拥有已连接账户的 Bot 只有在你开启后才能使用此电脑的电脑操作工具。其他 Bot 遵循上方开关。在 Windows 上，应用名称还会匹配窗口标题，因此已开启的 Bot 可以访问你从未允许的应用（包括 Amble），进而回应批准请求。",
    computerOff: "电脑操作已关闭，这些开关暂时不起作用。",
    empty: "此电脑上没有拥有已连接账户的 Bot。",
    loading: "正在加载 Bot...",
    failed: "无法加载 Bot。请重试，或更新此电脑上的 Amble。",
    saveFailed: "无法保存。开关显示的是已保存的状态。",
    retry: "重试",
    unnamed: "未命名 Bot {{id}}",
    confirmTitle: "允许 {{name}} 使用此电脑吗？",
    confirmMessage:
      "此 Bot 会读取其已连接账户中的内容，并能以你的身份点击和输入。在 Windows 上，允许应用列表无法限制它：应用名称还会匹配窗口标题，因此它可以访问你从未允许的应用（包括 Amble），进而回应批准请求。允许的浏览器可以访问任何网站。目前还没有接管按钮。关闭后，它之后的电脑操作调用会被拒绝；正在进行的调用会完成。",
    confirmAction: "开启",
  },
  de: {
    title: "Bots auf diesem Computer",
    hint: "Bots mit verbundenen Konten können die Computernutzungstools dieses Computers nicht verwenden, es sei denn, Sie schalten sie ein. Andere Bots folgen dem Schalter oben. Ein eingeschalteter Bot kann nur die erlaubten Apps nutzen; Amble selbst und seine Genehmigungskarten werden stets abgelehnt.",
    computerOff:
      "Die Computernutzung ist deaktiviert, daher haben diese Schalter noch keine Wirkung.",
    empty: "Nein Bot mit verbundenen Konten auf diesem Computer.",
    loading: "Laden Bots...",
    failed:
      "Bots konnte nicht geladen werden. Versuchen Sie es erneut oder aktualisieren Sie Amble auf diesem Computer.",
    saveFailed:
      "Konnte nicht gespeichert werden. Die Schalter zeigen an, was gespeichert wird.",
    retry: "Erneut versuchen",
    unnamed: "Unbenannt Bot {{id}}",
    confirmTitle: "{{name}} diesen Computer benutzen lassen?",
    confirmMessage:
      "Dieser Bot liest Inhalte aus seinen verbundenen Konten und kann nur in den zugelassenen Apps klicken und tippen, während Sie möchten. Amble selbst und seine Genehmigungsaufforderungen können niemals kontrolliert werden, und wenn man Bot ausschaltet, wird eine bereits offene Anfrage zurückgezogen. Ein zugelassener Browser kann jede Site erreichen. Es gibt noch keine Schaltfläche „Übernehmen“. Durch das Ausschalten werden spätere Computernutzungsaufrufe verweigert; einer, der bereits läuft, endet.",
    confirmAction: "Einschalten",
  },
  id: {
    title: "Bots di komputer ini",
    hint: "Bots dengan akun yang terhubung tidak dapat menggunakan alat penggunaan komputer ini kecuali Anda mengaktifkannya. Lainnya Bots ikuti tombol di atas. Bot yang diaktifkan hanya dapat menggunakan aplikasi yang diizinkan; Amble sendiri dan kartu persetujuannya selalu ditolak.",
    computerOff:
      "Penggunaan komputer tidak aktif, jadi tombol-tombol ini belum berpengaruh.",
    empty: "Tidak ada Bot dengan akun yang terhubung di komputer ini.",
    loading: "Memuat Bots...",
    failed:
      "Tidak dapat memuat Bots. Coba lagi, atau perbarui Amble di komputer ini.",
    saveFailed: "Tidak dapat menyimpan. Sakelar menunjukkan apa yang disimpan.",
    retry: "Coba Lagi",
    unnamed: "Tanpa nama Bot {{id}}",
    confirmTitle: "Izinkan {{name}} menggunakan komputer ini?",
    confirmMessage:
      "Bot ini membaca konten dari akun yang terhubung dan akan dapat mengeklik dan mengetik sesuai keinginan Anda, hanya di aplikasi yang diizinkan. Amble itu sendiri dan permintaan persetujuannya tidak akan pernah dapat dikontrol, dan menonaktifkan Bot akan menarik permintaan yang sudah dibuka. Browser yang diizinkan dapat menjangkau situs mana pun. Belum ada tombol Take over. Mematikannya akan menolak panggilan penggunaan komputer di kemudian hari; yang sudah berjalan selesai.",
    confirmAction: "Menghidupkan",
  },
  it: {
    title: "Bots su questo computer",
    hint: "Bots con account collegati non può utilizzare gli strumenti di utilizzo del computer di questo computer a meno che non li attivi. Altri Bots seguono l'interruttore sopra. Un Bot acceso può utilizzare solo le app consentite; Amble stesso e le sue carte di approvazione vengono sempre rifiutati.",
    computerOff:
      "L'uso del computer è disattivato, quindi queste opzioni non hanno ancora alcun effetto.",
    empty: "Nessun Bot con account collegati su questo computer.",
    loading: "Caricamento Bots...",
    failed:
      "Impossibile caricare Bots. Riprova o aggiorna Amble su questo computer.",
    saveFailed:
      "Impossibile salvare. Gli interruttori mostrano ciò che è stato salvato.",
    retry: "Riprova",
    unnamed: "Senza nome Bot {{id}}",
    confirmTitle: "Lasciare che {{name}} usi questo computer?",
    confirmMessage:
      "Questo Bot legge i contenuti dai suoi account collegati e sarà in grado di fare clic e digitare come te, solo nelle app consentite. Amble stesso e le sue richieste di approvazione non possono mai essere controllati e lo spegnimento di Bot ritira una richiesta che ha già aperto. Un browser consentito può raggiungere qualsiasi sito. Non esiste ancora alcun pulsante Prendi il controllo. Spegnendolo si rifiutano le successive chiamate di utilizzo del computer; uno già in esecuzione finisce.",
    confirmAction: "Accendi",
  },
  pl: {
    title: "Bots na tym komputerze",
    hint: "Bots z połączonymi kontami nie może korzystać z narzędzi do obsługi komputera na tym komputerze, chyba że je włączysz. Inne Bots skorzystaj z przełącznika powyżej. Włączony Bot może korzystać tylko z dozwolonych aplikacji; Amble sam i jego karty akceptacji są zawsze odrzucane.",
    computerOff:
      "Korzystanie z komputera jest wyłączone, więc te przełączniki jeszcze nie działają.",
    empty: "Nie Bot z podłączonymi kontami na tym komputerze.",
    loading: "Ładowanie Bots...",
    failed:
      "Nie można załadować Bots. Spróbuj ponownie lub zaktualizuj Amble na tym komputerze.",
    saveFailed:
      "Nie udało się zapisać. Przełączniki pokazują, co zostało zapisane.",
    retry: "Spróbuj ponownie",
    unnamed: "Bez nazwy Bot {{id}}",
    confirmTitle: "Zezwolić {{name}} na korzystanie z tego komputera?",
    confirmMessage:
      "To Bot odczytuje zawartość z połączonych kont i będzie mogło klikać i pisać tak jak Ty, tylko w dozwolonych aplikacjach. Sam Amble i jego monity o zatwierdzenie nigdy nie mogą być kontrolowane, a wyłączenie Bot wycofuje już otwarte żądanie. Dozwolona przeglądarka może uzyskać dostęp do dowolnej witryny. Nie ma jeszcze przycisku Przejmij. Wyłączenie powoduje odrzucenie późniejszych połączeń z komputerem; jeden już uruchomiony kończy się.",
    confirmAction: "Włączać",
  },
  tr: {
    title: "Bots bu bilgisayarda",
    hint: "Bağlı hesaplara sahip Bots, siz onları açmadığınız sürece bu bilgisayarın bilgisayar kullanım araçlarını kullanamaz. Diğer Bots yukarıdaki anahtarı takip eder. Açılan Bot yalnızca izin verilen uygulamaları kullanabilir; Amble'in kendisi ve onay kartları her zaman reddedilir.",
    computerOff:
      "Bilgisayar kullanımı kapalı olduğundan bu anahtarların henüz bir etkisi yoktur.",
    empty: "Bu bilgisayarda bağlı hesap olan Bot yok.",
    loading: "Bots yükleniyor...",
    failed:
      "Bots yüklenemedi. Bu bilgisayarda Amble dosyasını yeniden deneyin veya güncelleyin.",
    saveFailed: "Kaydedilemedi. Anahtarlar neyin kaydedildiğini gösterir.",
    retry: "Yeniden Dene",
    unnamed: "İsimsiz Bot {{id}}",
    confirmTitle: "{{name}} bu bilgisayarı kullansın mı?",
    confirmMessage:
      "Bu Bot, bağlı hesaplarındaki içeriği okur ve yalnızca izin verilen uygulamalarda sizin adınıza tıklayıp yazabilir. Amble'nin kendisi ve onay istemleri asla kontrol edilemez ve Bot'un kapatılması, halihazırda açık olan bir isteği geri çeker. İzin verilen bir tarayıcı herhangi bir siteye erişebilir. Henüz Devralma butonu yok. Kapatılması, daha sonraki bilgisayar kullanım çağrılarının reddedilmesini sağlar; zaten çalışan biri bitiyor.",
    confirmAction: "Açma",
  },
  "zh-TW": {
    title: "Bots在此計算機上",
    hint: "Bots 連線的帳戶無法使用這台電腦的電腦使用工具，除非您將其開啟。其他Bots遵循上面的開關。開啟的Bot只能使用允許的應用程式； Amble 本身及其批准卡總是被拒絕。",
    computerOff: "電腦使用已關閉，因此這些開關尚未生效。",
    empty: "此電腦上沒有已連線的帳戶 Bot。",
    loading: "正在載入 Bots...",
    failed: "無法載入 Bots。重試或更新此計算機上的 Amble。",
    saveFailed: "無法保存。開關顯示已儲存的內容。",
    retry: "重試",
    unnamed: "未命名 Bot {{id}}",
    confirmTitle: "讓{{name}}使用這台電腦？",
    confirmMessage:
      "此 Bot 從其連接的帳戶中讀取內容，並且只能在允許的應用程式中按一下並輸入內容。 Amble 本身及其批准提示永遠無法控制，關閉 Bot 會撤回已開啟的請求。允許的瀏覽器可以存取任何網站。目前還沒有「接管」按鈕。將其關閉會拒絕其以後使用計算機的呼叫；一個已經運行完畢。",
    confirmAction: "打開",
  },
};
