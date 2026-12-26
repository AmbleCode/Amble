import type { SupportedLocale } from "../locales";

// The owner's sandboxed agent tools setting in the selected computer's Settings. It says what is
// contained and what is not. Other languages show this copy until they are translated.
const en = {
  title: "Sandboxed agent tools",
  alpha: "Alpha",
  enable: {
    label: "Use sandboxed agent tools",
    hint: "Off by default. While this is off, nothing about how agents run changes.",
  },
  covered:
    "Contained: Amble AI and remote-model agents run their Amble file and shell tools in the container. Not contained: agents that run inside a provider’s own app, such as Claude and Codex, because they run their own tools.",
  hint: "Run an agent’s Amble file and shell tools in a Docker or Podman container instead of directly on this computer. Tools that run inside a provider’s own app, such as Claude or Codex, are not contained.",
  status: {
    loading: "Loading this computer’s setting…",
    engineDocker: "Docker is running on this computer.",
    engineNone:
      "Neither Docker nor Podman is running here. Sandboxed agents will not be able to use their tools.",
    enginePodman: "Podman is running on this computer.",
    invalid: "The saved sandbox settings could not be used, so the sandbox is off.",
    failed: "Could not read this computer’s setting. Reconnect and try again.",
    saveFailed: "Could not save. The previous setting is still in effect.",
    saved: "Saved. Containers are rebuilt on next use when a setting changed.",
  },
  mode: {
    label: "Which sessions",
    off: "Off",
    nonMain: "Bots and background",
    all: "Every session",
  },
  scope: {
    label: "One container per",
    agent: "Agent",
    session: "Session",
    shared: "Shared",
  },
  access: {
    label: "Workspace access",
    none: "None",
    ro: "Read-only",
    rw: "Read and write",
  },
  image: { label: "Image", hint: "The image a container starts from." },
  setup: {
    label: "First-run setup command",
    hint: "Runs once, with sh -lc, after a container is created. The network is off by default, so installs need a network setting.",
  },
  folders: {
    label: "Extra folders",
    hint: "One absolute folder path per line. Folders are read-only; add |rw after a path to allow writes.",
  },
  save: "Save",
  retry: "Try again",
};

type Copy = typeof en;

export const sandboxToolsResources: Record<SupportedLocale, Copy> = {
  en,
  ar: en,
  es: en,
  fr: en,
  ja: en,
  ko: en,
  "pt-BR": en,
  ru: en,
  uk: en,
  "zh-CN": {
    title: "沙盒化智能体工具",
    alpha: "Alpha 版",
    enable: {
      label: "使用沙盒化智能体工具",
      hint: "默认关闭。关闭时，智能体的运行方式不会有任何变化。",
    },
    covered:
      "已隔离：Amble AI 和远程模型智能体的 Amble 文件和 shell 工具在容器中运行。未隔离：在提供商自带应用内运行的智能体（如 Claude 和 Codex），因为它们运行自己的工具。",
    hint: "让智能体的 Amble 文件和 shell 工具在 Docker 或 Podman 容器中运行，而不是直接在这台电脑上运行。在提供商自带应用内运行的工具（如 Claude 或 Codex）不会被隔离。",
    status: {
      loading: "正在加载这台电脑的设置…",
      engineDocker: "Docker 正在这台电脑上运行。",
      engineNone: "这里没有运行 Docker 或 Podman。沙盒化智能体将无法使用其工具。",
      enginePodman: "Podman 正在这台电脑上运行。",
      invalid: "无法使用已保存的沙盒设置，因此沙盒已关闭。",
      failed: "无法读取这台电脑的设置。请重新连接后再试。",
      saveFailed: "无法保存。先前的设置仍然有效。",
      saved: "已保存。设置更改后，容器会在下次使用时重建。",
    },
    mode: {
      label: "适用的会话",
      off: "关闭",
      nonMain: "机器人和后台",
      all: "所有会话",
    },
    scope: {
      label: "每个容器对应一个",
      agent: "智能体",
      session: "会话",
      shared: "共享",
    },
    access: {
      label: "工作区访问",
      none: "无",
      ro: "只读",
      rw: "读写",
    },
    image: { label: "镜像", hint: "容器启动所用的镜像。" },
    setup: {
      label: "首次运行设置命令",
      hint: "容器创建后使用 sh -lc 运行一次。网络默认关闭，因此安装操作需要网络设置。",
    },
    folders: {
      label: "额外文件夹",
      hint: "每行一个绝对文件夹路径。文件夹为只读；在路径后添加 |rw 可允许写入。",
    },
    save: "保存",
    retry: "重试",
  },
};
