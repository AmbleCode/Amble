import type { SupportedLocale } from "../locales";

/** Publish setup assistant copy, merged under the `storePublishTools` namespace. */
export const publishSetupAssistantResources = {
  en: {
    assistant: {
      title: "Need help setting up?",
      hint: "An agent checks what is missing. You approve every change.",
      button: "Ask an agent",
      prompt:
        "Help me set up Publish for this project. Check what is missing with get_publish_setup and inspect_publish, then walk me through it one step at a time. Only change something after I agree. I add keys and passwords myself in Publish, so never ask me to paste them here.",
    },
  },
  ar: {
    assistant: {
      title: "هل تحتاج إلى مساعدة في الإعداد؟",
      hint: "يتحقق وكيل مما ينقص، وأنت توافق على كل تغيير.",
      button: "اسأل وكيلاً",
      prompt:
        "ساعدني في إعداد النشر لهذا المشروع. تحقّق مما ينقص باستخدام get_publish_setup وinspect_publish، ثم أرشدني خطوة بخطوة. لا تغيّر شيئاً إلا بعد موافقتي. سأضيف المفاتيح وكلمات المرور بنفسي في النشر، فلا تطلب مني لصقها هنا.",
    },
  },
  es: {
    assistant: {
      title: "¿Necesitas ayuda para configurarlo?",
      hint: "Un agente revisa lo que falta. Tú apruebas cada cambio.",
      button: "Preguntar a un agente",
      prompt:
        "Ayúdame a configurar Publicar en este proyecto. Comprueba qué falta con get_publish_setup e inspect_publish y guíame paso a paso. Cambia algo solo cuando yo esté de acuerdo. Las claves y contraseñas las añado yo en Publicar, así que no me pidas que las pegue aquí.",
    },
  },
  fr: {
    assistant: {
      title: "Besoin d’aide pour la configuration ?",
      hint: "Un agent vérifie ce qui manque. Vous approuvez chaque modification.",
      button: "Demander à un agent",
      prompt:
        "Aide-moi à configurer Publier pour ce projet. Vérifie ce qui manque avec get_publish_setup et inspect_publish, puis guide-moi étape par étape. Ne modifie rien sans mon accord. J’ajoute moi-même les clés et les mots de passe dans Publier : ne me demande jamais de les coller ici.",
    },
  },
  ja: {
    assistant: {
      title: "設定のお手伝いが必要ですか？",
      hint: "エージェントが不足を確認します。変更はすべてあなたが承認します。",
      button: "エージェントに相談",
      prompt:
        "このプロジェクトの公開設定を手伝ってください。get_publish_setup と inspect_publish で不足しているものを確認し、1 ステップずつ案内してください。変更は私が同意してからにしてください。キーとパスワードは私が公開画面で追加するので、ここに貼るよう求めないでください。",
    },
  },
  ko: {
    assistant: {
      title: "설정에 도움이 필요하신가요?",
      hint: "에이전트가 빠진 항목을 확인합니다. 모든 변경은 직접 승인합니다.",
      button: "에이전트에게 묻기",
      prompt:
        "이 프로젝트의 게시 설정을 도와주세요. get_publish_setup과 inspect_publish로 빠진 것을 확인한 다음 한 단계씩 안내해 주세요. 제가 동의한 뒤에만 변경하세요. 키와 비밀번호는 제가 게시 화면에서 직접 추가하니 여기에 붙여넣으라고 하지 마세요.",
    },
  },
  "pt-BR": {
    assistant: {
      title: "Precisa de ajuda para configurar?",
      hint: "Um agente verifica o que falta. Você aprova cada alteração.",
      button: "Perguntar a um agente",
      prompt:
        "Ajude-me a configurar Publicar neste projeto. Veja o que falta com get_publish_setup e inspect_publish e me oriente um passo de cada vez. Só altere algo depois que eu concordar. Eu mesmo adiciono chaves e senhas em Publicar, então nunca peça que eu as cole aqui.",
    },
  },
  ru: {
    assistant: {
      title: "Нужна помощь с настройкой?",
      hint: "Агент проверит, чего не хватает. Каждое изменение одобряете вы.",
      button: "Спросить агента",
      prompt:
        "Помоги настроить публикацию этого проекта. Проверь, чего не хватает, с помощью get_publish_setup и inspect_publish и проведи меня по шагам. Меняй что-либо только после моего согласия. Ключи и пароли я добавляю сам в окне публикации, поэтому не проси вставлять их сюда.",
    },
  },
  uk: {
    assistant: {
      title: "Потрібна допомога з налаштуванням?",
      hint: "Агент перевірить, чого бракує. Кожну зміну схвалюєте ви.",
      button: "Запитати агента",
      prompt:
        "Допоможи налаштувати публікацію цього проєкту. Перевір, чого бракує, за допомогою get_publish_setup та inspect_publish і проведи мене крок за кроком. Змінюй щось лише після моєї згоди. Ключі та паролі я додаю сам у вікні публікації, тож не проси вставляти їх сюди.",
    },
  },
  "zh-CN": {
    assistant: {
      title: "需要帮忙设置吗？",
      hint: "代理会检查缺少什么。每项更改都由你批准。",
      button: "询问代理",
      prompt:
        "帮我为这个项目设置发布。用 get_publish_setup 和 inspect_publish 检查缺少什么，然后一步一步指导我。只有在我同意后才做更改。密钥和密码由我自己在发布界面添加，不要让我粘贴到这里。",
    },
  },
} as const satisfies Record<SupportedLocale, { assistant: Record<string, string> }>;
