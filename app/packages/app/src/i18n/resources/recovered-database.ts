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
    nothing: "Amble 无法读取其数据库，因此新建了一个。旧文件中没有任何内容可读取。",
    copy: "未改动的副本位于 {{path}}。Amble 绝不会删除它。",
  },
} as const;
