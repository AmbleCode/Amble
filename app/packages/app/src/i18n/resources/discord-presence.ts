import type { SupportedLocale } from "../locales";

type DiscordPresenceStrings = Record<
  "title" | "label" | "hint" | "countLabel" | "countHint",
  string
>;

export const discordPresenceResources = {
  en: {
    title: "Discord Rich Presence",
    label: "Share Amble activity",
    hint: "Show “Using Amble” and elapsed time on your Discord profile.",
    countLabel: "Share running agent count",
    countHint: "Include the number of agents running on this computer.",
  },
  ar: {
    title: "الحضور المفصّل في Discord",
    label: "مشاركة نشاط Amble",
    hint: "عرض حالة استخدام Amble والوقت المنقضي في ملفك الشخصي على Discord.",
    countLabel: "مشاركة عدد الوكلاء قيد التشغيل",
    countHint: "تضمين عدد الوكلاء قيد التشغيل على هذا الكمبيوتر.",
  },
  es: {
    title: "Presencia enriquecida de Discord",
    label: "Compartir la actividad de Amble",
    hint: "Muestra que estás usando Amble y el tiempo transcurrido en tu perfil de Discord.",
    countLabel: "Compartir el número de agentes en ejecución",
    countHint: "Incluye el número de agentes que se ejecutan en este equipo.",
  },
  fr: {
    title: "Présence enrichie Discord",
    label: "Partager l’activité d’Amble",
    hint: "Affiche l’utilisation d’Amble et le temps écoulé sur votre profil Discord.",
    countLabel: "Partager le nombre d’agents en cours d’exécution",
    countHint: "Inclut le nombre d’agents en cours d’exécution sur cet ordinateur.",
  },
  ja: {
    title: "Discord リッチプレゼンス",
    label: "Amble のアクティビティを共有",
    hint: "Discord プロフィールに Amble を使用中であることと経過時間を表示します。",
    countLabel: "実行中のエージェント数を共有",
    countHint: "このコンピューターで実行中のエージェント数を表示します。",
  },
  ko: {
    title: "Discord 리치 프레즌스",
    label: "Amble 활동 공유",
    hint: "Discord 프로필에 Amble 사용 상태와 경과 시간을 표시합니다.",
    countLabel: "실행 중인 에이전트 수 공유",
    countHint: "이 컴퓨터에서 실행 중인 에이전트 수를 표시합니다.",
  },
  "pt-BR": {
    title: "Presença avançada do Discord",
    label: "Compartilhar atividade do Amble",
    hint: "Mostra que você está usando o Amble e o tempo decorrido no seu perfil do Discord.",
    countLabel: "Compartilhar o número de agentes em execução",
    countHint: "Inclui o número de agentes em execução neste computador.",
  },
  ru: {
    title: "Расширенное присутствие в Discord",
    label: "Делиться активностью в Amble",
    hint: "Показывает использование Amble и прошедшее время в вашем профиле Discord.",
    countLabel: "Делиться числом запущенных агентов",
    countHint: "Показывает число агентов, запущенных на этом компьютере.",
  },
  uk: {
    title: "Розширений статус у Discord",
    label: "Ділитися активністю в Amble",
    hint: "Показує використання Amble й час від початку у вашому профілі Discord.",
    countLabel: "Ділитися кількістю запущених агентів",
    countHint: "Показує кількість агентів, запущених на цьому комп’ютері.",
  },
  "zh-CN": {
    title: "Discord 丰富状态",
    label: "分享 Amble 活动",
    hint: "在 Discord 个人资料中显示正在使用 Amble 及已用时长。",
    countLabel: "分享运行中的智能体数量",
    countHint: "显示此电脑上正在运行的智能体数量。",
  },
} satisfies Record<SupportedLocale, DiscordPresenceStrings>;
