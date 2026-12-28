/**
 * Erasing a Bot's computer, for every supported locale. `{{bot}}` and `{{computer}}` are names: shown
 * as they are, never translated. Bot stays "Bot".
 */
export const botsEraseComputerResources = {
  en: {
    action: "Erase {{bot}}’s computer",
    hint: "Delete its files on {{computer}} and start fresh.",
    confirmTitle: "Erase {{bot}}’s computer?",
    confirmMessage:
      "Every file in {{bot}}’s own folder on {{computer}} is deleted for good. Work going on there stops first. Chats, memory, skills and schedules stay. Website sign-ins in the browser are shared between Bots, so they stay too.",
    confirm: "Erase",
    cancel: "Cancel",
    erasing: "Erasing…",
    done: "{{bot}}’s computer on {{computer}} is erased.",
    empty: "There was nothing to erase on {{computer}}.",
    partly:
      "Some files could not be deleted: {{remaining}}. Close the programs using them and try again.",
    busy: "{{bot}}’s work could not be stopped, so nothing was deleted. Try again.",
    failed: "Couldn’t erase {{bot}}’s computer ({{code}}).",
  },
  ar: {
    action: "مسح حاسوب {{bot}}",
    hint: "احذف ملفاته على {{computer}} وابدأ من جديد.",
    confirmTitle: "هل تريد مسح حاسوب {{bot}}؟",
    confirmMessage:
      "ستُحذف نهائياً كل الملفات في مجلد {{bot}} الخاص على {{computer}}. يتوقف العمل الجاري هناك أولاً. تبقى المحادثات والذاكرة والمهارات والجداول. عمليات تسجيل الدخول إلى المواقع في المتصفح مشتركة بين الـ Bots، لذا تبقى أيضاً.",
    confirm: "مسح",
    cancel: "إلغاء",
    erasing: "جارٍ المسح…",
    done: "تم مسح حاسوب {{bot}} على {{computer}}.",
    empty: "لم يكن هناك ما يُمسح على {{computer}}.",
    partly: "تعذّر حذف بعض الملفات: {{remaining}}. أغلق البرامج التي تستخدمها وحاول مرة أخرى.",
    busy: "تعذّر إيقاف عمل {{bot}}، لذا لم يُحذف شيء. حاول مرة أخرى.",
    failed: "تعذّر مسح حاسوب {{bot}} ({{code}}).",
  },
  es: {
    action: "Borrar el ordenador de {{bot}}",
    hint: "Elimina sus archivos en {{computer}} y empieza de cero.",
    confirmTitle: "¿Borrar el ordenador de {{bot}}?",
    confirmMessage:
      "Se eliminarán para siempre todos los archivos de la carpeta propia de {{bot}} en {{computer}}. Antes se detiene el trabajo en curso allí. Los chats, la memoria, las habilidades y las programaciones se conservan. Los inicios de sesión en sitios web del navegador se comparten entre Bots, así que también se conservan.",
    confirm: "Borrar",
    cancel: "Cancelar",
    erasing: "Borrando…",
    done: "Se ha borrado el ordenador de {{bot}} en {{computer}}.",
    empty: "No había nada que borrar en {{computer}}.",
    partly:
      "No se pudieron eliminar algunos archivos: {{remaining}}. Cierra los programas que los usan e inténtalo de nuevo.",
    busy: "No se pudo detener el trabajo de {{bot}}, así que no se eliminó nada. Inténtalo de nuevo.",
    failed: "No se pudo borrar el ordenador de {{bot}} ({{code}}).",
  },
  fr: {
    action: "Effacer l’ordinateur de {{bot}}",
    hint: "Supprimez ses fichiers sur {{computer}} et repartez de zéro.",
    confirmTitle: "Effacer l’ordinateur de {{bot}} ?",
    confirmMessage:
      "Tous les fichiers du dossier propre à {{bot}} sur {{computer}} seront définitivement supprimés. Le travail en cours à cet endroit s’arrête d’abord. Les discussions, la mémoire, les compétences et les planifications sont conservées. Les connexions aux sites dans le navigateur sont partagées entre les Bots ; elles restent donc aussi.",
    confirm: "Effacer",
    cancel: "Annuler",
    erasing: "Effacement…",
    done: "L’ordinateur de {{bot}} sur {{computer}} est effacé.",
    empty: "Il n’y avait rien à effacer sur {{computer}}.",
    partly:
      "Certains fichiers n’ont pas pu être supprimés : {{remaining}}. Fermez les programmes qui les utilisent et réessayez.",
    busy: "Le travail de {{bot}} n’a pas pu être arrêté, rien n’a donc été supprimé. Réessayez.",
    failed: "Impossible d’effacer l’ordinateur de {{bot}} ({{code}}).",
  },
  ja: {
    action: "{{bot}} のコンピューターを消去",
    hint: "{{computer}} 上のファイルを削除して最初からやり直します。",
    confirmTitle: "{{bot}} のコンピューターを消去しますか？",
    confirmMessage:
      "{{computer}} にある {{bot}} 専用フォルダー内のすべてのファイルが完全に削除されます。そこで実行中の作業は先に停止します。チャット、メモリ、スキル、スケジュールは残ります。ブラウザーのウェブサイトへのログインは Bot 間で共有されるため、これも残ります。",
    confirm: "消去",
    cancel: "キャンセル",
    erasing: "消去中…",
    done: "{{computer}} 上の {{bot}} のコンピューターを消去しました。",
    empty: "{{computer}} に消去するものはありませんでした。",
    partly:
      "削除できないファイルがあります: {{remaining}}。使用中のプログラムを閉じてもう一度お試しください。",
    busy: "{{bot}} の作業を停止できなかったため、何も削除していません。もう一度お試しください。",
    failed: "{{bot}} のコンピューターを消去できませんでした（{{code}}）。",
  },
  ko: {
    action: "{{bot}}의 컴퓨터 지우기",
    hint: "{{computer}}에 있는 파일을 삭제하고 새로 시작합니다.",
    confirmTitle: "{{bot}}의 컴퓨터를 지울까요?",
    confirmMessage:
      "{{computer}}에 있는 {{bot}} 전용 폴더의 모든 파일이 영구적으로 삭제됩니다. 그곳에서 진행 중인 작업은 먼저 중지됩니다. 채팅, 메모리, 스킬, 일정은 유지됩니다. 브라우저의 웹사이트 로그인은 Bot끼리 공유되므로 그대로 유지됩니다.",
    confirm: "지우기",
    cancel: "취소",
    erasing: "지우는 중…",
    done: "{{computer}}에 있는 {{bot}}의 컴퓨터를 지웠습니다.",
    empty: "{{computer}}에는 지울 항목이 없었습니다.",
    partly:
      "일부 파일을 삭제하지 못했습니다: {{remaining}}. 해당 파일을 사용하는 프로그램을 닫고 다시 시도하세요.",
    busy: "{{bot}}의 작업을 중지할 수 없어 아무것도 삭제하지 않았습니다. 다시 시도하세요.",
    failed: "{{bot}}의 컴퓨터를 지울 수 없습니다({{code}}).",
  },
  "pt-BR": {
    action: "Apagar o computador de {{bot}}",
    hint: "Exclua os arquivos dele em {{computer}} e comece do zero.",
    confirmTitle: "Apagar o computador de {{bot}}?",
    confirmMessage:
      "Todos os arquivos da pasta própria de {{bot}} em {{computer}} serão excluídos definitivamente. O trabalho em andamento ali é interrompido antes. Conversas, memória, habilidades e agendamentos ficam. Os logins em sites no navegador são compartilhados entre os Bots, então também ficam.",
    confirm: "Apagar",
    cancel: "Cancelar",
    erasing: "Apagando…",
    done: "O computador de {{bot}} em {{computer}} foi apagado.",
    empty: "Não havia nada para apagar em {{computer}}.",
    partly:
      "Não foi possível excluir alguns arquivos: {{remaining}}. Feche os programas que os usam e tente de novo.",
    busy: "Não foi possível interromper o trabalho de {{bot}}, então nada foi excluído. Tente de novo.",
    failed: "Não foi possível apagar o computador de {{bot}} ({{code}}).",
  },
  ru: {
    action: "Стереть компьютер {{bot}}",
    hint: "Удалить его файлы на {{computer}} и начать заново.",
    confirmTitle: "Стереть компьютер {{bot}}?",
    confirmMessage:
      "Все файлы в собственной папке {{bot}} на {{computer}} будут удалены навсегда. Сначала остановится работа, идущая там. Чаты, память, навыки и расписания сохранятся. Входы на сайты в браузере общие для всех Bot, поэтому они тоже сохранятся.",
    confirm: "Стереть",
    cancel: "Отмена",
    erasing: "Стирание…",
    done: "Компьютер {{bot}} на {{computer}} стёрт.",
    empty: "На {{computer}} нечего было стирать.",
    partly:
      "Не удалось удалить некоторые файлы: {{remaining}}. Закройте программы, которые их используют, и повторите попытку.",
    busy: "Не удалось остановить работу {{bot}}, поэтому ничего не удалено. Повторите попытку.",
    failed: "Не удалось стереть компьютер {{bot}} ({{code}}).",
  },
  uk: {
    action: "Стерти комп’ютер {{bot}}",
    hint: "Видалити його файли на {{computer}} і почати заново.",
    confirmTitle: "Стерти комп’ютер {{bot}}?",
    confirmMessage:
      "Усі файли у власній теці {{bot}} на {{computer}} буде видалено назавжди. Спершу зупиниться робота, що там триває. Чати, пам’ять, навички та розклади залишаться. Входи на сайти в браузері спільні для всіх Bot, тому вони теж залишаться.",
    confirm: "Стерти",
    cancel: "Скасувати",
    erasing: "Стирання…",
    done: "Комп’ютер {{bot}} на {{computer}} стерто.",
    empty: "На {{computer}} не було чого стирати.",
    partly:
      "Не вдалося видалити деякі файли: {{remaining}}. Закрийте програми, які їх використовують, і спробуйте ще раз.",
    busy: "Не вдалося зупинити роботу {{bot}}, тому нічого не видалено. Спробуйте ще раз.",
    failed: "Не вдалося стерти комп’ютер {{bot}} ({{code}}).",
  },
  "zh-CN": {
    action: "清除 {{bot}} 的电脑",
    hint: "删除它在 {{computer}} 上的文件，重新开始。",
    confirmTitle: "要清除 {{bot}} 的电脑吗？",
    confirmMessage:
      "{{computer}} 上 {{bot}} 专属文件夹中的所有文件将被永久删除。那里正在进行的工作会先停止。聊天、记忆、技能和定时任务会保留。浏览器中的网站登录状态由各个 Bot 共享，因此也会保留。",
    confirm: "清除",
    cancel: "取消",
    erasing: "正在清除…",
    done: "{{computer}} 上 {{bot}} 的电脑已清除。",
    empty: "{{computer}} 上没有可清除的内容。",
    partly: "部分文件无法删除：{{remaining}}。请关闭正在使用它们的程序后重试。",
    busy: "无法停止 {{bot}} 的工作，因此未删除任何内容。请重试。",
    failed: "无法清除 {{bot}} 的电脑（{{code}}）。",
  },
} as const;
