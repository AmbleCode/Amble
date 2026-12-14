// The notice shown after a computer replaced an unreadable database, in every supported locale.
// `{{restored}}` and `{{unreadable}}` are row counts; `{{path}}` is the untouched copy on that computer.
export const recoveredDatabaseResources = {
  en: {
    title: "Amble recovered its saved data",
    partial:
      "Amble couldn't read its database, so it started a new one. Restored: {{restored}}. Couldn't be read: {{unreadable}}.",
    nothing:
      "Amble couldn't read its database, so it started a new one. Nothing in the old file could be read.",
    copy: "An untouched copy is at {{path}}. Amble never deletes it.",
  },
  ar: {
    title: "استعاد Amble بياناته المحفوظة",
    partial:
      "تعذّرت على Amble قراءة قاعدة بياناته فبدأ بقاعدة جديدة. ما استُعيد: {{restored}}. ما تعذّرت قراءته: {{unreadable}}.",
    nothing:
      "تعذّرت على Amble قراءة قاعدة بياناته فبدأ بقاعدة جديدة. تعذّرت قراءة أي شيء من الملف القديم.",
    copy: "توجد نسخة سليمة غير معدّلة في {{path}}. لا يحذفها Amble أبدًا.",
  },
  es: {
    title: "Amble recuperó sus datos guardados",
    partial:
      "Amble no pudo leer su base de datos y empezó una nueva. Recuperado: {{restored}}. No se pudo leer: {{unreadable}}.",
    nothing:
      "Amble no pudo leer su base de datos y empezó una nueva. No se pudo leer nada del archivo anterior.",
    copy: "Hay una copia intacta en {{path}}. Amble nunca la elimina.",
  },
  fr: {
    title: "Amble a récupéré ses données enregistrées",
    partial:
      "Amble n'a pas pu lire sa base de données et en a démarré une nouvelle. Récupéré : {{restored}}. Illisible : {{unreadable}}.",
    nothing:
      "Amble n'a pas pu lire sa base de données et en a démarré une nouvelle. Rien n'a pu être lu dans l'ancien fichier.",
    copy: "Une copie intacte se trouve dans {{path}}. Amble ne la supprime jamais.",
  },
  ja: {
    title: "Amble が保存データを復旧しました",
    partial:
      "Amble はデータベースを読み取れなかったため、新しいデータベースで起動しました。復元: {{restored}} 件。読み取れなかった: {{unreadable}} 件。",
    nothing:
      "Amble はデータベースを読み取れなかったため、新しいデータベースで起動しました。元のファイルからは何も読み取れませんでした。",
    copy: "手を加えていないコピーは {{path}} にあります。Amble がこれを削除することはありません。",
  },
  ko: {
    title: "Amble이 저장된 데이터를 복구했습니다",
    partial:
      "Amble이 데이터베이스를 읽을 수 없어 새 데이터베이스로 시작했습니다. 복구됨: {{restored}}. 읽을 수 없음: {{unreadable}}.",
    nothing:
      "Amble이 데이터베이스를 읽을 수 없어 새 데이터베이스로 시작했습니다. 이전 파일에서는 아무것도 읽을 수 없었습니다.",
    copy: "원본 그대로의 사본이 {{path}}에 있습니다. Amble은 이 사본을 삭제하지 않습니다.",
  },
  "pt-BR": {
    title: "O Amble recuperou seus dados salvos",
    partial:
      "O Amble não conseguiu ler o banco de dados e iniciou um novo. Recuperado: {{restored}}. Não foi possível ler: {{unreadable}}.",
    nothing:
      "O Amble não conseguiu ler o banco de dados e iniciou um novo. Nada do arquivo antigo pôde ser lido.",
    copy: "Há uma cópia intacta em {{path}}. O Amble nunca a exclui.",
  },
  ru: {
    title: "Amble восстановил сохранённые данные",
    partial:
      "Amble не смог прочитать свою базу данных и начал с новой. Восстановлено: {{restored}}. Не удалось прочитать: {{unreadable}}.",
    nothing:
      "Amble не смог прочитать свою базу данных и начал с новой. Из старого файла ничего прочитать не удалось.",
    copy: "Нетронутая копия лежит здесь: {{path}}. Amble никогда её не удаляет.",
  },
  uk: {
    title: "Amble відновив збережені дані",
    partial:
      "Amble не зміг прочитати свою базу даних і почав з нової. Відновлено: {{restored}}. Не вдалося прочитати: {{unreadable}}.",
    nothing:
      "Amble не зміг прочитати свою базу даних і почав з нової. Зі старого файлу нічого прочитати не вдалося.",
    copy: "Недоторкана копія лежить тут: {{path}}. Amble ніколи її не видаляє.",
  },
  "zh-CN": {
    title: "Amble 已恢复其保存的数据",
    partial:
      "Amble 无法读取其数据库，因此新建了一个。已恢复：{{restored}}。无法读取：{{unreadable}}。",
    nothing:
      "Amble 无法读取其数据库，因此新建了一个。旧文件中没有任何内容可读取。",
    copy: "未改动的副本位于 {{path}}。Amble 绝不会删除它。",
  },
  de: {
    title: "Amble hat seine gespeicherten Daten wiederhergestellt",
    partial:
      "Amble konnte seine Datenbank nicht lesen und hat daher eine neue gestartet. Wiederhergestellt: {{restored}}. Konnte nicht gelesen werden: {{unreadable}}.",
    nothing:
      "Amble konnte seine Datenbank nicht lesen und hat daher eine neue gestartet. In der alten Datei konnte nichts gelesen werden.",
    copy: "Eine unberührte Kopie befindet sich bei {{path}}. Amble löscht es nie.",
  },
  id: {
    title: "Amble memulihkan data yang disimpannya",
    partial:
      "Amble tidak dapat membaca database-nya, jadi ia memulai database baru. Dipulihkan: {{restored}}. Tidak dapat dibaca: {{unreadable}}.",
    nothing:
      "Amble tidak dapat membaca database-nya, jadi ia memulai database baru. Tidak ada apa pun di file lama yang dapat dibaca.",
    copy: "Salinan yang belum tersentuh ada di {{path}}. Amble tidak pernah menghapusnya.",
  },
  it: {
    title: "Amble ha recuperato i dati salvati",
    partial:
      "Amble non è riuscito a leggere il suo database, quindi ne ha avviato uno nuovo. Restaurato: {{restored}}. Impossibile leggere: {{unreadable}}.",
    nothing:
      "Amble non è riuscito a leggere il suo database, quindi ne ha avviato uno nuovo. Non è stato possibile leggere nulla nel vecchio file.",
    copy: "Una copia intatta si trova in {{path}}. Amble non lo elimina mai.",
  },
  pl: {
    title: "Amble odzyskał zapisane dane",
    partial:
      "Amble nie mógł odczytać swojej bazy danych, więc uruchomił nową. Przywrócono: {{restored}}. Nie można odczytać: {{unreadable}}.",
    nothing:
      "Amble nie mógł odczytać swojej bazy danych, więc uruchomił nową. Nie można było odczytać niczego ze starego pliku.",
    copy: "Nietknięta kopia znajduje się w {{path}}. Amble nigdy go nie usuwa.",
  },
  tr: {
    title: "Amble kayıtlı verilerini kurtardı",
    partial:
      "Amble veritabanını okuyamadı, bu yüzden yeni bir tane başlattı. Geri yüklendi: {{restored}}. Okunamadı: {{unreadable}}.",
    nothing:
      "Amble veritabanını okuyamadı, bu yüzden yeni bir tane başlattı. Eski dosyadaki hiçbir şey okunamadı.",
    copy: "El değmemiş bir kopya {{path}} konumundadır. Amble onu asla silmez.",
  },
  "zh-TW": {
    title: "Amble恢復了其保存的數據",
    partial:
      "Amble 無法讀取其資料庫，因此它啟動了一個新資料庫。已恢復：{{restored}}。無法讀取：{{unreadable}}。",
    nothing:
      "Amble 無法讀取其資料庫，因此它啟動了一個新資料庫。舊文件中的任何內容都無法讀取。",
    copy: "未觸及的副本位於 {{path}}。 Amble 永遠不會刪除它。",
  },
} as const;
