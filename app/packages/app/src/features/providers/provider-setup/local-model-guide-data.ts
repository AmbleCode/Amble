import type { LocalModelScreenshotId } from "./local-model-screenshots";

export type LocalModelRunner = "ollama" | "lmstudio" | "llamacpp";
export const localModelRunnerNames = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  llamacpp: "llama.cpp",
} as const;

export interface LocalModelGuideInstruction {
  title: string;
  text: string;
  screenshot?: LocalModelScreenshotId;
  caption?: string;
  command?: string;
}
export interface LocalModelGuideStep {
  title: string;
  /** One sentence: what this step achieves. */
  summary: string;
  paragraphs: readonly string[];
  /** How the reader knows the step worked, shown as a check before moving on. */
  success?: string;
  instructions?: readonly LocalModelGuideInstruction[];
  links?: readonly { label: string; url: string }[];
  code?: string;
}

// Written steps checked against the official docs on 2026-09-20. Screenshots are
// from the successful macOS recordings; LM Studio has no verified recording.
export function localModelGuideSteps(runner: LocalModelRunner): readonly LocalModelGuideStep[] {
  const name = localModelRunnerNames[runner];
  const llama = runner === "llamacpp";
  const address = (
    {
      ollama: "http://127.0.0.1:11434",
      llamacpp: "http://127.0.0.1:8085",
      lmstudio: "http://127.0.0.1:1234",
    } as const
  )[runner];
  const configuration = JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      provider: {
        [runner]: {
          npm: "@ai-sdk/openai-compatible",
          name: `${name} (local)`,
          options: { baseURL: `${address}/v1` },
          models: { YOUR_MODEL_ID: { name: "My local model" } },
        },
      },
    },
    null,
    2,
  );
  return [
    {
      title: "Start on your computer",
      summary:
        "Pick an app that runs AI models on this computer. You'll download a model, check it replies, then add it to Amble.",
      paragraphs: [
        "Ollama uses an app and terminal commands. LM Studio has a visual model browser. llama.cpp runs model files from a terminal.",
        "Do this on the computer running your Amble host, even if you're reading on your phone. You'll need internet, free disk space, and enough memory for the model and your other apps. Check the model's license and tool-use support before downloading.",
        ...(runner === "lmstudio"
          ? [
              "LM Studio's steps follow its official documentation; its windows may look different from these descriptions.",
            ]
          : []),
      ],
    },
    {
      title: `Install ${name}`,
      summary: `Install ${name} from its official site. You'll download a model in the next step.`,
      success: llama
        ? "the version command prints a version number."
        : `${name} opens without an error.`,
      paragraphs: [],
      instructions: [
        {
          title: "Choose the official download",
          text: llama
            ? "Open the official releases page. Choose the archive for your operating system, processor and compute backend; extract it and keep the executables and libraries together. The screenshot shows build b10964 used in our recording, not a required version."
            : `Choose Download ${name} below, then pick your operating system. Windows: run the installer. Mac: drag the app into Applications and open it. Linux: follow the official instructions.`,
          screenshot: (
            { ollama: "ollama-install", llamacpp: "llama-release", lmstudio: undefined } as const
          )[runner],
          caption: (
            {
              ollama: "macOS example: copy Ollama into Applications, then open the installed app.",
              llamacpp: "Official llama.cpp release page from the recorded installation.",
              lmstudio: undefined,
            } as const
          )[runner],
        },
        {
          title: "Open the installed runner",
          text: (
            {
              llamacpp:
                "Open a terminal in the extracted folder and check the version. macOS/Linux: ./llama-cli --version. Windows PowerShell: .\\llama-cli.exe --version. If your archive has a bin folder, use the executable there.",
              ollama:
                "Open Ollama and finish its setup, choosing local use if asked. Then open a new Terminal (Mac, Linux) or PowerShell (Windows) window so the ollama command works.",
              lmstudio:
                "Open LM Studio. If your computer blocks it from opening, follow LM Studio's help first, then come back.",
            } as const
          )[runner],
        },
      ],
      links: [
        {
          label: `Download ${name}`,
          url: (
            {
              ollama: "https://ollama.com/download",
              llamacpp: "https://github.com/ggml-org/llama.cpp/releases",
              lmstudio: "https://lmstudio.ai/download",
            } as const
          )[runner],
        },
        {
          label: "Official installation help",
          url: (
            {
              ollama: "https://docs.ollama.com/quickstart",
              llamacpp: "https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md",
              lmstudio: "https://lmstudio.ai/docs/app",
            } as const
          )[runner],
        },
      ],
    },
    {
      title: "Download and try one model",
      summary: "Download a small model and make sure it answers, before involving Amble.",
      success: "the model replies to your message.",
      paragraphs: [],
      instructions: (
        {
          ollama: [
            {
              title: "Download the weights",
              text: "Paste this into Terminal or PowerShell and wait until it says success. The recorded download was about 2.5 GB. Keep the full model tag shown here to use the local model.",
              command: "ollama pull qwen3:4b-instruct",
            },
            {
              title: "Ask for a local reply",
              text: "Run this. You should get a short greeting back. Leave Ollama running. Use ollama list to see downloaded models and ollama ps to see loaded models.",
              command: 'ollama run qwen3:4b-instruct "Say hello in one sentence."',
              screenshot: "ollama-reply",
              caption:
                "Actual terminal output from the recorded download and successful local reply.",
            },
          ],
          llamacpp: [
            {
              title: "Download and start the server",
              text: "In the extracted binary folder, run this single-line macOS/Linux command. In PowerShell replace ./llama-server with .\\llama-server.exe. It downloads a small GGUF model, gives it the ID local-demo, and serves it on this computer. Keep the terminal open.",
              command:
                "./llama-server -hf ggml-org/Qwen3.5-0.8B-GGUF:Q4_0 --host 127.0.0.1 --port 8085 -c 4096 --alias local-demo --reasoning off --cors-origins http://127.0.0.1:8085",
            },
            {
              title: "Try the browser chat",
              text: "After the server finishes loading, open http://127.0.0.1:8085 in a browser. Ask a short question and wait for a reply. Ctrl+C in the server terminal stops it.",
              screenshot: "llama-chat",
              caption: "The recorded llama.cpp server answering a reading-list question.",
            },
          ],
          lmstudio: [
            {
              title: "Download in Discover",
              text: "Open Discover (Command+2 on Mac, Ctrl+2 on Windows/Linux), search for a model, and check its publisher, license, format and size. Download a small compatible instruction model that fits your machine.",
            },
            {
              title: "Load and chat",
              text: 'Open Chat, select your downloaded model in the model loader, and wait for it to load. Send "Say hello in one sentence." Continue after you receive a reply.',
            },
            {
              title: "Start its local API",
              text: "Open Developer and turn on Start server. Keep network sharing off. Note the displayed address and exact model identifier; the usual local port is 1234.",
            },
          ],
        } as const
      )[runner],
      links: [
        {
          label: "Model and server help",
          url: (
            {
              ollama: "https://docs.ollama.com/quickstart",
              llamacpp: "https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md",
              lmstudio: "https://lmstudio.ai/docs/developer/core/server",
            } as const
          )[runner],
        },
      ],
    },
    {
      title: "Add the model in Amble",
      summary: `Let Amble find your ${name} model and select it for new conversations.`,
      success: "Local Models shows Ready to use and you've chosen Use Model.",
      paragraphs: [
        `Keep ${name} and its local server running. If Amble offers to set up OpenCode, complete that setup: it's the coding agent that uses local models. You can close this guide and reopen it from Setup guide without losing your catalog edits. Adding a connection does not download or move model files.`,
      ],
      instructions: [
        {
          title: "Open Local models",
          text: "Open Settings → AI & Agents → Providers and choose Local models. Older layouts show Providers directly in Settings. An empty collection starts discovery; otherwise choose Add Local Model.",
          screenshot: "amble-settings",
          caption: "Earlier recorded layout: the current Providers tab is inside AI & Agents.",
        },
        llama
          ? {
              title: "Connect your server",
              text: `Under Don't see your model?, choose Connect to a local server. Enter ${address} (or your port) and choose Test Connection. When it says Connected and shows local-demo, choose Add.`,
              screenshot: "amble-manual",
              caption: "Successful connection to the recorded llama.cpp server on port 8085.",
            }
          : {
              title: "Add the discovered model",
              text: `Choose Add beside your ${name} model. Not listed? Make sure ${name} is running and choose Scan Again. For a different address, choose Connect to a local server, enter ${address} (or your port), then Test Connection.`,
              screenshot: "amble-discover",
              caption:
                "Ollama example: Add appears beneath each discovered model. LM Studio model names will differ.",
            },
        {
          title: "Select Use Model",
          text: "When it shows Ready to use, choose Use Model. The model now appears in the model picker for new conversations.",
          screenshot: "amble-use",
          caption: "Ollama example: the saved connection is ready to select.",
        },
      ],
      code: configuration,
      links: [
        { label: "OpenCode configuration help", url: "https://opencode.ai/docs/config/#global" },
      ],
    },
    {
      title: "Try it in Amble",
      summary: "Give your local model a small, safe task in a real project.",
      success:
        "the answer describes what's really in your file. Then ask for small edits, one at a time.",
      paragraphs: [
        "Finishing this guide does not mark a provider ready. Check the model yourself in a new conversation.",
      ],
      instructions: [
        {
          title: "Start with a small, read-only task",
          text: 'Open a test project, start a new conversation with your local model selected, and ask: "Read README.md and summarize it. Do not change files or run commands."',
          screenshot: "amble-result",
          caption:
            "Actual Ollama task: the model read the demo README and returned its three categories. This does not establish every model's coding ability.",
        },
        {
          title: "Check context and memory",
          text: "A model that chats well may still struggle to edit files. Coding agents need tool-use support. Context is how much of the conversation and project the model can consider at once. Ollama recommends 64k or more for agent work, which needs more memory. While the model is loaded, ollama ps shows its context and processor.",
        },
        {
          title: "If it does not respond",
          text: "Connection refused: start the runner or its server and check the port. Model missing: choose Scan Again and check its exact name. Slow or out of memory: try a smaller model and a smaller task. Can't edit files: try a model with tool-use support.",
        },
      ],
      links: [
        { label: "Context and memory help", url: "https://docs.ollama.com/context-length" },
        {
          label: "Full installation walkthrough",
          url: "https://www.amblecode.com/blog/install-open-models-on-your-pc.html",
        },
      ],
    },
  ];
}
