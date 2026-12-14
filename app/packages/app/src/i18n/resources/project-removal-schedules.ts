/** The warning shown when a project being removed still has active schedules. */
export const projectRemovalSchedulesResources = {
  en: {
    title: "Active schedules use this project",
    message:
      "The next run of these schedules can add “{{projectName}}” back. Files on disk will not be changed.",
    moveTo: "Move to",
    chooseProject: "Choose a project",
    noDestination: "No other project on this computer can run these schedules.",
    moveHint:
      "Moved schedules run in the chosen project’s folder. Files are not moved.",
    checkFailed:
      "Amble couldn’t check every computer for schedules that use this project.",
    failed: "Couldn’t update: {{names}}. The project was not removed.",
    pause: "Pause and remove",
    move: "Move and remove",
    keep: "Remove only",
  },
  ar: {
    title: "جداول نشطة تستخدم هذا المشروع",
    message:
      "قد يضيف التشغيل التالي لهذه الجداول المشروع «{{projectName}}» مرة أخرى. لن تتغير الملفات على القرص.",
    moveTo: "نقل إلى",
    chooseProject: "اختر مشروعًا",
    noDestination:
      "لا يوجد مشروع آخر على هذا الكمبيوتر يمكنه تشغيل هذه الجداول.",
    moveHint:
      "تعمل الجداول المنقولة في مجلد المشروع المختار. لا يتم نقل الملفات.",
    checkFailed:
      "تعذر على Amble فحص كل أجهزة الكمبيوتر بحثًا عن جداول تستخدم هذا المشروع.",
    failed: "تعذر تحديث: {{names}}. لم تتم إزالة المشروع.",
    pause: "إيقاف مؤقت وإزالة",
    move: "نقل وإزالة",
    keep: "إزالة فقط",
  },
  es: {
    title: "Hay programaciones activas que usan este proyecto",
    message:
      "La próxima ejecución de estas programaciones puede volver a añadir «{{projectName}}». Los archivos del disco no se modifican.",
    moveTo: "Mover a",
    chooseProject: "Elige un proyecto",
    noDestination:
      "Ningún otro proyecto de este ordenador puede ejecutar estas programaciones.",
    moveHint:
      "Las programaciones movidas se ejecutan en la carpeta del proyecto elegido. Los archivos no se mueven.",
    checkFailed:
      "Amble no pudo comprobar en todos los ordenadores qué programaciones usan este proyecto.",
    failed: "No se pudo actualizar: {{names}}. El proyecto no se ha quitado.",
    pause: "Pausar y quitar",
    move: "Mover y quitar",
    keep: "Solo quitar",
  },
  fr: {
    title: "Des planifications actives utilisent ce projet",
    message:
      "La prochaine exécution de ces planifications peut rajouter « {{projectName}} ». Les fichiers sur le disque ne sont pas modifiés.",
    moveTo: "Déplacer vers",
    chooseProject: "Choisir un projet",
    noDestination:
      "Aucun autre projet de cet ordinateur ne peut exécuter ces planifications.",
    moveHint:
      "Les planifications déplacées s’exécutent dans le dossier du projet choisi. Les fichiers ne sont pas déplacés.",
    checkFailed:
      "Amble n’a pas pu vérifier sur tous les ordinateurs les planifications qui utilisent ce projet.",
    failed:
      "Impossible de mettre à jour : {{names}}. Le projet n’a pas été retiré.",
    pause: "Suspendre et retirer",
    move: "Déplacer et retirer",
    keep: "Retirer seulement",
  },
  ja: {
    title: "有効なスケジュールがこのプロジェクトを使用しています",
    message:
      "これらのスケジュールが次に実行されると「{{projectName}}」が再び追加される可能性があります。ディスク上のファイルは変更されません。",
    moveTo: "移動先",
    chooseProject: "プロジェクトを選択",
    noDestination:
      "このコンピューターには、これらのスケジュールを実行できる他のプロジェクトがありません。",
    moveHint:
      "移動したスケジュールは選択したプロジェクトのフォルダーで実行されます。ファイルは移動しません。",
    checkFailed:
      "一部のコンピューターで、このプロジェクトを使用するスケジュールを確認できませんでした。",
    failed:
      "更新できませんでした: {{names}}。プロジェクトは削除されていません。",
    pause: "一時停止して削除",
    move: "移動して削除",
    keep: "削除のみ",
  },
  ko: {
    title: "활성 예약이 이 프로젝트를 사용합니다",
    message:
      "이 예약이 다음에 실행되면 “{{projectName}}”이(가) 다시 추가될 수 있습니다. 디스크의 파일은 변경되지 않습니다.",
    moveTo: "이동할 위치",
    chooseProject: "프로젝트 선택",
    noDestination:
      "이 컴퓨터에는 이 예약을 실행할 수 있는 다른 프로젝트가 없습니다.",
    moveHint:
      "이동한 예약은 선택한 프로젝트 폴더에서 실행됩니다. 파일은 이동하지 않습니다.",
    checkFailed:
      "일부 컴퓨터에서 이 프로젝트를 사용하는 예약을 확인하지 못했습니다.",
    failed:
      "업데이트하지 못했습니다: {{names}}. 프로젝트는 제거되지 않았습니다.",
    pause: "일시 중지 후 제거",
    move: "이동 후 제거",
    keep: "제거만 하기",
  },
  "pt-BR": {
    title: "Há agendamentos ativos usando este projeto",
    message:
      "A próxima execução destes agendamentos pode adicionar “{{projectName}}” de novo. Os arquivos no disco não serão alterados.",
    moveTo: "Mover para",
    chooseProject: "Escolha um projeto",
    noDestination:
      "Nenhum outro projeto neste computador pode executar estes agendamentos.",
    moveHint:
      "Os agendamentos movidos são executados na pasta do projeto escolhido. Os arquivos não são movidos.",
    checkFailed:
      "O Amble não conseguiu verificar em todos os computadores quais agendamentos usam este projeto.",
    failed:
      "Não foi possível atualizar: {{names}}. O projeto não foi removido.",
    pause: "Pausar e remover",
    move: "Mover e remover",
    keep: "Apenas remover",
  },
  ru: {
    title: "Этот проект используют активные расписания",
    message:
      "Следующий запуск этих расписаний может снова добавить «{{projectName}}». Файлы на диске не изменятся.",
    moveTo: "Перенести в",
    chooseProject: "Выберите проект",
    noDestination:
      "На этом компьютере нет другого проекта, где могут работать эти расписания.",
    moveHint:
      "Перенесённые расписания запускаются в папке выбранного проекта. Файлы не перемещаются.",
    checkFailed:
      "Amble не удалось проверить на всех компьютерах расписания, использующие этот проект.",
    failed: "Не удалось обновить: {{names}}. Проект не удалён.",
    pause: "Приостановить и удалить",
    move: "Перенести и удалить",
    keep: "Только удалить",
  },
  uk: {
    title: "Цей проєкт використовують активні розклади",
    message:
      "Наступний запуск цих розкладів може знову додати «{{projectName}}». Файли на диску не зміняться.",
    moveTo: "Перенести до",
    chooseProject: "Виберіть проєкт",
    noDestination:
      "На цьому комп’ютері немає іншого проєкту, де можуть працювати ці розклади.",
    moveHint:
      "Перенесені розклади запускаються в теці вибраного проєкту. Файли не переміщуються.",
    checkFailed:
      "Amble не вдалося перевірити на всіх комп’ютерах розклади, які використовують цей проєкт.",
    failed: "Не вдалося оновити: {{names}}. Проєкт не вилучено.",
    pause: "Призупинити й вилучити",
    move: "Перенести й вилучити",
    keep: "Лише вилучити",
  },
  "zh-CN": {
    title: "有正在启用的计划使用此项目",
    message:
      "这些计划下次运行时可能会重新添加“{{projectName}}”。磁盘上的文件不会更改。",
    moveTo: "移动到",
    chooseProject: "选择项目",
    noDestination: "此电脑上没有其他项目可以运行这些计划。",
    moveHint: "移动后的计划将在所选项目的文件夹中运行。文件不会移动。",
    checkFailed: "Amble 无法在所有电脑上检查使用此项目的计划。",
    failed: "无法更新：{{names}}。项目未移除。",
    pause: "暂停并移除",
    move: "移动并移除",
    keep: "仅移除",
  },
  de: {
    title: "Aktive Zeitpläne verwenden dieses Projekt",
    message:
      "Bei der nächsten Ausführung dieser Zeitpläne kann „{{projectName}}“ wieder hinzugefügt werden. Dateien auf der Festplatte werden nicht geändert.",
    moveTo: "Verschieben nach",
    chooseProject: "Wählen Sie ein Projekt",
    noDestination:
      "Kein anderes Projekt auf diesem Computer kann diese Zeitpläne ausführen.",
    moveHint:
      "Verschobene Zeitpläne werden im Ordner des ausgewählten Projekts ausgeführt. Dateien werden nicht verschoben.",
    checkFailed:
      "Amble konnte nicht auf jedem Computer nach Zeitplänen suchen, die dieses Projekt verwenden.",
    failed:
      "Konnte nicht aktualisiert werden: {{names}}. Das Projekt wurde nicht entfernt.",
    pause: "Anhalten und entfernen",
    move: "Verschieben und entfernen",
    keep: "Nur entfernen",
  },
  id: {
    title: "Jadwal aktif menggunakan proyek ini",
    message:
      "Proses berikutnya dari jadwal ini dapat menambahkan “{{projectName}}” kembali. File di disk tidak akan diubah.",
    moveTo: "Pindahkan ke",
    chooseProject: "Pilih proyek",
    noDestination:
      "Tidak ada proyek lain di komputer ini yang dapat menjalankan jadwal ini.",
    moveHint:
      "Jadwal yang dipindahkan dijalankan di folder proyek yang dipilih. File tidak dipindahkan.",
    checkFailed:
      "Amble tidak dapat memeriksa setiap komputer untuk jadwal yang menggunakan proyek ini.",
    failed:
      "Tidak dapat memperbarui: {{names}}. Proyek tersebut tidak dihapus.",
    pause: "Jeda dan hapus",
    move: "Pindahkan dan hapus",
    keep: "Hapus saja",
  },
  it: {
    title: "Le pianificazioni attive utilizzano questo progetto",
    message:
      'L\'esecuzione successiva di queste pianificazioni può aggiungere nuovamente "{{projectName}}". I file su disco non verranno modificati.',
    moveTo: "Sposta in",
    chooseProject: "Scegli un progetto",
    noDestination:
      "Nessun altro progetto su questo computer può eseguire queste pianificazioni.",
    moveHint:
      "Le pianificazioni spostate vengono eseguite nella cartella del progetto scelto. I file non vengono spostati.",
    checkFailed:
      "Amble non è riuscito a controllare le pianificazioni di tutti i computer che utilizzano questo progetto.",
    failed:
      "Impossibile aggiornare: {{names}}. Il progetto non è stato rimosso.",
    pause: "Metti in pausa e rimuovi",
    move: "Sposta e rimuovi",
    keep: "Rimuovi solo",
  },
  pl: {
    title: "Aktywne harmonogramy korzystają z tego projektu",
    message:
      "Przy następnym uruchomieniu tych harmonogramów można ponownie dodać „{{projectName}}”. Pliki na dysku nie zostaną zmienione.",
    moveTo: "Przenieś do",
    chooseProject: "Wybierz projekt",
    noDestination:
      "Żaden inny projekt na tym komputerze nie może uruchomić tych harmonogramów.",
    moveHint:
      "Przeniesione harmonogramy działają w folderze wybranego projektu. Pliki nie są przenoszone.",
    checkFailed:
      "Amble nie mógł sprawdzić każdego komputera pod kątem harmonogramów korzystających z tego projektu.",
    failed: "Nie można zaktualizować: {{names}}. Projekt nie został usunięty.",
    pause: "Wstrzymaj i usuń",
    move: "Przesuń i usuń",
    keep: "Usuń tylko",
  },
  tr: {
    title: "Aktif programlar bu projeyi kullanıyor",
    message:
      "Bu programların bir sonraki çalıştırmasında “{{projectName}}” geri eklenebilir. Diskteki dosyalar değiştirilmeyecektir.",
    moveTo: "Şuraya Taşı",
    chooseProject: "Bir proje seçin",
    noDestination:
      "Bu bilgisayardaki başka hiçbir proje bu zamanlamaları çalıştıramaz.",
    moveHint:
      "Taşınan planlar seçilen projenin klasöründe çalışır. Dosyalar taşınmaz.",
    checkFailed:
      "Amble bu projeyi kullanan programlar için her bilgisayarı kontrol edemedi.",
    failed: "Güncellenemedi: {{names}}. Proje kaldırılmadı.",
    pause: "Duraklat ve kaldır",
    move: "Taşı ve kaldır",
    keep: "Yalnızca kaldır",
  },
  "zh-TW": {
    title: "活動計劃使用此項目",
    message:
      "這些計劃的下一次運行可以添加“{{projectName}}”回來。磁碟上的檔案不會被更改。",
    moveTo: "移到",
    chooseProject: "選擇一個項目",
    noDestination: "此計算機上沒有其他項目可以運行這些計劃。",
    moveHint: "移動的計劃在所選項目的資料夾中運行。文件未移動。",
    checkFailed: "Amble 無法檢查每台電腦是否有使用此項目的計畫。",
    failed: "無法更新：{{names}}。該項目並未被刪除。",
    pause: "暫停並刪除",
    move: "移動和移除",
    keep: "僅刪除",
  },
};
