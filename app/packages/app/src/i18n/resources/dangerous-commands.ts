import type { SupportedLocale } from "../locales";

// The owner's dangerous-command check (ADR-0230) in the selected computer's Settings. Copy states
// what is covered, the limits, and every state the host can report: on, off, the environment
// variable, and an unreadable file. Turning it off asks for confirmation in the component.
const en = {
  title: "Dangerous command check",
  hint: "Asks before irreversible commands. Non-Claude agents are covered only when they ask permission. Not a sandbox.",
  examples:
    "For example, deleting a drive or your home folder, formatting a disk, wiping a device or shutting down.",
  status: {
    loading: "Loading this computer’s setting…",
    off: "Off. Irreversible commands show a warning; your agent’s approval mode decides.",
    environmentOff:
      "Set by AMBLE_DANGEROUS_COMMAND_FLOOR=off on this computer. Remove it to use this switch.",
    unreadable:
      "Amble could not read dangerous-commands.json on this computer, so the check stays on and the file is not changed.",
    failed: "Could not read this computer’s setting. Reconnect and try again.",
    saveFailed: "Could not save. The previous setting is still in effect.",
  },
  confirm: {
    title: "Turn off the dangerous command check?",
    message:
      "Commands with no way back will no longer wait for your approval. They will show a warning, and your agent’s own approval mode decides.",
    action: "Turn off check",
  },
  retry: "Try again",
};

type Copy = typeof en;

const ar: Copy = {
  title: "فحص الأوامر الخطرة",
  hint: "يسأل قبل الأوامر التي لا رجعة فيها. الوكلاء غير Claude يشملهم ذلك فقط حين يطلبون الإذن. ليس صندوقًا معزولًا.",
  examples: "مثل حذف قرص أو مجلد المنزل، أو تهيئة قرص، أو محو جهاز، أو إيقاف التشغيل.",
  status: {
    loading: "جارٍ تحميل إعداد هذا الكمبيوتر…",
    off: "متوقف. تظهر الأوامر التي لا رجعة فيها كتحذير ويقرر وضع الموافقة الخاص بوكيلك.",
    environmentOff:
      "مضبوط بواسطة AMBLE_DANGEROUS_COMMAND_FLOOR=off على هذا الكمبيوتر. أزله لاستخدام هذا المفتاح.",
    unreadable:
      "تعذّر على Amble قراءة dangerous-commands.json على هذا الكمبيوتر، لذا يبقى الفحص مفعّلًا ولا يتغيّر الملف.",
    failed: "تعذّرت قراءة إعداد هذا الكمبيوتر. أعد الاتصال وحاول مجددًا.",
    saveFailed: "تعذّر الحفظ. لا يزال الإعداد السابق ساريًا.",
  },
  confirm: {
    title: "إيقاف فحص الأوامر الخطرة؟",
    message:
      "لن تنتظر الأوامر التي لا رجعة فيها موافقتك بعد الآن. ستظهر كتحذير ويقرر وضع الموافقة الخاص بوكيلك.",
    action: "إيقاف الفحص",
  },
  retry: "حاول مجددًا",
};

const es: Copy = {
  title: "Comprobación de comandos peligrosos",
  hint: "Pregunta antes de comandos irreversibles. Los agentes que no son Claude, solo si piden permiso. No es un entorno aislado.",
  examples:
    "Por ejemplo, borrar una unidad o tu carpeta personal, formatear un disco, borrar un dispositivo o apagarlo.",
  status: {
    loading: "Cargando el ajuste de este equipo…",
    off: "Desactivada. Los comandos irreversibles muestran un aviso; decide el modo de aprobación de tu agente.",
    environmentOff:
      "Fijado por AMBLE_DANGEROUS_COMMAND_FLOOR=off en este equipo. Quítala para usar este interruptor.",
    unreadable:
      "Amble no pudo leer dangerous-commands.json en este equipo, así que la comprobación sigue activa y el archivo no se modifica.",
    failed:
      "No se pudo leer el ajuste de este equipo. Vuelve a conectar e inténtalo de nuevo.",
    saveFailed: "No se pudo guardar. El ajuste anterior sigue vigente.",
  },
  confirm: {
    title: "¿Desactivar la comprobación de comandos peligrosos?",
    message:
      "Los comandos sin vuelta atrás ya no esperarán tu aprobación. Mostrarán un aviso y decidirá el modo de aprobación de tu agente.",
    action: "Desactivar comprobación",
  },
  retry: "Reintentar",
};

const fr: Copy = {
  title: "Contrôle des commandes dangereuses",
  hint: "Demande avant les commandes irréversibles. Agents autres que Claude : seulement s’ils demandent la permission. Pas un bac à sable.",
  examples:
    "Par exemple, supprimer un disque ou votre dossier personnel, formater un disque, effacer un appareil ou l’éteindre.",
  status: {
    loading: "Chargement du réglage de cet ordinateur…",
    off: "Désactivé. Les commandes irréversibles affichent un avertissement ; le mode d’approbation de l’agent décide.",
    environmentOff:
      "Défini par AMBLE_DANGEROUS_COMMAND_FLOOR=off sur cet ordinateur. Retirez-la pour utiliser ce réglage.",
    unreadable:
      "Amble n’a pas pu lire dangerous-commands.json sur cet ordinateur ; le contrôle reste actif et le fichier n’est pas modifié.",
    failed:
      "Impossible de lire le réglage de cet ordinateur. Reconnectez-vous et réessayez.",
    saveFailed: "Impossible d’enregistrer. Le réglage précédent reste actif.",
  },
  confirm: {
    title: "Désactiver le contrôle des commandes dangereuses ?",
    message:
      "Les commandes sans retour possible n’attendront plus votre approbation. Elles afficheront un avertissement et le mode d’approbation de votre agent décidera.",
    action: "Désactiver le contrôle",
  },
  retry: "Réessayer",
};

const ja: Copy = {
  title: "危険なコマンドの確認",
  hint: "元に戻せないコマンドの前に確認します。Claude 以外のエージェントは許可を求めるときだけ対象です。サンドボックスではありません。",
  examples:
    "例：ドライブやホームフォルダーの削除、ディスクのフォーマット、デバイスの消去、シャットダウン。",
  status: {
    loading: "このコンピューターの設定を読み込み中…",
    off: "オフ。元に戻せないコマンドは警告を表示し、エージェントの承認モードが判断します。",
    environmentOff:
      "このコンピューターの AMBLE_DANGEROUS_COMMAND_FLOOR=off で設定されています。このスイッチを使うには外してください。",
    unreadable:
      "このコンピューターの dangerous-commands.json を Amble が読めませんでした。確認はオンのままで、ファイルは変更されません。",
    failed:
      "このコンピューターの設定を読み込めませんでした。再接続してもう一度お試しください。",
    saveFailed: "保存できませんでした。以前の設定が有効なままです。",
  },
  confirm: {
    title: "危険なコマンドの確認をオフにしますか？",
    message:
      "元に戻せないコマンドは承認を待たなくなります。警告として表示され、エージェントの承認モードが判断します。",
    action: "確認をオフにする",
  },
  retry: "再試行",
};

const ko: Copy = {
  title: "위험한 명령 확인",
  hint: "되돌릴 수 없는 명령 전에 확인합니다. Claude 외 에이전트는 권한을 요청할 때만 적용됩니다. 샌드박스가 아닙니다.",
  examples: "예: 드라이브나 홈 폴더 삭제, 디스크 포맷, 장치 지우기, 종료.",
  status: {
    loading: "이 컴퓨터의 설정을 불러오는 중…",
    off: "꺼짐. 되돌릴 수 없는 명령은 경고를 표시하며 에이전트의 승인 모드가 결정합니다.",
    environmentOff:
      "이 컴퓨터의 AMBLE_DANGEROUS_COMMAND_FLOOR=off 로 설정되어 있습니다. 이 스위치를 사용하려면 제거하세요.",
    unreadable:
      "이 컴퓨터의 dangerous-commands.json 을 Amble이 읽지 못했습니다. 확인은 켜진 상태로 유지되고 파일은 변경되지 않습니다.",
    failed: "이 컴퓨터의 설정을 읽지 못했습니다. 다시 연결한 뒤 재시도하세요.",
    saveFailed: "저장하지 못했습니다. 이전 설정이 그대로 적용됩니다.",
  },
  confirm: {
    title: "위험한 명령 확인을 끌까요?",
    message:
      "되돌릴 수 없는 명령이 더 이상 승인을 기다리지 않습니다. 경고로 표시되며 에이전트의 승인 모드가 결정합니다.",
    action: "확인 끄기",
  },
  retry: "다시 시도",
};

const ptBR: Copy = {
  title: "Verificação de comandos perigosos",
  hint: "Pergunta antes de comandos irreversíveis. Agentes além do Claude, só quando pedem permissão. Não é um sandbox.",
  examples:
    "Por exemplo, apagar uma unidade ou sua pasta pessoal, formatar um disco, apagar um dispositivo ou desligá-lo.",
  status: {
    loading: "Carregando a configuração deste computador…",
    off: "Desativada. Comandos irreversíveis mostram um aviso; o modo de aprovação do seu agente decide.",
    environmentOff:
      "Definido por AMBLE_DANGEROUS_COMMAND_FLOOR=off neste computador. Remova-a para usar este botão.",
    unreadable:
      "O Amble não conseguiu ler dangerous-commands.json neste computador; a verificação continua ativa e o arquivo não é alterado.",
    failed:
      "Não foi possível ler a configuração deste computador. Reconecte e tente de novo.",
    saveFailed:
      "Não foi possível salvar. A configuração anterior continua valendo.",
  },
  confirm: {
    title: "Desativar a verificação de comandos perigosos?",
    message:
      "Comandos sem volta não vão mais aguardar sua aprovação. Eles mostrarão um aviso e o modo de aprovação do seu agente decide.",
    action: "Desativar verificação",
  },
  retry: "Tentar de novo",
};

const ru: Copy = {
  title: "Проверка опасных команд",
  hint: "Спрашивает перед необратимыми командами. Агенты кроме Claude — только когда запрашивают разрешение. Не песочница.",
  examples:
    "Например, удаление диска или домашней папки, форматирование диска, стирание устройства или выключение.",
  status: {
    loading: "Загрузка настройки этого компьютера…",
    off: "Выключена. Необратимые команды показывают предупреждение; решает режим подтверждений агента.",
    environmentOff:
      "Задано AMBLE_DANGEROUS_COMMAND_FLOOR=off на этом компьютере. Удалите переменную, чтобы использовать переключатель.",
    unreadable:
      "Amble не удалось прочитать dangerous-commands.json на этом компьютере, поэтому проверка остаётся включённой, а файл не изменяется.",
    failed:
      "Не удалось прочитать настройку этого компьютера. Переподключитесь и повторите.",
    saveFailed:
      "Не удалось сохранить. Прежняя настройка продолжает действовать.",
  },
  confirm: {
    title: "Выключить проверку опасных команд?",
    message:
      "Команды без пути назад больше не будут ждать вашего подтверждения. Они покажутся как предупреждение, а решение примет режим подтверждений агента.",
    action: "Выключить проверку",
  },
  retry: "Повторить",
};

const uk: Copy = {
  title: "Перевірка небезпечних команд",
  hint: "Запитує перед незворотними командами. Агенти, крім Claude, — лише коли просять дозвіл. Не пісочниця.",
  examples:
    "Наприклад, видалення диска чи домашньої теки, форматування диска, стирання пристрою або вимкнення.",
  status: {
    loading: "Завантаження налаштування цього комп’ютера…",
    off: "Вимкнено. Незворотні команди показують попередження; вирішує режим підтверджень агента.",
    environmentOff:
      "Задано AMBLE_DANGEROUS_COMMAND_FLOOR=off на цьому комп’ютері. Видаліть змінну, щоб користуватися перемикачем.",
    unreadable:
      "Amble не вдалося прочитати dangerous-commands.json на цьому комп’ютері, тому перевірка лишається увімкненою, а файл не змінюється.",
    failed:
      "Не вдалося прочитати налаштування цього комп’ютера. Перепідключіться і повторіть.",
    saveFailed: "Не вдалося зберегти. Попереднє налаштування далі діє.",
  },
  confirm: {
    title: "Вимкнути перевірку небезпечних команд?",
    message:
      "Команди без шляху назад більше не чекатимуть вашого підтвердження. Вони показуватимуться як попередження, а рішення ухвалить режим підтверджень агента.",
    action: "Вимкнути перевірку",
  },
  retry: "Повторити",
};

const zhCN: Copy = {
  title: "危险命令检查",
  hint: "执行无法挽回的命令前先询问。Claude 以外的智能体仅在其请求权限时受检查。这不是沙箱。",
  examples: "例如删除磁盘或主文件夹、格式化磁盘、擦除设备或关机。",
  status: {
    loading: "正在加载这台电脑的设置…",
    off: "已关闭。无法挽回的命令会显示警告，由智能体的批准模式决定。",
    environmentOff:
      "由这台电脑上的 AMBLE_DANGEROUS_COMMAND_FLOOR=off 设定。移除该变量后即可使用此开关。",
    unreadable:
      "Amble 无法读取这台电脑上的 dangerous-commands.json，因此检查保持开启，文件未被更改。",
    failed: "无法读取这台电脑的设置。请重新连接后重试。",
    saveFailed: "无法保存。先前的设置仍然有效。",
  },
  confirm: {
    title: "关闭危险命令检查？",
    message:
      "无法挽回的命令将不再等待你的批准。它们会显示为警告，由智能体的批准模式决定。",
    action: "关闭检查",
  },
  retry: "重试",
};

export const dangerousCommandsResources: Record<SupportedLocale, Copy> = {
  en,
  ar,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
  de: {
    title: "Gefährlicher Befehlscheck",
    hint: "Dieser Computer fragt vor einem Befehl nach, ohne dass es ein Zurück gibt, z. B. dem Löschen eines Laufwerks oder Ihres Home-Ordners, dem Formatieren einer Festplatte, dem Löschen eines Geräts oder dem Herunterfahren. Claude fragt, bevor der Befehl ausgeführt wird; andere Agenten nur, wenn sie um Erlaubnis bitten. Dies ist keine Sandbox.",
    status: {
      loading: "Die Einstellungen dieses Computers werden geladen …",
      on: "An. Diese Befehle warten in jedem Agentenmodus auf eine einmalige Genehmigung.",
      off: "Aus. Diese Befehle zeigen eine Warnung an und der Genehmigungsmodus Ihres Agenten entscheidet.",
      environmentOff:
        "Aus, eingestellt durch AMBLE_DANGEROUS_COMMAND_FLOOR=off auf diesem Computer. Entfernen Sie diese Variable, um diesen Schalter zu verwenden.",
      unreadable:
        "Amble konnte gefährliche-commands.json auf diesem Computer nicht lesen, daher bleibt die Prüfung bestehen und die Datei wird nicht geändert.",
      failed:
        "Die Einstellungen dieses Computers konnten nicht gelesen werden. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut.",
      saveFailed:
        "Konnte nicht gespeichert werden. Die vorherige Einstellung ist weiterhin wirksam.",
    },
    confirm: {
      title: "Die Prüfung auf gefährliche Befehle ausschalten?",
      message:
        "Befehle, für die es kein Zurück gibt, warten nicht länger auf Ihre Genehmigung. Sie zeigen eine Warnung an und der Genehmigungsmodus Ihres Agenten entscheidet.",
      action: "Schalten Sie die Prüfung aus",
    },
    retry: "Erneut versuchen",
  },
  id: {
    title: "Pemeriksaan perintah berbahaya",
    hint: "Komputer ini menanyakan perintah sebelumnya tanpa jalan kembali, seperti menghapus drive atau folder utama Anda, memformat disk, menghapus perangkat, atau mematikan. Claude bertanya sebelum perintah dijalankan; agen lain hanya ketika mereka meminta izin. Ini bukan kotak pasir.",
    status: {
      loading: "Memuat pengaturan komputer ini…",
      on: "Pada. Perintah ini menunggu persetujuan satu kali di setiap mode agen.",
      off: "Mati. Perintah ini menampilkan peringatan dan mode persetujuan agen Anda yang menentukan.",
      environmentOff:
        "Nonaktif, disetel pada AMBLE_DANGEROUS_COMMAND_FLOOR=nonaktif pada komputer ini. Hapus variabel itu untuk menggunakan saklar ini.",
      unreadable:
        "Amble tidak dapat membaca berbahaya-commands.json di komputer ini, jadi pemeriksaan tetap aktif dan file tidak diubah.",
      failed:
        "Tidak dapat membaca setelan komputer ini. Hubungkan kembali dan coba lagi.",
      saveFailed: "Tidak dapat menyimpan. Pengaturan sebelumnya masih berlaku.",
    },
    confirm: {
      title: "Matikan pemeriksaan perintah berbahaya?",
      message:
        "Perintah tanpa jalan kembali tidak akan lagi menunggu persetujuan Anda. Mereka akan menampilkan peringatan, dan mode persetujuan agen Anda sendiri yang memutuskan.",
      action: "Matikan centang",
    },
    retry: "Coba lagi",
  },
  it: {
    title: "Controllo dei comandi pericoloso",
    hint: "Questo computer richiede prima un comando senza possibilità di ritorno, come l'eliminazione di un'unità o la cartella Inizio, la formattazione di un disco, la cancellazione dei dati di un dispositivo o lo spegnimento. Claude chiede prima dell'esecuzione del comando; altri agenti solo quando chiedono il permesso. Questa non è una sandbox.",
    status: {
      loading: "Caricamento delle impostazioni di questo computer…",
      on: "SU. Questi comandi attendono l'approvazione una tantum in ogni modalità agente.",
      off: "Spento. Questi comandi mostrano un avviso e la modalità di approvazione del tuo agente decide.",
      environmentOff:
        "Disattivato, impostato da AMBLE_DANGEROUS_COMMAND_FLOOR=disattivato su questo computer. Rimuovi quella variabile per utilizzare questa opzione.",
      unreadable:
        "Amble non è riuscito a leggere Dangerous-Commands.json su questo computer, quindi il controllo rimane attivo e il file non viene modificato.",
      failed:
        "Impossibile leggere le impostazioni di questo computer. Riconnettiti e riprova.",
      saveFailed:
        "Impossibile salvare. L'impostazione precedente è ancora in vigore.",
    },
    confirm: {
      title: "Disattivare il controllo dei comandi pericolosi?",
      message:
        "I comandi senza ritorno non attenderanno più la tua approvazione. Mostreranno un avviso e la modalità di approvazione del tuo agente deciderà.",
      action: "Disattiva il controllo",
    },
    retry: "Riprova",
  },
  pl: {
    title: "Niebezpieczna kontrola poleceń",
    hint: "Ten komputer pyta przed poleceniem, z którego nie ma odwrotu, takim jak usunięcie dysku lub folderu domowego, sformatowanie dysku, wyczyszczenie urządzenia lub wyłączenie. Claude pyta przed wykonaniem polecenia; innym agentom tylko wtedy, gdy poproszą o pozwolenie. To nie jest piaskownica.",
    status: {
      loading: "Ładowanie ustawień tego komputera…",
      on: "NA. Polecenia te czekają na jednorazowe zatwierdzenie w każdym trybie agenta.",
      off: "Wyłączony. Polecenia te wyświetlają ostrzeżenie i decyduje tryb zatwierdzania agenta.",
      environmentOff:
        "Wyłączone, ustawione przez AMBLE_DANGEROUS_COMMAND_FLOOR=wyłączone na tym komputerze. Usuń tę zmienną, aby użyć tego przełącznika.",
      unreadable:
        "Amble nie mógł odczytać pliku niebezpieczne-polecenia.json na tym komputerze, więc zaznaczenie pozostaje włączone, a plik nie jest zmieniany.",
      failed:
        "Nie można odczytać ustawień tego komputera. Połącz się ponownie i spróbuj ponownie.",
      saveFailed:
        "Nie udało się zapisać. Poprzednie ustawienie nadal obowiązuje.",
    },
    confirm: {
      title: "Wyłączyć sprawdzanie niebezpiecznych poleceń?",
      message:
        "Polecenia, bez których nie ma odwrotu, nie będą już czekać na Twoją akceptację. Wyświetlą ostrzeżenie, a o tym zadecyduje tryb zatwierdzania Twojego agenta.",
      action: "Wyłącz sprawdzanie",
    },
    retry: "Spróbuj ponownie",
  },
  tr: {
    title: "Tehlikeli komut kontrolü",
    hint: "Bu bilgisayar, bir sürücüyü veya ana klasörünüzü silmek, bir diski biçimlendirmek, bir aygıtı silmek veya kapatmak gibi geri dönüşü olmayan bir komuttan önce sorar. Claude komut çalıştırılmadan önce sorar; diğer ajanlar yalnızca izin istediklerinde. Bu bir korumalı alan değil.",
    status: {
      loading: "Bu bilgisayarın ayarı yükleniyor…",
      on: "Açık. Bu komutlar her etmen modunda tek seferlik onay bekler.",
      off: "Kapalı. Bu komutlar bir uyarı verir ve temsilcinizin onay moduna karar verir.",
      environmentOff:
        "Kapalı, bu bilgisayarda AMBLE_DANGEROUS_COMMAND_FLOOR=kapalı olarak ayarlandı. Bu anahtarı kullanmak için söz konusu değişkeni kaldırın.",
      unreadable:
        "Amble bu bilgisayarda tehlikeli-commands.json dosyasını okuyamadı, dolayısıyla kontrol açık kalıyor ve dosya değiştirilmiyor.",
      failed:
        "Bu bilgisayarın ayarı okunamadı. Yeniden bağlanın ve tekrar deneyin.",
      saveFailed: "Kaydedilemedi. Önceki ayar hâlâ geçerlidir.",
    },
    confirm: {
      title: "Tehlikeli komut kontrolü kapatılsın mı?",
      message:
        "Geri dönüşü olmayan komutlar artık onayınızı beklemeyecek. Bir uyarı gösterecekler ve temsilcinizin kendi onay modu karar verecek.",
      action: "Kontrolü kapat",
    },
    retry: "Yeniden Dene",
  },
  "zh-TW": {
    title: "危險命令檢查",
    hint: "這台電腦會在執行命令前詢問且無法返回，例如刪除磁碟機或主資料夾、格式化磁碟、擦除裝置或關閉。 Claude 在命令運行之前詢問；其他代理人僅在徵得許可後才可使用。這不是沙箱。",
    status: {
      loading: "正在載入這台計算機的設定...",
      on: "在。這些命令在每種代理模式下等待一次性批准。",
      off: "離開。這些命令會顯示警告，並由您的代理程式的核准模式決定。",
      environmentOff:
        "關閉，在此電腦上透過 AMBLE_DANGEROUS_COMMAND_FLOOR=off 設定。刪除該變數以使用此開關。",
      unreadable:
        "Amble 無法在此電腦上讀取危險命令.json，因此檢查保持開啟狀態並且檔案不會更改。",
      failed: "無法讀取這台計算機的設定。重新連線並重試。",
      saveFailed: "無法保存。之前的設定仍然有效。",
    },
    confirm: {
      title: "關閉危險命令檢查？",
      message:
        "沒有回頭路的命令將不再等待你的批准。他們會顯示警告，並由您的代理商自己的批准模式決定。",
      action: "關閉檢查",
    },
    retry: "再試一次",
  },
};
