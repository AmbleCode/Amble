/**
 * Moving a Bot's schedules and memory to another computer, for every supported locale. `{{from}}`
 * and `{{to}}` are computer names: shown as they are, never translated. Bot stays "Bot".
 */
export const botsMoveDataResources = {
  en: {
    action: "Move schedules and memory from {{from}}",
    hint: "To {{to}}. You see what changes first.",
    confirmTitle: "Move to {{to}}?",
    confirmMessage:
      "Scheduled runs moving: {{schedules}} (paused on {{from}}). Memories copied: {{memories}}. Staying on {{from}}: {{staying}}. Passwords and keys are not copied; sign in to connected apps again on {{to}}.",
    confirm: "Move",
    cancel: "Cancel",
    needsChat: "Send this Bot a message on {{to}} first.",
    nothing: "Nothing to move from {{from}}.",
    onlyStaying: "Schedules that can't move are still running on {{from}}: {{staying}}.",
    done: "Moved. Scheduled runs: {{schedules}}. Memories: {{memories}}.",
    partly:
      "Partly moved. Scheduled runs: {{schedules}}. Memories: {{memories}}. Not moved: {{failed}}. Check schedules on {{from}}.",
    unreadable: "Couldn't read {{from}} or {{to}}. Check that both are connected.",
  },
  ar: {
    action: "نقل الجداول والذاكرة من {{from}}",
    hint: "إلى {{to}}. سترى التغييرات أولاً.",
    confirmTitle: "النقل إلى {{to}}؟",
    confirmMessage:
      "التشغيلات المجدولة المنقولة: {{schedules}} (تُوقف على {{from}}). الذكريات المنسوخة: {{memories}}. تبقى على {{from}}: {{staying}}. لا تُنسخ كلمات المرور والمفاتيح؛ سجّل الدخول إلى التطبيقات المتصلة من جديد على {{to}}.",
    confirm: "نقل",
    cancel: "إلغاء",
    needsChat: "أرسل رسالة إلى هذا الـ Bot على {{to}} أولاً.",
    nothing: "لا يوجد ما يُنقل من {{from}}.",
    onlyStaying: "جداول لا يمكن نقلها وما زالت تعمل على {{from}}: {{staying}}.",
    done: "تم النقل. التشغيلات المجدولة: {{schedules}}. الذكريات: {{memories}}.",
    partly:
      "نُقل جزئياً. التشغيلات المجدولة: {{schedules}}. الذكريات: {{memories}}. لم يُنقل: {{failed}}. راجع الجداول على {{from}}.",
    unreadable: "تعذّرت قراءة {{from}} أو {{to}}. تأكد من اتصال كليهما.",
  },
  es: {
    action: "Mover programaciones y memoria desde {{from}}",
    hint: "A {{to}}. Antes verás qué cambia.",
    confirmTitle: "¿Mover a {{to}}?",
    confirmMessage:
      "Ejecuciones programadas que se mueven: {{schedules}} (se pausan en {{from}}). Memorias copiadas: {{memories}}. Se quedan en {{from}}: {{staying}}. No se copian contraseñas ni claves; vuelve a iniciar sesión en las apps conectadas en {{to}}.",
    confirm: "Mover",
    cancel: "Cancelar",
    needsChat: "Envía primero un mensaje a este Bot en {{to}}.",
    nothing: "No hay nada que mover desde {{from}}.",
    onlyStaying: "Programaciones que no se pueden mover y siguen activas en {{from}}: {{staying}}.",
    done: "Movido. Ejecuciones programadas: {{schedules}}. Memorias: {{memories}}.",
    partly:
      "Movido en parte. Ejecuciones programadas: {{schedules}}. Memorias: {{memories}}. Sin mover: {{failed}}. Revisa las programaciones en {{from}}.",
    unreadable: "No se pudo leer {{from}} o {{to}}. Comprueba que ambos estén conectados.",
  },
  fr: {
    action: "Déplacer les planifications et la mémoire depuis {{from}}",
    hint: "Vers {{to}}. Vous voyez d’abord ce qui change.",
    confirmTitle: "Déplacer vers {{to}} ?",
    confirmMessage:
      "Exécutions planifiées déplacées : {{schedules}} (mises en pause sur {{from}}). Souvenirs copiés : {{memories}}. Restent sur {{from}} : {{staying}}. Les mots de passe et les clés ne sont pas copiés ; reconnectez les applications sur {{to}}.",
    confirm: "Déplacer",
    cancel: "Annuler",
    needsChat: "Envoyez d’abord un message à ce Bot sur {{to}}.",
    nothing: "Rien à déplacer depuis {{from}}.",
    onlyStaying:
      "Planifications impossibles à déplacer, toujours actives sur {{from}} : {{staying}}.",
    done: "Déplacé. Exécutions planifiées : {{schedules}}. Souvenirs : {{memories}}.",
    partly:
      "Déplacé en partie. Exécutions planifiées : {{schedules}}. Souvenirs : {{memories}}. Non déplacés : {{failed}}. Vérifiez les planifications sur {{from}}.",
    unreadable: "Lecture de {{from}} ou {{to}} impossible. Vérifiez qu’ils sont connectés.",
  },
  ja: {
    action: "{{from}} からスケジュールとメモリを移動",
    hint: "移動先は {{to}} です。先に変更内容を確認できます。",
    confirmTitle: "{{to}} に移動しますか？",
    confirmMessage:
      "移動する定期実行: {{schedules}}（{{from}} では一時停止）。コピーするメモリ: {{memories}}。{{from}} に残るもの: {{staying}}。パスワードとキーはコピーされません。{{to}} で接続アプリに再度サインインしてください。",
    confirm: "移動",
    cancel: "キャンセル",
    needsChat: "先に {{to}} でこの Bot にメッセージを送ってください。",
    nothing: "{{from}} から移動するものはありません。",
    onlyStaying: "移動できないスケジュールは {{from}} で実行が続きます: {{staying}}。",
    done: "移動しました。定期実行: {{schedules}}。メモリ: {{memories}}。",
    partly:
      "一部を移動しました。定期実行: {{schedules}}。メモリ: {{memories}}。未移動: {{failed}}。{{from}} のスケジュールを確認してください。",
    unreadable: "{{from}} または {{to}} を読み取れません。両方の接続を確認してください。",
  },
  ko: {
    action: "{{from}}에서 일정과 메모리 옮기기",
    hint: "{{to}}(으)로 옮깁니다. 먼저 변경 내용을 보여 줍니다.",
    confirmTitle: "{{to}}(으)로 옮길까요?",
    confirmMessage:
      "옮기는 예약 실행: {{schedules}} ({{from}}에서는 일시 중지). 복사하는 메모리: {{memories}}. {{from}}에 남는 항목: {{staying}}. 비밀번호와 키는 복사되지 않습니다. {{to}}에서 연결된 앱에 다시 로그인하세요.",
    confirm: "옮기기",
    cancel: "취소",
    needsChat: "먼저 {{to}}에서 이 Bot에게 메시지를 보내세요.",
    nothing: "{{from}}에서 옮길 항목이 없습니다.",
    onlyStaying: "옮길 수 없는 일정은 {{from}}에서 계속 실행됩니다: {{staying}}.",
    done: "옮겼습니다. 예약 실행: {{schedules}}. 메모리: {{memories}}.",
    partly:
      "일부만 옮겼습니다. 예약 실행: {{schedules}}. 메모리: {{memories}}. 옮기지 못함: {{failed}}. {{from}}의 일정을 확인하세요.",
    unreadable: "{{from}} 또는 {{to}}을(를) 읽지 못했습니다. 둘 다 연결되어 있는지 확인하세요.",
  },
  "pt-BR": {
    action: "Mover agendamentos e memória de {{from}}",
    hint: "Para {{to}}. Você vê o que muda antes.",
    confirmTitle: "Mover para {{to}}?",
    confirmMessage:
      "Execuções agendadas movidas: {{schedules}} (pausadas em {{from}}). Memórias copiadas: {{memories}}. Ficam em {{from}}: {{staying}}. Senhas e chaves não são copiadas; entre de novo nos apps conectados em {{to}}.",
    confirm: "Mover",
    cancel: "Cancelar",
    needsChat: "Envie primeiro uma mensagem a este Bot em {{to}}.",
    nothing: "Nada para mover de {{from}}.",
    onlyStaying: "Agendamentos que não podem ser movidos seguem ativos em {{from}}: {{staying}}.",
    done: "Movido. Execuções agendadas: {{schedules}}. Memórias: {{memories}}.",
    partly:
      "Movido em parte. Execuções agendadas: {{schedules}}. Memórias: {{memories}}. Não movidos: {{failed}}. Confira os agendamentos em {{from}}.",
    unreadable: "Não foi possível ler {{from}} ou {{to}}. Veja se os dois estão conectados.",
  },
  ru: {
    action: "Перенести расписания и память с {{from}}",
    hint: "На {{to}}. Сначала вы увидите, что изменится.",
    confirmTitle: "Перенести на {{to}}?",
    confirmMessage:
      "Переносимые запуски по расписанию: {{schedules}} (на {{from}} приостанавливаются). Копируемые воспоминания: {{memories}}. Останутся на {{from}}: {{staying}}. Пароли и ключи не копируются; заново войдите в подключённые приложения на {{to}}.",
    confirm: "Перенести",
    cancel: "Отмена",
    needsChat: "Сначала отправьте этому Bot сообщение на {{to}}.",
    nothing: "С {{from}} нечего переносить.",
    onlyStaying:
      "Расписания, которые нельзя перенести, продолжают работать на {{from}}: {{staying}}.",
    done: "Перенесено. Запуски по расписанию: {{schedules}}. Воспоминания: {{memories}}.",
    partly:
      "Перенесено частично. Запуски по расписанию: {{schedules}}. Воспоминания: {{memories}}. Не перенесено: {{failed}}. Проверьте расписания на {{from}}.",
    unreadable: "Не удалось прочитать {{from}} или {{to}}. Проверьте, что оба подключены.",
  },
  uk: {
    action: "Перенести розклади й пам’ять з {{from}}",
    hint: "На {{to}}. Спершу ви побачите, що зміниться.",
    confirmTitle: "Перенести на {{to}}?",
    confirmMessage:
      "Запуски за розкладом, що переносяться: {{schedules}} (на {{from}} призупиняються). Скопійовані спогади: {{memories}}. Залишаться на {{from}}: {{staying}}. Паролі та ключі не копіюються; увійдіть у підключені застосунки на {{to}} знову.",
    confirm: "Перенести",
    cancel: "Скасувати",
    needsChat: "Спочатку надішліть цьому Bot повідомлення на {{to}}.",
    nothing: "З {{from}} нічого переносити.",
    onlyStaying: "Розклади, які не можна перенести, і далі працюють на {{from}}: {{staying}}.",
    done: "Перенесено. Запуски за розкладом: {{schedules}}. Спогади: {{memories}}.",
    partly:
      "Перенесено частково. Запуски за розкладом: {{schedules}}. Спогади: {{memories}}. Не перенесено: {{failed}}. Перевірте розклади на {{from}}.",
    unreadable: "Не вдалося прочитати {{from}} або {{to}}. Перевірте, чи обидва підключені.",
  },
  "zh-CN": {
    action: "从 {{from}} 移动定时任务和记忆",
    hint: "移到 {{to}}。会先显示将要发生的变化。",
    confirmTitle: "移到 {{to}}？",
    confirmMessage:
      "移动的定时运行：{{schedules}}（在 {{from}} 上暂停）。复制的记忆：{{memories}}。留在 {{from}}：{{staying}}。不会复制密码和密钥；请在 {{to}} 上重新登录已连接的应用。",
    confirm: "移动",
    cancel: "取消",
    needsChat: "请先在 {{to}} 上给这个 Bot 发一条消息。",
    nothing: "{{from}} 上没有可移动的内容。",
    onlyStaying: "无法移动的定时任务仍在 {{from}} 上运行：{{staying}}。",
    done: "已移动。定时运行：{{schedules}}。记忆：{{memories}}。",
    partly:
      "部分已移动。定时运行：{{schedules}}。记忆：{{memories}}。未移动：{{failed}}。请检查 {{from}} 上的定时任务。",
    unreadable: "无法读取 {{from}} 或 {{to}}。请确认两台电脑都已连接。",
  },
};
