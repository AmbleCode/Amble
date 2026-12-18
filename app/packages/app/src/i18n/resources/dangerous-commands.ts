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
    failed: "No se pudo leer el ajuste de este equipo. Vuelve a conectar e inténtalo de nuevo.",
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
    failed: "Impossible de lire le réglage de cet ordinateur. Reconnectez-vous et réessayez.",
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
    failed: "このコンピューターの設定を読み込めませんでした。再接続してもう一度お試しください。",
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
    failed: "Não foi possível ler a configuração deste computador. Reconecte e tente de novo.",
    saveFailed: "Não foi possível salvar. A configuração anterior continua valendo.",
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
    failed: "Не удалось прочитать настройку этого компьютера. Переподключитесь и повторите.",
    saveFailed: "Не удалось сохранить. Прежняя настройка продолжает действовать.",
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
    failed: "Не вдалося прочитати налаштування цього комп’ютера. Перепідключіться і повторіть.",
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
    message: "无法挽回的命令将不再等待你的批准。它们会显示为警告，由智能体的批准模式决定。",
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
};
