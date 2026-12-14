// The phone's app icon number (Settings > Notifications), in every supported locale.
export const appBadgeResources = {
  en: {
    title: "App icon badge",
    mode: { unread: "Unread chats", needsYou: "Needs you only", off: "Off" },
    caption: {
      unread:
        "Counts the chats with a reply you haven't seen or an approval or question waiting on you.",
      needsYou:
        "Counts the chats that need your input: approvals, questions and unseen failures.",
      off: "Amble's icon shows no number.",
    },
    closed: {
      title: "While Amble is closed",
      ios: "A computer's alerts update the number. Other changes, and anything with alerts off, show when you open Amble.",
      android:
        "Android marks the icon while an alert is waiting. The number updates when you open Amble.",
    },
    blocked: {
      title: "The number can't be shown",
      ios: "Allow notifications and badges for Amble in iOS Settings.",
      android:
        "This launcher doesn't show numbers on app icons, or Amble's notifications are turned off.",
    },
    oldHost:
      "Update Amble on this computer so its alerts can update the number.",
  },
  ar: {
    title: "شارة أيقونة التطبيق",
    mode: {
      unread: "المحادثات غير المقروءة",
      needsYou: "ما يحتاج إليك فقط",
      off: "إيقاف",
    },
    caption: {
      unread: "تحصي المحادثات التي فيها رد لم تره أو موافقة أو سؤال بانتظارك.",
      needsYou:
        "تحصي المحادثات التي تحتاج إلى إدخالك: الموافقات والأسئلة والإخفاقات غير المقروءة.",
      off: "لا تعرض أيقونة Amble أي رقم.",
    },
    closed: {
      title: "عندما يكون Amble مغلقًا",
      ios: "تنبيهات الحاسوب تحدّث الرقم. التغييرات الأخرى، وكل شيء عند إيقاف التنبيهات، تظهر عند فتح Amble.",
      android:
        "يضع Android علامة على الأيقونة ما دام تنبيه بانتظارك. يتحدّث الرقم عند فتح Amble.",
    },
    blocked: {
      title: "تعذّر عرض الرقم",
      ios: "اسمح لـ Amble بالإشعارات والشارات في إعدادات iOS.",
      android:
        "هذا المشغّل لا يعرض أرقامًا على أيقونات التطبيقات، أو أن إشعارات Amble متوقفة.",
    },
    oldHost: "حدّث Amble على هذا الحاسوب لكي تحدّث تنبيهاته الرقم.",
  },
  es: {
    title: "Número en el icono",
    mode: {
      unread: "Chats sin leer",
      needsYou: "Solo lo que te necesita",
      off: "Desactivado",
    },
    caption: {
      unread:
        "Cuenta los chats con una respuesta que no has visto o con una aprobación o pregunta pendiente.",
      needsYou:
        "Cuenta los chats que necesitan tu respuesta: aprobaciones, preguntas y errores sin ver.",
      off: "El icono de Amble no muestra ningún número.",
    },
    closed: {
      title: "Con Amble cerrado",
      ios: "Los avisos de un equipo actualizan el número. Los demás cambios, y todo si los avisos están desactivados, aparecen al abrir Amble.",
      android:
        "Android marca el icono mientras hay un aviso pendiente. El número se actualiza al abrir Amble.",
    },
    blocked: {
      title: "No se puede mostrar el número",
      ios: "Permite las notificaciones y los globos de Amble en Ajustes de iOS.",
      android:
        "Este lanzador no muestra números en los iconos o las notificaciones de Amble están desactivadas.",
    },
    oldHost:
      "Actualiza Amble en este equipo para que sus avisos actualicen el número.",
  },
  fr: {
    title: "Pastille de l’icône",
    mode: {
      unread: "Discussions non lues",
      needsYou: "Seulement ce qui vous attend",
      off: "Désactivée",
    },
    caption: {
      unread:
        "Compte les discussions avec une réponse non vue ou une approbation ou une question en attente.",
      needsYou:
        "Compte les discussions qui attendent votre intervention : approbations, questions et échecs non vus.",
      off: "L’icône d’Amble n’affiche aucun nombre.",
    },
    closed: {
      title: "Quand Amble est fermé",
      ios: "Les alertes d’un ordinateur mettent le nombre à jour. Les autres changements, et tout si les alertes sont désactivées, apparaissent à l’ouverture d’Amble.",
      android:
        "Android marque l’icône tant qu’une alerte attend. Le nombre se met à jour à l’ouverture d’Amble.",
    },
    blocked: {
      title: "Impossible d’afficher le nombre",
      ios: "Autorisez les notifications et les pastilles d’Amble dans les réglages iOS.",
      android:
        "Ce lanceur n’affiche pas de nombre sur les icônes, ou les notifications d’Amble sont désactivées.",
    },
    oldHost:
      "Mettez Amble à jour sur cet ordinateur pour que ses alertes mettent le nombre à jour.",
  },
  ja: {
    title: "アプリアイコンのバッジ",
    mode: {
      unread: "未読のチャット",
      needsYou: "対応が必要なもののみ",
      off: "オフ",
    },
    caption: {
      unread:
        "未確認の返信がある、または承認や質問があなたを待っているチャットを数えます。",
      needsYou: "入力が必要なチャット（承認、質問、未確認の失敗）を数えます。",
      off: "Amble のアイコンに数字は表示されません。",
    },
    closed: {
      title: "Amble を閉じている間",
      ios: "コンピューターからの通知で数字が更新されます。その他の変化や、通知がオフの場合は、Amble を開くと反映されます。",
      android:
        "通知が残っている間、Android はアイコンに印を付けます。数字は Amble を開くと更新されます。",
    },
    blocked: {
      title: "数字を表示できません",
      ios: "iOS の設定で Amble の通知とバッジを許可してください。",
      android:
        "このランチャーはアイコンに数字を表示しないか、Amble の通知がオフになっています。",
    },
    oldHost:
      "このコンピューターの Amble を更新すると、通知で数字が更新されます。",
  },
  ko: {
    title: "앱 아이콘 배지",
    mode: {
      unread: "읽지 않은 채팅",
      needsYou: "내 응답이 필요한 것만",
      off: "끄기",
    },
    caption: {
      unread:
        "확인하지 않은 답변이 있거나 승인 또는 질문이 기다리는 채팅을 셉니다.",
      needsYou: "입력이 필요한 채팅(승인, 질문, 확인하지 않은 실패)을 셉니다.",
      off: "Amble 아이콘에 숫자를 표시하지 않습니다.",
    },
    closed: {
      title: "Amble이 닫혀 있을 때",
      ios: "컴퓨터의 알림이 숫자를 갱신합니다. 그 밖의 변경과 알림이 꺼진 경우는 Amble을 열면 반영됩니다.",
      android:
        "알림이 남아 있는 동안 Android가 아이콘에 표시합니다. 숫자는 Amble을 열면 갱신됩니다.",
    },
    blocked: {
      title: "숫자를 표시할 수 없음",
      ios: "iOS 설정에서 Amble의 알림과 배지를 허용하세요.",
      android:
        "이 런처는 아이콘에 숫자를 표시하지 않거나 Amble 알림이 꺼져 있습니다.",
    },
    oldHost: "알림이 숫자를 갱신하도록 이 컴퓨터의 Amble을 업데이트하세요.",
  },
  "pt-BR": {
    title: "Número no ícone do app",
    mode: {
      unread: "Conversas não lidas",
      needsYou: "Só o que precisa de você",
      off: "Desativado",
    },
    caption: {
      unread:
        "Conta as conversas com uma resposta que você não viu ou com uma aprovação ou pergunta esperando.",
      needsYou:
        "Conta as conversas que precisam de você: aprovações, perguntas e falhas não vistas.",
      off: "O ícone do Amble não mostra número.",
    },
    closed: {
      title: "Com o Amble fechado",
      ios: "Os alertas de um computador atualizam o número. Outras mudanças, e tudo com os alertas desativados, aparecem ao abrir o Amble.",
      android:
        "O Android marca o ícone enquanto há um alerta esperando. O número é atualizado ao abrir o Amble.",
    },
    blocked: {
      title: "Não é possível mostrar o número",
      ios: "Permita notificações e selos do Amble nos Ajustes do iOS.",
      android:
        "Este launcher não mostra números nos ícones, ou as notificações do Amble estão desativadas.",
    },
    oldHost:
      "Atualize o Amble neste computador para que os alertas dele atualizem o número.",
  },
  ru: {
    title: "Значок на иконке приложения",
    mode: {
      unread: "Непрочитанные чаты",
      needsYou: "Только то, что ждёт вас",
      off: "Выключен",
    },
    caption: {
      unread:
        "Считает чаты с непросмотренным ответом или с ожидающим вас подтверждением или вопросом.",
      needsYou:
        "Считает чаты, где нужен ваш ответ: подтверждения, вопросы и непросмотренные ошибки.",
      off: "На иконке Amble нет числа.",
    },
    closed: {
      title: "Когда Amble закрыт",
      ios: "Число обновляют уведомления компьютера. Остальные изменения, а также всё при выключенных уведомлениях, появятся при открытии Amble.",
      android:
        "Android отмечает иконку, пока есть уведомление. Число обновляется при открытии Amble.",
    },
    blocked: {
      title: "Не удаётся показать число",
      ios: "Разрешите уведомления и значки для Amble в настройках iOS.",
      android:
        "Этот лаунчер не показывает числа на иконках, или уведомления Amble выключены.",
    },
    oldHost:
      "Обновите Amble на этом компьютере, чтобы его уведомления обновляли число.",
  },
  uk: {
    title: "Позначка на значку застосунку",
    mode: {
      unread: "Непрочитані чати",
      needsYou: "Лише те, що чекає на вас",
      off: "Вимкнено",
    },
    caption: {
      unread:
        "Рахує чати з непереглянутою відповіддю або з підтвердженням чи запитанням, що чекає на вас.",
      needsYou:
        "Рахує чати, де потрібна ваша відповідь: підтвердження, запитання та непереглянуті помилки.",
      off: "На значку Amble немає числа.",
    },
    closed: {
      title: "Коли Amble закрито",
      ios: "Число оновлюють сповіщення комп’ютера. Інші зміни, а також усе за вимкнених сповіщень, з’являться після відкриття Amble.",
      android:
        "Android позначає значок, поки є сповіщення. Число оновлюється після відкриття Amble.",
    },
    blocked: {
      title: "Не вдається показати число",
      ios: "Дозвольте сповіщення та позначки для Amble в налаштуваннях iOS.",
      android:
        "Цей лаунчер не показує чисел на значках, або сповіщення Amble вимкнено.",
    },
    oldHost:
      "Оновіть Amble на цьому комп’ютері, щоб його сповіщення оновлювали число.",
  },
  "zh-CN": {
    title: "应用图标角标",
    mode: { unread: "未读对话", needsYou: "仅需要你处理的", off: "关闭" },
    caption: {
      unread: "统计有未查看回复，或有批准请求、问题正在等你的对话。",
      needsYou: "统计需要你处理的对话：批准请求、问题和未查看的失败。",
      off: "Amble 图标不显示数字。",
    },
    closed: {
      title: "Amble 关闭时",
      ios: "电脑发来的提醒会更新数字。其他变化，以及关闭提醒时的所有变化，会在打开 Amble 后显示。",
      android:
        "有提醒待处理时，Android 会在图标上做标记。数字在打开 Amble 后更新。",
    },
    blocked: {
      title: "无法显示数字",
      ios: "请在 iOS 设置中允许 Amble 的通知和角标。",
      android: "此启动器不在应用图标上显示数字，或 Amble 的通知已关闭。",
    },
    oldHost: "请更新这台电脑上的 Amble，以便其提醒能更新数字。",
  },
  de: {
    title: "App-Symbol-Abzeichen",
    mode: {
      unread: "Ungelesene Chats",
      needsYou: "Braucht nur dich",
      off: "Aus",
    },
    caption: {
      unread:
        "Zählt die Chats, bei denen eine Antwort, die Sie nicht gesehen haben, oder bei denen eine Genehmigung oder Frage auf Sie wartet.",
      needsYou:
        "Zählt die Chats, die Ihren Input benötigen: Genehmigungen, Fragen und unsichtbare Fehler.",
      off: "Das Symbol von Amble zeigt keine Nummer.",
    },
    closed: {
      title: "Während Amble geschlossen ist",
      ios: "Die Warnungen eines Computers aktualisieren die Nummer. Andere Änderungen und alles, bei dem Warnungen deaktiviert sind, werden angezeigt, wenn Sie Amble öffnen.",
      android:
        "Android markiert das Symbol, während eine Warnung wartet. Die Nummer wird aktualisiert, wenn Sie Amble öffnen.",
    },
    blocked: {
      title: "Die Nummer kann nicht angezeigt werden",
      ios: "Erlauben Sie Benachrichtigungen und Abzeichen für Amble in den iOS-Einstellungen.",
      android:
        "Dieser Launcher zeigt keine Zahlen auf App-Symbolen an oder die Benachrichtigungen von Amble sind deaktiviert.",
    },
    oldHost:
      "Aktualisieren Sie Amble auf diesem Computer, damit seine Warnungen die Nummer aktualisieren können.",
  },
  id: {
    title: "Lencana ikon aplikasi",
    mode: {
      unread: "Obrolan yang belum dibaca",
      needsYou: "Hanya membutuhkanmu",
      off: "Mati",
    },
    caption: {
      unread:
        "Menghitung obrolan dengan balasan yang belum Anda lihat atau persetujuan atau pertanyaan menunggu Anda.",
      needsYou:
        "Menghitung obrolan yang memerlukan masukan Anda: persetujuan, pertanyaan, dan kegagalan yang tidak terlihat.",
      off: "Ikon Amble tidak menunjukkan nomor.",
    },
    closed: {
      title: "Sementara Amble ditutup",
      ios: "Peringatan komputer memperbarui nomor tersebut. Perubahan lainnya, dan apa pun yang peringatannya nonaktif, ditampilkan saat Anda membuka Amble.",
      android:
        "Android menandai ikon saat peringatan menunggu. Nomor tersebut diperbarui saat Anda membuka Amble.",
    },
    blocked: {
      title: "Nomornya tidak dapat ditampilkan",
      ios: "Izinkan notifikasi dan lencana untuk Amble di iOS Pengaturan.",
      android:
        "Peluncur ini tidak menampilkan angka pada ikon aplikasi, atau notifikasi Amble dimatikan.",
    },
    oldHost:
      "Perbarui Amble di komputer ini sehingga peringatannya dapat memperbarui nomor tersebut.",
  },
  it: {
    title: "Distintivo dell'icona dell'app",
    mode: {
      unread: "Chat non lette",
      needsYou: "Ha bisogno solo di te",
      off: "Disattivato",
    },
    caption: {
      unread:
        "Conta le chat con una risposta che non hai visto o un'approvazione o una domanda che ti aspetta.",
      needsYou:
        "Conta le chat che necessitano del tuo input: approvazioni, domande e fallimenti invisibili.",
      off: "L'icona di Amble non mostra alcun numero.",
    },
    closed: {
      title: "Mentre Amble è chiuso",
      ios: "Gli avvisi di un computer aggiornano il numero. Altre modifiche e qualsiasi cosa con avvisi disattivati ​​vengono visualizzati quando si apre Amble.",
      android:
        "Android contrassegna l'icona mentre è in attesa un avviso. Il numero si aggiorna quando si apre Amble.",
    },
    blocked: {
      title: "Il numero non può essere mostrato",
      ios: "Consenti notifiche e badge per Amble nelle Impostazioni iOS.",
      android:
        "Questo launcher non mostra i numeri sulle icone delle app oppure le notifiche di Amble sono disattivate.",
    },
    oldHost:
      "Aggiorna Amble su questo computer in modo che i suoi avvisi possano aggiornare il numero.",
  },
  pl: {
    title: "Odznaka ikony aplikacji",
    mode: {
      unread: "Nieprzeczytane czaty",
      needsYou: "Potrzebuje tylko ciebie",
      off: "Wyłączone",
    },
    caption: {
      unread:
        "Zlicza czaty z odpowiedzią, której nie widziałeś, lub oczekującą na Ciebie zgodą lub pytaniem.",
      needsYou:
        "Zlicza czaty wymagające Twojego wkładu: zatwierdzenia, pytania i niewidoczne awarie.",
      off: "Ikona Amble nie pokazuje numeru.",
    },
    closed: {
      title: "Podczas gdy Amble jest zamknięty",
      ios: "Alerty komputera aktualizują numer. Inne zmiany i wszystko, co ma wyłączone alerty, zostaną wyświetlone po otwarciu Amble.",
      android:
        "Android oznacza ikonę podczas oczekiwania na alert. Numer zostanie zaktualizowany po otwarciu Amble.",
    },
    blocked: {
      title: "Nie można wyświetlić numeru",
      ios: "Zezwól na powiadomienia i plakietki dla Amble w iOS Ustawieniach.",
      android:
        "Ten program uruchamiający nie wyświetla liczb na ikonach aplikacji lub powiadomienia Amble są wyłączone.",
    },
    oldHost:
      "Zaktualizuj Amble na tym komputerze, aby jego alerty mogły aktualizować numer.",
  },
  tr: {
    title: "Uygulama simgesi rozeti",
    mode: {
      unread: "Okunmamış sohbetler",
      needsYou: "Sadece sana ihtiyacı var",
      off: "Kapalı",
    },
    caption: {
      unread:
        "Görmediğiniz bir yanıtın veya sizi bekleyen bir onayın veya sorunun olduğu sohbetleri sayar.",
      needsYou:
        "Girişinize ihtiyaç duyan sohbetleri sayar: onaylar, sorular ve görünmeyen hatalar.",
      off: "Amble'nin simgesi hiçbir sayı göstermiyor.",
    },
    closed: {
      title: "Amble kapalıyken",
      ios: "Bir bilgisayarın uyarıları numarayı günceller. Diğer değişiklikler ve uyarıların kapalı olduğu her şey Amble'i açtığınızda gösterilir.",
      android:
        "Android bir uyarı beklerken simgeyi işaretler. Amble'i açtığınızda numara güncellenir.",
    },
    blocked: {
      title: "Numara gösterilemiyor",
      ios: "iOS Ayarlarında Amble için bildirimlere ve rozetlere izin verin.",
      android:
        "Bu başlatıcı, uygulama simgelerinde sayılar göstermiyor veya Amble'nin bildirimleri kapalı.",
    },
    oldHost:
      "Uyarıların numarayı güncelleyebilmesi için bu bilgisayardaki Amble adresini güncelleyin.",
  },
  "zh-TW": {
    title: "應用程式圖標徽章",
    mode: {
      unread: "未讀聊天記錄",
      needsYou: "只需要你一個",
      off: "關閉",
    },
    caption: {
      unread: "計算包含您未看到的回覆或等待您的批准或問題的聊天。",
      needsYou: "計算需要您輸入的聊天：批准、問題和未見的失敗。",
      off: "Amble的圖示沒有顯示數字。",
    },
    closed: {
      title: "當 Amble 關閉時",
      ios: "計算機的警報會更新該數字。其他變更以及任何警報關閉的內容都會在您開啟 Amble 時顯示。",
      android:
        "Android 標記等待警報時的圖示。當您開啟 Amble 時，該數字會更新。",
    },
    blocked: {
      title: "號碼無法顯示",
      ios: "在 iOS 設定中允許 Amble 的通知和徽章。",
      android: "此啟動器不會在應用程式圖示上顯示數字，或 Amble 的通知已關閉。",
    },
    oldHost: "更新此計算機上的 Amble，以便其警報可以更新號碼。",
  },
};
