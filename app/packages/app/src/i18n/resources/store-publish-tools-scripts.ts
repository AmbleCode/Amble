/** Owner-created publish scripts and the added web providers (ADR-0324). */
export const storePublishToolsScriptsResources = {
  en: {
    ownerScripts: {
      heading: "Your publish scripts",
      hint: "Saved on this computer, outside the project. Only these can run.",
      empty: "No publish scripts yet.",
      ownerOnly: "Only an Owner of this computer can add or change scripts.",
      updateHost:
        "Update Amble on this computer to create your own publish scripts.",
      add: "New script",
      edit: "Edit",
      delete: "Delete",
      confirmDelete: "Delete {{label}}",
      name: "Name",
      command: "Command",
      commandHint:
        "One program and its arguments. Quote arguments that contain spaces. No pipes or && chains.",
      commandInvalid:
        "Finish the quotes, and remove pipes, redirects and && chains.",
      desktop: "Also show under Desktop",
      save: "Save",
      cancel: "Cancel",
      failed: "Could not save the change. Check the connection and try again.",
      needsReview:
        "package.json scripts changed after {{label}} was saved. Edit and save it again to run it.",
      suggestions: "Suggested by project files",
      suggestionsHint:
        "These cannot run until you add them. Later file changes do not change what you saved.",
      addSuggestion: "Add",
      reviewSuggestion: "Review the project's version",
      differs: "The project file differs from your saved script.",
      desktopHint:
        "Run a command an Owner added for this project. It determines the source, build targets, signing and destination.",
      versionHeading: "Android version step",
      versionHint: "Runs before each Android release build.",
      versionNone: "Amble's default version step",
      versionPending:
        "Android releases wait until you add the suggested command or choose the default.",
      versionSuggested: "Suggested by the project: {{command}}",
      versionSet: "Set command",
      versionDefault: "Use default",
      versionReset: "Remove setting",
      versionCredentials: "Give this command the Google Play key",
    },
    webProviders: {
      updateHost:
        "Update Amble on this computer to publish with Cloudflare, Fly.io and Surge.",
      fromProjectFile: "The destination comes from a file in the project.",
    },
  },
  es: {
    ownerScripts: {
      heading: "Tus scripts de publicación",
      hint: "Se guardan en este equipo, fuera del proyecto. Solo estos pueden ejecutarse.",
      empty: "Aún no hay scripts de publicación.",
      ownerOnly:
        "Solo un propietario de este equipo puede añadir o cambiar scripts.",
      updateHost:
        "Actualiza Amble en este equipo para crear tus propios scripts de publicación.",
      add: "Nuevo script",
      edit: "Editar",
      delete: "Eliminar",
      confirmDelete: "Eliminar {{label}}",
      name: "Nombre",
      command: "Comando",
      commandHint:
        "Un programa y sus argumentos. Pon entre comillas los argumentos con espacios. Sin tuberías ni cadenas con &&.",
      commandInvalid:
        "Cierra las comillas y quita tuberías, redirecciones y cadenas con &&.",
      desktop: "Mostrar también en Escritorio",
      save: "Guardar",
      cancel: "Cancelar",
      failed:
        "No se pudo guardar el cambio. Revisa la conexión e inténtalo de nuevo.",
      needsReview:
        "Los scripts de package.json cambiaron después de guardar {{label}}. Edítalo y guárdalo otra vez para ejecutarlo.",
      suggestions: "Sugeridos por archivos del proyecto",
      suggestionsHint:
        "No se pueden ejecutar hasta que los añadas. Los cambios posteriores del archivo no cambian lo que guardaste.",
      addSuggestion: "Añadir",
      reviewSuggestion: "Revisar la versión del proyecto",
      differs: "El archivo del proyecto difiere de tu script guardado.",
      desktopHint:
        "Ejecuta un comando que un propietario añadió para este proyecto. Determina el origen, los destinos de compilación, la firma y el destino.",
      versionHeading: "Paso de versión de Android",
      versionHint:
        "Se ejecuta antes de cada compilación de lanzamiento de Android.",
      versionNone: "Paso de versión predeterminado de Amble",
      versionPending:
        "Los lanzamientos de Android esperan hasta que añadas el comando sugerido o elijas el predeterminado.",
      versionSuggested: "Sugerido por el proyecto: {{command}}",
      versionSet: "Definir comando",
      versionDefault: "Usar predeterminado",
      versionReset: "Quitar ajuste",
      versionCredentials: "Dar a este comando la clave de Google Play",
    },
    webProviders: {
      updateHost:
        "Actualiza Amble en este equipo para publicar con Cloudflare, Fly.io y Surge.",
      fromProjectFile: "El destino viene de un archivo del proyecto.",
    },
  },
  fr: {
    ownerScripts: {
      heading: "Vos scripts de publication",
      hint: "Enregistrés sur cet ordinateur, hors du projet. Seuls ceux-ci peuvent s'exécuter.",
      empty: "Aucun script de publication pour le moment.",
      ownerOnly:
        "Seul un propriétaire de cet ordinateur peut ajouter ou modifier des scripts.",
      updateHost:
        "Mettez à jour Amble sur cet ordinateur pour créer vos propres scripts de publication.",
      add: "Nouveau script",
      edit: "Modifier",
      delete: "Supprimer",
      confirmDelete: "Supprimer {{label}}",
      name: "Nom",
      command: "Commande",
      commandHint:
        "Un programme et ses arguments. Mettez entre guillemets les arguments contenant des espaces. Pas de tubes ni de chaînes &&.",
      commandInvalid:
        "Fermez les guillemets et retirez les tubes, redirections et chaînes &&.",
      desktop: "Afficher aussi sous Bureau",
      save: "Enregistrer",
      cancel: "Annuler",
      failed:
        "Impossible d'enregistrer la modification. Vérifiez la connexion et réessayez.",
      needsReview:
        "Les scripts de package.json ont changé après l'enregistrement de {{label}}. Modifiez-le et enregistrez-le à nouveau pour l'exécuter.",
      suggestions: "Proposés par les fichiers du projet",
      suggestionsHint:
        "Ils ne peuvent pas s'exécuter tant que vous ne les ajoutez pas. Les changements ultérieurs du fichier ne modifient pas ce que vous avez enregistré.",
      addSuggestion: "Ajouter",
      reviewSuggestion: "Examiner la version du projet",
      differs: "Le fichier du projet diffère de votre script enregistré.",
      desktopHint:
        "Exécutez une commande ajoutée par un propriétaire pour ce projet. Elle détermine la source, les cibles de compilation, la signature et la destination.",
      versionHeading: "Étape de version Android",
      versionHint: "S'exécute avant chaque compilation de publication Android.",
      versionNone: "Étape de version par défaut d'Amble",
      versionPending:
        "Les publications Android attendent que vous ajoutiez la commande proposée ou choisissiez l'étape par défaut.",
      versionSuggested: "Proposée par le projet : {{command}}",
      versionSet: "Définir la commande",
      versionDefault: "Utiliser par défaut",
      versionReset: "Retirer le réglage",
      versionCredentials: "Donner à cette commande la clé Google Play",
    },
    webProviders: {
      updateHost:
        "Mettez à jour Amble sur cet ordinateur pour publier avec Cloudflare, Fly.io et Surge.",
      fromProjectFile: "La destination vient d'un fichier du projet.",
    },
  },
  "pt-BR": {
    ownerScripts: {
      heading: "Seus scripts de publicação",
      hint: "Salvos neste computador, fora do projeto. Somente estes podem ser executados.",
      empty: "Ainda não há scripts de publicação.",
      ownerOnly:
        "Somente um proprietário deste computador pode adicionar ou alterar scripts.",
      updateHost:
        "Atualize o Amble neste computador para criar seus próprios scripts de publicação.",
      add: "Novo script",
      edit: "Editar",
      delete: "Excluir",
      confirmDelete: "Excluir {{label}}",
      name: "Nome",
      command: "Comando",
      commandHint:
        "Um programa e seus argumentos. Coloque entre aspas os argumentos com espaços. Sem pipes ou cadeias com &&.",
      commandInvalid:
        "Feche as aspas e remova pipes, redirecionamentos e cadeias com &&.",
      desktop: "Mostrar também em Desktop",
      save: "Salvar",
      cancel: "Cancelar",
      failed:
        "Não foi possível salvar a alteração. Verifique a conexão e tente novamente.",
      needsReview:
        "Os scripts do package.json mudaram depois que {{label}} foi salvo. Edite e salve novamente para executá-lo.",
      suggestions: "Sugeridos por arquivos do projeto",
      suggestionsHint:
        "Eles não podem ser executados até você adicioná-los. Mudanças posteriores no arquivo não alteram o que você salvou.",
      addSuggestion: "Adicionar",
      reviewSuggestion: "Revisar a versão do projeto",
      differs: "O arquivo do projeto difere do seu script salvo.",
      desktopHint:
        "Execute um comando que um proprietário adicionou a este projeto. Ele determina a origem, os alvos de compilação, a assinatura e o destino.",
      versionHeading: "Etapa de versão do Android",
      versionHint:
        "É executada antes de cada compilação de lançamento do Android.",
      versionNone: "Etapa de versão padrão do Amble",
      versionPending:
        "Os lançamentos do Android aguardam até você adicionar o comando sugerido ou escolher o padrão.",
      versionSuggested: "Sugerido pelo projeto: {{command}}",
      versionSet: "Definir comando",
      versionDefault: "Usar padrão",
      versionReset: "Remover configuração",
      versionCredentials: "Dar a este comando a chave do Google Play",
    },
    webProviders: {
      updateHost:
        "Atualize o Amble neste computador para publicar com Cloudflare, Fly.io e Surge.",
      fromProjectFile: "O destino vem de um arquivo do projeto.",
    },
  },
  ru: {
    ownerScripts: {
      heading: "Ваши скрипты публикации",
      hint: "Хранятся на этом компьютере, вне проекта. Запускаться могут только они.",
      empty: "Скриптов публикации пока нет.",
      ownerOnly:
        "Добавлять и изменять скрипты может только владелец этого компьютера.",
      updateHost:
        "Обновите Amble на этом компьютере, чтобы создавать свои скрипты публикации.",
      add: "Новый скрипт",
      edit: "Изменить",
      delete: "Удалить",
      confirmDelete: "Удалить {{label}}",
      name: "Название",
      command: "Команда",
      commandHint:
        "Одна программа с аргументами. Аргументы с пробелами берите в кавычки. Без конвейеров и цепочек &&.",
      commandInvalid:
        "Закройте кавычки и уберите конвейеры, перенаправления и цепочки &&.",
      desktop: "Показывать также в разделе «Десктоп»",
      save: "Сохранить",
      cancel: "Отмена",
      failed:
        "Не удалось сохранить изменение. Проверьте соединение и повторите.",
      needsReview:
        "Скрипты package.json изменились после сохранения {{label}}. Измените и сохраните скрипт снова, чтобы запустить его.",
      suggestions: "Предложено файлами проекта",
      suggestionsHint:
        "Их нельзя запустить, пока вы их не добавите. Последующие изменения файла не меняют сохранённое вами.",
      addSuggestion: "Добавить",
      reviewSuggestion: "Посмотреть версию из проекта",
      differs: "Файл проекта отличается от сохранённого вами скрипта.",
      desktopHint:
        "Запустите команду, добавленную владельцем для этого проекта. Она определяет исходный код, цели сборки, подпись и назначение.",
      versionHeading: "Шаг версии Android",
      versionHint: "Выполняется перед каждой релизной сборкой Android.",
      versionNone: "Стандартный шаг версии Amble",
      versionPending:
        "Релизы Android ждут, пока вы не добавите предложенную команду или не выберете стандартный шаг.",
      versionSuggested: "Предложено проектом: {{command}}",
      versionSet: "Задать команду",
      versionDefault: "Использовать стандартный",
      versionReset: "Убрать настройку",
      versionCredentials: "Передавать этой команде ключ Google Play",
    },
    webProviders: {
      updateHost:
        "Обновите Amble на этом компьютере, чтобы публиковать в Cloudflare, Fly.io и Surge.",
      fromProjectFile: "Назначение берётся из файла в проекте.",
    },
  },
  uk: {
    ownerScripts: {
      heading: "Ваші скрипти публікації",
      hint: "Зберігаються на цьому комп’ютері, поза проєктом. Запускатися можуть лише вони.",
      empty: "Скриптів публікації поки немає.",
      ownerOnly:
        "Додавати й змінювати скрипти може лише власник цього комп’ютера.",
      updateHost:
        "Оновіть Amble на цьому комп’ютері, щоб створювати власні скрипти публікації.",
      add: "Новий скрипт",
      edit: "Змінити",
      delete: "Видалити",
      confirmDelete: "Видалити {{label}}",
      name: "Назва",
      command: "Команда",
      commandHint:
        "Одна програма з аргументами. Аргументи з пробілами беріть у лапки. Без конвеєрів і ланцюжків &&.",
      commandInvalid:
        "Закрийте лапки та приберіть конвеєри, перенаправлення й ланцюжки &&.",
      desktop: "Показувати також у розділі «Десктоп»",
      save: "Зберегти",
      cancel: "Скасувати",
      failed: "Не вдалося зберегти зміну. Перевірте з’єднання та повторіть.",
      needsReview:
        "Скрипти package.json змінилися після збереження {{label}}. Змініть і збережіть скрипт знову, щоб запустити його.",
      suggestions: "Запропоновано файлами проєкту",
      suggestionsHint:
        "Їх не можна запустити, доки ви їх не додасте. Подальші зміни файлу не змінюють збережене вами.",
      addSuggestion: "Додати",
      reviewSuggestion: "Переглянути версію з проєкту",
      differs: "Файл проєкту відрізняється від збереженого вами скрипта.",
      desktopHint:
        "Запустіть команду, яку власник додав для цього проєкту. Вона визначає джерело, цілі збирання, підпис і призначення.",
      versionHeading: "Крок версії Android",
      versionHint: "Виконується перед кожним релізним збиранням Android.",
      versionNone: "Стандартний крок версії Amble",
      versionPending:
        "Релізи Android чекають, доки ви не додасте запропоновану команду або не виберете стандартний крок.",
      versionSuggested: "Запропоновано проєктом: {{command}}",
      versionSet: "Задати команду",
      versionDefault: "Використовувати стандартний",
      versionReset: "Прибрати налаштування",
      versionCredentials: "Передавати цій команді ключ Google Play",
    },
    webProviders: {
      updateHost:
        "Оновіть Amble на цьому комп’ютері, щоб публікувати в Cloudflare, Fly.io та Surge.",
      fromProjectFile: "Призначення береться з файлу в проєкті.",
    },
  },
  ar: {
    ownerScripts: {
      heading: "نصوص النشر الخاصة بك",
      hint: "محفوظة على هذا الكمبيوتر خارج المشروع. هذه وحدها يمكن تشغيلها.",
      empty: "لا توجد نصوص نشر بعد.",
      ownerOnly: "لا يمكن إضافة النصوص أو تغييرها إلا لمالك هذا الكمبيوتر.",
      updateHost: "حدّث Amble على هذا الكمبيوتر لإنشاء نصوص النشر الخاصة بك.",
      add: "نص جديد",
      edit: "تعديل",
      delete: "حذف",
      confirmDelete: "حذف {{label}}",
      name: "الاسم",
      command: "الأمر",
      commandHint:
        "برنامج واحد ووسائطه. ضع الوسائط التي تحتوي على مسافات بين علامتي اقتباس. دون أنابيب أو سلاسل &&.",
      commandInvalid:
        "أغلق علامات الاقتباس، وأزل الأنابيب وإعادة التوجيه وسلاسل &&.",
      desktop: "إظهاره أيضًا ضمن سطح المكتب",
      save: "حفظ",
      cancel: "إلغاء",
      failed: "تعذّر حفظ التغيير. تحقق من الاتصال وحاول مرة أخرى.",
      needsReview:
        "تغيّرت نصوص package.json بعد حفظ {{label}}. عدّله واحفظه مرة أخرى لتشغيله.",
      suggestions: "مقترحة من ملفات المشروع",
      suggestionsHint:
        "لا يمكن تشغيلها حتى تضيفها. التغييرات اللاحقة على الملف لا تغيّر ما حفظته.",
      addSuggestion: "إضافة",
      reviewSuggestion: "مراجعة نسخة المشروع",
      differs: "ملف المشروع يختلف عن النص الذي حفظته.",
      desktopHint:
        "شغّل أمرًا أضافه مالك لهذا المشروع. فهو يحدد المصدر وأهداف البناء والتوقيع والوجهة.",
      versionHeading: "خطوة إصدار Android",
      versionHint: "تعمل قبل كل بناء لإصدار Android.",
      versionNone: "خطوة الإصدار الافتراضية في Amble",
      versionPending:
        "تنتظر إصدارات Android حتى تضيف الأمر المقترح أو تختار الافتراضي.",
      versionSuggested: "مقترح من المشروع: {{command}}",
      versionSet: "تعيين أمر",
      versionDefault: "استخدام الافتراضي",
      versionReset: "إزالة الإعداد",
      versionCredentials: "منح هذا الأمر مفتاح Google Play",
    },
    webProviders: {
      updateHost:
        "حدّث Amble على هذا الكمبيوتر للنشر عبر Cloudflare وFly.io وSurge.",
      fromProjectFile: "تأتي الوجهة من ملف في المشروع.",
    },
  },
  ja: {
    ownerScripts: {
      heading: "自分の公開スクリプト",
      hint: "プロジェクトの外、このコンピューターに保存されます。実行できるのはこれらだけです。",
      empty: "公開スクリプトはまだありません。",
      ownerOnly:
        "スクリプトを追加・変更できるのは、このコンピューターのオーナーだけです。",
      updateHost:
        "独自の公開スクリプトを作成するには、このコンピューターの Amble を更新してください。",
      add: "新しいスクリプト",
      edit: "編集",
      delete: "削除",
      confirmDelete: "{{label}} を削除",
      name: "名前",
      command: "コマンド",
      commandHint:
        "1 つのプログラムとその引数です。空白を含む引数は引用符で囲んでください。パイプや && は使えません。",
      commandInvalid:
        "引用符を閉じ、パイプ、リダイレクト、&& を取り除いてください。",
      desktop: "デスクトップにも表示",
      save: "保存",
      cancel: "キャンセル",
      failed:
        "変更を保存できませんでした。接続を確認してもう一度お試しください。",
      needsReview:
        "{{label}} の保存後に package.json の scripts が変更されました。実行するには編集して保存し直してください。",
      suggestions: "プロジェクトのファイルからの提案",
      suggestionsHint:
        "追加するまで実行できません。後でファイルが変わっても、保存した内容は変わりません。",
      addSuggestion: "追加",
      reviewSuggestion: "プロジェクト側の内容を確認",
      differs: "プロジェクトのファイルは保存したスクリプトと異なります。",
      desktopHint:
        "オーナーがこのプロジェクトに追加したコマンドを実行します。ソース、ビルド対象、署名、公開先はコマンドが決めます。",
      versionHeading: "Android のバージョン手順",
      versionHint: "Android のリリースビルドの前に毎回実行されます。",
      versionNone: "Amble の既定のバージョン手順",
      versionPending:
        "提案されたコマンドを追加するか既定を選ぶまで、Android のリリースは保留されます。",
      versionSuggested: "プロジェクトからの提案: {{command}}",
      versionSet: "コマンドを設定",
      versionDefault: "既定を使う",
      versionReset: "設定を削除",
      versionCredentials: "このコマンドに Google Play キーを渡す",
    },
    webProviders: {
      updateHost:
        "Cloudflare、Fly.io、Surge で公開するには、このコンピューターの Amble を更新してください。",
      fromProjectFile: "公開先はプロジェクト内のファイルで決まります。",
    },
  },
  ko: {
    ownerScripts: {
      heading: "내 게시 스크립트",
      hint: "프로젝트 밖, 이 컴퓨터에 저장됩니다. 이 스크립트만 실행할 수 있습니다.",
      empty: "아직 게시 스크립트가 없습니다.",
      ownerOnly:
        "이 컴퓨터의 소유자만 스크립트를 추가하거나 변경할 수 있습니다.",
      updateHost:
        "직접 게시 스크립트를 만들려면 이 컴퓨터의 Amble을 업데이트하세요.",
      add: "새 스크립트",
      edit: "편집",
      delete: "삭제",
      confirmDelete: "{{label}} 삭제",
      name: "이름",
      command: "명령",
      commandHint:
        "프로그램 하나와 인수입니다. 공백이 있는 인수는 따옴표로 묶으세요. 파이프와 && 는 사용할 수 없습니다.",
      commandInvalid: "따옴표를 닫고 파이프, 리디렉션, && 를 제거하세요.",
      desktop: "데스크톱에도 표시",
      save: "저장",
      cancel: "취소",
      failed:
        "변경 사항을 저장하지 못했습니다. 연결을 확인하고 다시 시도하세요.",
      needsReview:
        "{{label}} 저장 후 package.json scripts가 변경되었습니다. 실행하려면 편집해 다시 저장하세요.",
      suggestions: "프로젝트 파일의 제안",
      suggestionsHint:
        "추가하기 전에는 실행할 수 없습니다. 이후 파일이 바뀌어도 저장한 내용은 바뀌지 않습니다.",
      addSuggestion: "추가",
      reviewSuggestion: "프로젝트 버전 검토",
      differs: "프로젝트 파일이 저장한 스크립트와 다릅니다.",
      desktopHint:
        "소유자가 이 프로젝트에 추가한 명령을 실행합니다. 소스, 빌드 대상, 서명, 게시 위치는 명령이 결정합니다.",
      versionHeading: "Android 버전 단계",
      versionHint: "Android 릴리스 빌드 전에 매번 실행됩니다.",
      versionNone: "Amble 기본 버전 단계",
      versionPending:
        "제안된 명령을 추가하거나 기본값을 선택할 때까지 Android 릴리스가 대기합니다.",
      versionSuggested: "프로젝트 제안: {{command}}",
      versionSet: "명령 설정",
      versionDefault: "기본값 사용",
      versionReset: "설정 제거",
      versionCredentials: "이 명령에 Google Play 키 전달",
    },
    webProviders: {
      updateHost:
        "Cloudflare, Fly.io, Surge로 게시하려면 이 컴퓨터의 Amble을 업데이트하세요.",
      fromProjectFile: "게시 위치는 프로젝트의 파일에서 정해집니다.",
    },
  },
  "zh-CN": {
    ownerScripts: {
      heading: "你的发布脚本",
      hint: "保存在此电脑上、项目之外。只有这些脚本可以运行。",
      empty: "还没有发布脚本。",
      ownerOnly: "只有此电脑的所有者可以添加或修改脚本。",
      updateHost: "请更新此电脑上的 Amble，以创建自己的发布脚本。",
      add: "新建脚本",
      edit: "编辑",
      delete: "删除",
      confirmDelete: "删除 {{label}}",
      name: "名称",
      command: "命令",
      commandHint:
        "一个程序及其参数。含空格的参数请加引号。不支持管道或 && 串联。",
      commandInvalid: "请补全引号，并移除管道、重定向和 && 串联。",
      desktop: "同时显示在桌面端",
      save: "保存",
      cancel: "取消",
      failed: "无法保存更改。请检查连接后重试。",
      needsReview:
        "保存 {{label}} 后 package.json 的 scripts 已更改。请编辑并重新保存后再运行。",
      suggestions: "项目文件建议的脚本",
      suggestionsHint:
        "添加之前无法运行。之后文件的更改不会改变你已保存的内容。",
      addSuggestion: "添加",
      reviewSuggestion: "查看项目中的版本",
      differs: "项目文件与你保存的脚本不同。",
      desktopHint:
        "运行所有者为此项目添加的命令。来源、构建目标、签名和发布位置由该命令决定。",
      versionHeading: "Android 版本步骤",
      versionHint: "在每次 Android 发布构建前运行。",
      versionNone: "Amble 默认版本步骤",
      versionPending:
        "在添加建议的命令或选择默认步骤之前，Android 发布将暂停。",
      versionSuggested: "项目建议：{{command}}",
      versionSet: "设置命令",
      versionDefault: "使用默认",
      versionReset: "移除设置",
      versionCredentials: "向此命令提供 Google Play 密钥",
    },
    webProviders: {
      updateHost:
        "请更新此电脑上的 Amble，以使用 Cloudflare、Fly.io 和 Surge 发布。",
      fromProjectFile: "发布位置由项目中的文件决定。",
    },
  },
  de: {
    ownerScripts: {
      heading: "Ihre Veröffentlichungsskripte",
      hint: "Auf diesem Computer außerhalb des Projekts gespeichert. Nur diese können laufen.",
      empty: "Noch keine Veröffentlichungsskripte.",
      ownerOnly:
        "Nur ein Besitzer dieses Computers kann Skripte hinzufügen oder ändern.",
      updateHost:
        "Aktualisieren Sie Amble auf diesem Computer, um Ihre eigenen Veröffentlichungsskripte zu erstellen.",
      add: "Neues Drehbuch",
      edit: "Bearbeiten",
      delete: "Löschen",
      confirmDelete: "{{label}} löschen",
      name: "Name",
      command: "Befehl",
      commandHint:
        "Ein Programm und seine Argumente. Zitieren Sie Argumente, die Leerzeichen enthalten. Keine Rohre oder Ketten.",
      commandInvalid:
        "Beenden Sie die Anführungszeichen und entfernen Sie Pipes, Weiterleitungen und &&-Ketten.",
      desktop: "Auch unter Desktop anzeigen",
      save: "Sichern",
      cancel: "Abbrechen",
      failed:
        "Die Änderung konnte nicht gespeichert werden. Überprüfen Sie die Verbindung und versuchen Sie es erneut.",
      needsReview:
        "package.json-Skripte wurden geändert, nachdem {{label}} gespeichert wurde. Bearbeiten und speichern Sie es erneut, um es auszuführen.",
      suggestions: "Von Projektdateien vorgeschlagen",
      suggestionsHint:
        "Diese können erst ausgeführt werden, wenn Sie sie hinzufügen. Spätere Dateiänderungen ändern nichts an dem, was Sie gespeichert haben.",
      addSuggestion: "Hinzufügen",
      reviewSuggestion: "Überprüfen Sie die Version des Projekts",
      differs:
        "Die Projektdatei unterscheidet sich von Ihrem gespeicherten Skript.",
      desktopHint:
        "Führen Sie einen Befehl aus, den ein Eigentümer für dieses Projekt hinzugefügt hat. Es bestimmt die Quelle, Build-Ziele, Signierung und Ziel.",
      versionHeading: "Android Versionsschritt",
      versionHint: "Wird vor jedem Android Release-Build ausgeführt.",
      versionNone: "Ambles Standardversionsschritt",
      versionPending:
        "Android Releases warten, bis Sie den vorgeschlagenen Befehl hinzufügen oder den Standard auswählen.",
      versionSuggested: "Vom Projekt vorgeschlagen: {{command}}",
      versionSet: "Befehl festlegen",
      versionDefault: "Standard verwenden",
      versionReset: "Einstellung entfernen",
      versionCredentials: "Geben Sie diesem Befehl die Taste Google Play.",
    },
    webProviders: {
      updateHost:
        "Aktualisieren Sie Amble auf diesem Computer, um mit Cloudflare, Fly.io und Surge zu veröffentlichen.",
      fromProjectFile: "Das Ziel stammt aus einer Datei im Projekt.",
    },
  },
  id: {
    ownerScripts: {
      heading: "Skrip publikasi Anda",
      hint: "Disimpan di komputer ini, di luar proyek. Hanya ini yang bisa berjalan.",
      empty: "Belum ada skrip yang dipublikasikan.",
      ownerOnly:
        "Hanya Pemilik komputer ini yang dapat menambah atau mengubah skrip.",
      updateHost:
        "Perbarui Amble di komputer ini untuk membuat skrip publikasi Anda sendiri.",
      add: "Skrip baru",
      edit: "Edit",
      delete: "Hapus",
      confirmDelete: "Hapus {{label}}",
      name: "Nama",
      command: "Perintah",
      commandHint:
        "Satu program dan argumennya. Argumen kutipan yang mengandung spasi. Tidak ada pipa atau && rantai.",
      commandInvalid:
        "Selesaikan tanda kutip, dan hapus pipa, pengalihan, dan && rantai.",
      desktop: "Juga tampilkan di bawah Desktop",
      save: "Simpan",
      cancel: "Batalkan",
      failed:
        "Tidak dapat menyimpan kembaliannya. Periksa koneksi dan coba lagi.",
      needsReview:
        "Skrip package.json diubah setelah {{label}} disimpan. Edit dan simpan lagi untuk menjalankannya.",
      suggestions: "Disarankan oleh file proyek",
      suggestionsHint:
        "Ini tidak dapat berjalan sampai Anda menambahkannya. Perubahan file selanjutnya tidak mengubah apa yang Anda simpan.",
      addSuggestion: "Tambah",
      reviewSuggestion: "Tinjau versi proyek",
      differs: "File proyek berbeda dari skrip yang Anda simpan.",
      desktopHint:
        "Jalankan perintah yang ditambahkan Pemilik untuk proyek ini. Ini menentukan sumber, membangun target, penandatanganan dan tujuan.",
      versionHeading: "Android langkah versi",
      versionHint: "Berjalan sebelum setiap Android rilis rilis.",
      versionNone: "Amble langkah versi default",
      versionPending:
        "Android rilis menunggu hingga Anda menambahkan perintah yang disarankan atau memilih default.",
      versionSuggested: "Disarankan oleh proyek: {{command}}",
      versionSet: "Tetapkan perintah",
      versionDefault: "Gunakan bawaan",
      versionReset: "Hapus pengaturan",
      versionCredentials: "Berikan perintah ini tombol Google Play.",
    },
    webProviders: {
      updateHost:
        "Perbarui Amble di komputer ini untuk dipublikasikan dengan Cloudflare, Fly.io, dan Surge.",
      fromProjectFile: "Tujuannya berasal dari file dalam proyek.",
    },
  },
  it: {
    ownerScripts: {
      heading: "I tuoi script di pubblicazione",
      hint: "Salvato su questo computer, al di fuori del progetto. Solo questi possono correre.",
      empty: "Nessuno script pubblicato ancora.",
      ownerOnly:
        "Solo un proprietario di questo computer può aggiungere o modificare gli script.",
      updateHost:
        "Aggiorna Amble su questo computer per creare i tuoi script di pubblicazione.",
      add: "Nuova sceneggiatura",
      edit: "Modifica",
      delete: "Elimina",
      confirmDelete: "Elimina {{label}}",
      name: "Nome",
      command: "Comando",
      commandHint:
        "Un programma e i suoi argomenti. Argomenti tra virgolette che contengono spazi. Nessun tubo o catena &&.",
      commandInvalid:
        "Completa le virgolette e rimuovi pipe, reindirizzamenti e catene &&.",
      desktop: "Mostra anche sotto Desktop",
      save: "Salva",
      cancel: "Annulla",
      failed:
        "Impossibile salvare la modifica. Controlla la connessione e riprova.",
      needsReview:
        "Gli script package.json sono stati modificati dopo il salvataggio di {{label}}. Modificalo e salvalo di nuovo per eseguirlo.",
      suggestions: "Suggerito dai file di progetto",
      suggestionsHint:
        "Questi non possono essere eseguiti finché non li aggiungi. Le modifiche successive ai file non modificano ciò che hai salvato.",
      addSuggestion: "Aggiungi",
      reviewSuggestion: "Esamina la versione del progetto",
      differs: "Il file di progetto è diverso dallo script salvato.",
      desktopHint:
        "Esegui un comando aggiunto da un proprietario per questo progetto. Determina l'origine, gli obiettivi di creazione, la firma e la destinazione.",
      versionHeading: "Android passaggio della versione",
      versionHint: "Viene eseguito prima di ogni Android build di rilascio.",
      versionNone: "Passaggio della versione predefinita di Amble.",
      versionPending:
        "I rilasci Android attendono finché non aggiungi il comando suggerito o scegli quello predefinito.",
      versionSuggested: "Suggerito dal progetto: {{command}}",
      versionSet: "Imposta il comando",
      versionDefault: "Utilizza predefinito",
      versionReset: "Rimuovi impostazione",
      versionCredentials: "Dai a questo comando il tasto Google Play.",
    },
    webProviders: {
      updateHost:
        "Aggiorna Amble su questo computer per pubblicare con Cloudflare, Fly.io e Surge.",
      fromProjectFile: "La destinazione proviene da un file nel progetto.",
    },
  },
  pl: {
    ownerScripts: {
      heading: "Twoje skrypty publikowania",
      hint: "Zapisano na tym komputerze, poza projektem. Tylko oni mogą biegać.",
      empty: "Nie ma jeszcze żadnych skryptów publikowania.",
      ownerOnly:
        "Tylko właściciel tego komputera może dodawać i zmieniać skrypty.",
      updateHost:
        "Zaktualizuj Amble na tym komputerze, aby utworzyć własne skrypty publikowania.",
      add: "Nowy skrypt",
      edit: "Edycja",
      delete: "Usuń",
      confirmDelete: "Usuń {{label}}",
      name: "Nazwa",
      command: "Polecenie",
      commandHint:
        "Jeden program i jego argumenty. Cytuj argumenty zawierające spacje. Żadnych rur ani łańcuchów &&.",
      commandInvalid:
        "Zakończ cudzysłowy i usuń potoki, przekierowania i łańcuchy &&.",
      desktop: "Pokaż także w obszarze Pulpit",
      save: "Zapisz",
      cancel: "Anuluj",
      failed:
        "Nie udało się zapisać zmiany. Sprawdź połączenie i spróbuj ponownie.",
      needsReview:
        "Skrypty package.json zmienione po zapisaniu {{label}}. Edytuj i zapisz go ponownie, aby go uruchomić.",
      suggestions: "Sugerowane przez pliki projektu",
      suggestionsHint:
        "Nie mogą one działać, dopóki ich nie dodasz. Późniejsze zmiany plików nie powodują zmiany tego, co zapisałeś.",
      addSuggestion: "Dodaj",
      reviewSuggestion: "Przejrzyj wersję projektu",
      differs: "Plik projektu różni się od zapisanego skryptu.",
      desktopHint:
        "Uruchom polecenie, które właściciel dodał dla tego projektu. Określa źródło, cele budowy, podpisywanie i miejsce docelowe.",
      versionHeading: "Android krok wersji",
      versionHint: "Uruchamia się przed każdą Android kompilacją wydania.",
      versionNone: "Domyślny krok wersji Amble.",
      versionPending:
        "Android wydania czekają, aż dodasz sugerowane polecenie lub wybierzesz ustawienie domyślne.",
      versionSuggested: "Sugerowane przez projekt: {{command}}",
      versionSet: "Ustaw polecenie",
      versionDefault: "Użyj domyślnego",
      versionReset: "Usuń ustawienie",
      versionCredentials: "Podaj temu poleceniu klawisz Google Play.",
    },
    webProviders: {
      updateHost:
        "Zaktualizuj Amble na tym komputerze, aby publikować w Cloudflare, Fly.io i Surge.",
      fromProjectFile: "Miejsce docelowe pochodzi z pliku w projekcie.",
    },
  },
  tr: {
    ownerScripts: {
      heading: "Yayınlama komut dosyalarınız",
      hint: "Projenin dışındaki bu bilgisayara kaydedildi. Yalnızca bunlar koşabilir.",
      empty: "Henüz yayınlama komut dosyası yok.",
      ownerOnly:
        "Yalnızca bu bilgisayarın Sahibi komut dosyalarını ekleyebilir veya değiştirebilir.",
      updateHost:
        "Kendi yayınlama komut dosyalarınızı oluşturmak için bu bilgisayarda Amble dosyasını güncelleyin.",
      add: "Yeni komut dosyası",
      edit: "Düzenle",
      delete: "Sil",
      confirmDelete: "{{label}}'ı sil",
      name: "Ad",
      command: "Komut",
      commandHint:
        "Bir program ve argümanları. Boşluk içeren bağımsız değişkenleri alıntılayın. Boru veya && zinciri yok.",
      commandInvalid:
        "Tırnak işaretlerini tamamlayın ve boruları, yönlendirmeleri ve && zincirlerini kaldırın.",
      desktop: "Masaüstü altında da göster",
      save: "Kaydet",
      cancel: "Vazgeç",
      failed:
        "Değişiklik kaydedilemedi. Bağlantıyı kontrol edip tekrar deneyin.",
      needsReview:
        "package.json komut dosyaları {{label}} kaydedildikten sonra değiştirildi. Çalıştırmak için tekrar düzenleyip kaydedin.",
      suggestions: "Proje dosyaları tarafından önerildi",
      suggestionsHint:
        "Bunlar siz ekleyene kadar çalıştırılamaz. Daha sonra yapılan dosya değişiklikleri kaydettiğiniz dosyaları değiştirmez.",
      addSuggestion: "Ekle",
      reviewSuggestion: "Projenin sürümünü inceleyin",
      differs: "Proje dosyası kayıtlı komut dosyanızdan farklı.",
      desktopHint:
        "Bu proje için bir Sahibin eklediği komutu çalıştırın. Kaynağı belirler, hedefleri oluşturur, imzalar ve hedefi belirler.",
      versionHeading: "Android sürüm adımı",
      versionHint: "Her Android sürüm derlemesinden önce çalışır.",
      versionNone: "Amble'nin varsayılan sürüm adımı",
      versionPending:
        "Android sürümleri, önerilen komutu ekleyene veya varsayılanı seçene kadar bekler.",
      versionSuggested: "Proje tarafından önerilen: {{command}}",
      versionSet: "Komutu ayarla",
      versionDefault: "Varsayılanı kullan",
      versionReset: "Ayarı kaldır",
      versionCredentials: "Bu komuta Google Play tuşunu verin",
    },
    webProviders: {
      updateHost:
        "Cloudflare, Fly.io ve Surge ile yayınlamak için bu bilgisayardaki Amble dosyasını güncelleyin.",
      fromProjectFile: "Hedef projedeki bir dosyadan gelir.",
    },
  },
  "zh-TW": {
    ownerScripts: {
      heading: "您的發布腳本",
      hint: "保存在該電腦上、項目以外。只有這些才能運作。",
      empty: "尚未發布腳本。",
      ownerOnly: "Only an Owner of this computer can add or change scripts.",
      updateHost:
        "Update Amble on this computer to create your own publish scripts.",
      add: "新劇本",
      edit: "編輯",
      delete: "刪除",
      confirmDelete: "刪除{{label}}",
      name: "名稱",
      command: "指令",
      commandHint: "一個程式及其參數。引用包含空格的參數。沒有管道或&&鏈條。",
      commandInvalid:
        "Finish the quotes, and remove pipes, redirects and && chains.",
      desktop: "也顯示在桌面下",
      save: "儲存",
      cancel: "取消",
      failed: "無法儲存變更。檢查連接並重試。",
      needsReview:
        "保存 {{label}} 后 package.json 脚本发生更改。再次編輯並保存以運行它。",
      suggestions: "根據專案文件建議",
      suggestionsHint:
        "在您添加它們之前，它們無法運行。以后的文件更改不会更改您保存的内容。",
      addSuggestion: "加入",
      reviewSuggestion: "查看專案的版本",
      differs: "該專案文件與您儲存的腳本不同。",
      desktopHint:
        "運行所有者為此項目添加的命令。它确定源、构建目标、签名和目的地。",
      versionHeading: "Android版本步驟",
      versionHint: "在每個 Android 發布版本之前運行。",
      versionNone: "Amble的預設版本步驟",
      versionPending:
        "Android releases wait until you add the suggested command or choose the default.",
      versionSuggested: "項目建議：{{command}}",
      versionSet: "設定命令",
      versionDefault: "使用預設值",
      versionReset: "刪除設定",
      versionCredentials: "為該命令提供 Google Play 鍵",
    },
    webProviders: {
      updateHost:
        "Update Amble on this computer to publish with Cloudflare, Fly.io and Surge.",
      fromProjectFile: "目標來自專案中的文件。",
    },
  },
} as const;
