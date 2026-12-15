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
  "zh-CN": en,
};
