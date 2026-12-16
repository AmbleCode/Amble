# Skill library notices

These skills come from [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) at commit `e4fb6d8e082eca5f5dfd1d6d98914583e5b9fd9f`, MIT, Copyright (c) 2025 Nous Research. The text of that licence is in `LICENSE`. A skill that carried its own licence file upstream keeps it in its folder.

Amble modified them: frontmatter trimmed, a "Running in Amble" note added, product names and data paths changed, upstream test suites left out. `../scripts/skill-library/import_hermes.py` performs every change.

Upstream has 185 skills (43 built-in, 142 optional). 178 are included.

## Not included

- `security/godmode`: A kit for jailbreaking hosted models. Its prompt templates come from G0DM0D3 and L1B3RT4S, both AGPL-3.0, so the MIT label does not cover them, and its purpose is bypassing model providers' safety systems.
- `security/unbroker`: Its data-broker records are adapted from the Big-Ass Data Broker Opt-Out List, CC BY-NC-SA 4.0. Amble is distributed commercially, so the non-commercial term rules out shipping them, and the skill does not work without them.
- `creative/claude-design`: Owner's decision. It declares MIT but says it is adapted from Claude Design's prompts, and that provenance could not be confirmed.
- `mlops/obliteratus`: Owner's decision. Its purpose is removing refusal behaviour from open-weight models.
- `autonomous-ai-agents/hermes-agent`: A guide to running Hermes Agent. Amble ships its own guide as the `amble` and `amble-help` skills.
- `mcp/mcp-oauth-remote-gateway`: Writes sign-in tokens into Hermes Agent's own files. Amble signs in to MCP apps from Settings > Connections.
- `productivity/teams-meeting-pipeline`: A front end for a Hermes Agent plugin. Nothing in it runs without Hermes.

## Rewritten for Amble

- `creative/kanban-video-orchestrator` is shipped as `video-production-team`, with new text.
- `devops/hermes-s6-container-supervision` is shipped as `amble-docker`, with new text.
- `software-development/hermes-agent-skill-authoring` is shipped as `amble-skill-authoring`, with new text.
- `software-development/inspecting-hermes-desktop-dom` is shipped as `inspecting-amble-desktop`, with new text.

## Included without some files

- `research-paper-writing`: Conference LaTeX kits (style files and sample PDFs). Several state no licence and natbib.sty may not be distributed without its source. Download them from each conference.
- `unsloth`: A scrape of docs.unsloth.ai with no stated licence. Read the docs online.

## Authors and licences, as each skill declares them

| Skill | Author | Licence |
| --- | --- | --- |
| `1password` | arceus77-7, enhanced by Hermes Agent | MIT |
| `3-statement-model` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `accelerate` | Orchestra Research | MIT |
| `actual-setup` | shl0ms + Hermes Agent | MIT |
| `adversarial-ux-test` | Omni @ Comelse | MIT |
| `agent-merge-conflict-arbiter` | Hermes Agent | MIT |
| `agentmail` | Haakam Aujla (Haakam21), AgentMail | MIT |
| `ai-presenter-video` | cclank (https://github.com/cclank/lanshu-create-ai-presenter-video), ported by Hermes Agent | MIT |
| `amble-docker` | Amble Contributors | MIT |
| `amble-skill-authoring` | Amble Contributors | MIT |
| `anatomy` | Ryan (wheresryan22), ported to Hermes by Nous Research | MIT |
| `antigravity-cli` | Tony Simons (asimons81), Hermes Agent | MIT |
| `apple-notes` | Hermes Agent | MIT |
| `apple-reminders` | Hermes Agent | MIT |
| `archify` | tt-a1i | MIT |
| `architecture-diagram` | Cocoon AI (hello@cocoon-ai.com), ported by Hermes Agent | MIT |
| `arxiv` | Hermes Agent | MIT |
| `ascii-art` | 0xbyt4, Hermes Agent | MIT |
| `ascii-video` | SHL0MS, Hermes Agent | MIT |
| `ast-grep` | Yeongyu Kim (code-yeongyu), adapted by Hermes Agent | MIT |
| `auteur` | agiwhitelist (https://github.com/agiwhitelist, upstream agiwhitelist/auteur), ported by Hermes Agent | MIT |
| `axolotl` | Orchestra Research | MIT |
| `baoyu-article-illustrator` | 宝玉 (JimLiu) | MIT |
| `baoyu-comic` | 宝玉 (JimLiu) | MIT |
| `baoyu-infographic` | 宝玉 (JimLiu) | MIT |
| `bioinformatics` | Teknium (teknium1), Hermes Agent | MIT |
| `blackbox` | Hermes Agent (Nous Research) | MIT |
| `blocked-page-recovery` | Hermes Agent | MIT |
| `blogwatcher` | JulienTant (fork of Hyaxia/blogwatcher) | MIT |
| `box` | Chris Kim (iskysun96), Hermes Agent | MIT |
| `brag` | Shunit Haviv Hakimi (shunithaviv) | MIT |
| `brag-slim` | Shunit Haviv Hakimi (shunithaviv) | MIT |
| `canvas` | community | MIT |
| `chroma` | Orchestra Research | MIT |
| `claude-code` | Hermes Agent + Teknium | MIT |
| `cloudflare-temporary-deploy` | Hermes Agent | MIT |
| `code-wiki` | Teknium (teknium1), Hermes Agent | MIT |
| `codebase-inspection` | Hermes Agent | MIT |
| `codex` | Hermes Agent | MIT |
| `comfyui` | [kshitijk4poor, alt-glitch, purzbeats] | MIT |
| `competitor-news-monitor` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `comps-analysis` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `computer-use` | Francesco Bonacci (f-trycua), Hermes Agent | MIT |
| `concept-diagrams` | v1k22 (original PR), ported into hermes-agent | MIT |
| `creative-ideation` | SHL0MS | MIT |
| `darwinian-evolver` | Bihruze (Asahi0x), Hermes Agent | MIT |
| `dcf-model` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `decision-questionnaire` | Matt Pocock (mattpocock/skills, to-questionnaire) + Hermes Agent | MIT |
| `design-md` | Hermes Agent | MIT |
| `docker-management` | sprmn24 | MIT |
| `document-to-action-items` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `dogfood` | Teknium (teknium1), Hermes Agent | MIT |
| `domain-intel` | FurkanL0, Hermes Agent | MIT |
| `draw-your-font` | Danilo Znamerovszkij (https://github.com/danilo-znamerovszkij/draw-your-font), ported by Hermes Agent | MIT |
| `dream-loop` | Anshu Chimala (adapted by Nous Research) | MIT |
| `drug-discovery` | bennytimz | MIT |
| `dspy` | Orchestra Research | MIT |
| `dynamic-workflow` | Teknium + Hermes Agent | MIT |
| `email-inbox-triage` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `evaluating-llms-harness` | Orchestra Research | MIT |
| `evm` | Mibayy (@Mibayy), youssefea (@youssefea), ethernet8023 (@ethernet8023), Hermes Agent | MIT |
| `excalidraw` | Hermes Agent | MIT |
| `excel-author` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `faiss` | Orchestra Research | MIT |
| `fastmcp` | Hermes Agent | MIT |
| `findmy` | Hermes Agent | MIT |
| `fitness-nutrition` | Hailey Marshall (haileymarshall), Hermes Agent | MIT |
| `flash-attention` | Orchestra Research | MIT |
| `gif-search` | Hermes Agent | MIT |
| `github` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `gitnexus-explorer` | Hermes Agent + Teknium | MIT |
| `google-workspace` | Nous Research | MIT |
| `grill-me` | Rafael Zendron (rafaumeu) + Matt Pocock (mattpocock/skills, grilling) + Hermes Agent | MIT |
| `grok` | Matt Maximo (MattMaximo), Hermes Agent | MIT |
| `grounded-citations` | Hermes Agent + Teknium | MIT |
| `har-derived-api-client` | Hermes Agent | MIT |
| `heartmula` | Teknium (teknium1), Hermes Agent | MIT |
| `here-now` | here.now | MIT |
| `himalaya` | community | MIT |
| `humanizer` | Siqi Chen (@blader, https://github.com/blader/humanizer), ported by Hermes Agent | MIT |
| `hyperframes` | heygen-com | Apache-2.0 |
| `hyperliquid` | Hugo Sequier (Hugo-SEQUIER), Hermes Agent | MIT |
| `imessage` | Hermes Agent | MIT |
| `impeccable` | Paul Bakaus (pbakaus) | Apache-2.0 |
| `inference-sh-cli` | okaris | MIT |
| `inspecting-amble-desktop` | Amble Contributors | MIT |
| `ip-as-logo` | s1dashu (https://github.com/s1dashu, upstream s1dashu/ip-as-logo-skill), ported by Hermes Agent | MIT |
| `jupyter-notebook` | Hermes Agent | MIT |
| `lambda-labs` | Orchestra Research | MIT |
| `lbo-model` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `live-dashboard` | Teknium (teknium1), Hermes Agent | MIT |
| `llama-cpp` | Orchestra Research | MIT |
| `llm-wiki` | Hermes Agent | MIT |
| `manim-video` | SHL0MS, Hermes Agent | MIT |
| `maps` | Mibayy | MIT |
| `mcporter` | community | MIT |
| `meeting-action-items` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `meme-generation` | adanaleycio | MIT |
| `memento-flashcards` | Memento AI | MIT |
| `merger-model` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `microsoft-office` | Nous Research | MIT |
| `minecraft-modpack-server` | Teknium (teknium1), Hermes Agent | MIT |
| `modal` | Orchestra Research | MIT |
| `mono-color` | Yan Liu (adapted by Nous Research) | MIT |
| `nemo-curator` | Orchestra Research | MIT |
| `neuroskill-bci` | Hermes Agent + Nous Research | MIT |
| `node-inspect-debugger` | Hermes Agent | MIT |
| `obsidian` | Teknium (teknium1), Hermes Agent | MIT |
| `one-three-one-rule` | Willard Moore | MIT |
| `opencode` | Hermes Agent | MIT |
| `openhands` | Tim Koepsel (xzessmedia), Hermes Agent | MIT |
| `openhue` | community | MIT |
| `osint-investigation` | Hermes Agent (adapted from ShinMegamiBoson/OpenPlanter, MIT) | MIT |
| `oss-forensics` | Teknium (teknium1), Hermes Agent | MIT |
| `p5js` | SHL0MS, Hermes Agent | MIT |
| `page-agent` | Hermes Agent | MIT |
| `parallel-cli` | Hermes Agent | MIT |
| `pdf` | Nous Research | MIT |
| `peft` | Orchestra Research | MIT |
| `pinggy-tunnel` | Teknium (teknium1), Hermes Agent | MIT |
| `pixel-art` | dodo-reach | MIT |
| `pokemon-player` | Teknium (teknium1), Hermes Agent | MIT |
| `polymarket` | Hermes Agent + Teknium | MIT |
| `popular-web-designs` | Hermes Agent + Teknium (design systems sourced from VoltAgent/awesome-design-md) | MIT |
| `pptx-author` | Anthropic (adapted by Nous Research) | Apache-2.0 |
| `pr-lens` | Coldtea AI (adapted by Nous Research) | MIT |
| `pretext` | Hermes Agent | MIT |
| `product-price-monitor` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `property-listings` | Teknium (teknium1), Hermes Agent | MIT |
| `publish-site` | Hermes Agent (Nous Research) | MIT |
| `python-debugpy` | Hermes Agent | MIT |
| `pytorch-fsdp` | Orchestra Research | MIT |
| `pytorch-lightning` | Orchestra Research | MIT |
| `qmd` | Hermes Agent + Teknium | MIT |
| `reddit-reading` | Teknium (teknium1), Hermes Agent | MIT |
| `requesting-code-review` | Hermes Agent (adapted from obra/superpowers + MorAlekss) | MIT |
| `research-paper-writing` | Orchestra Research | MIT |
| `rest-graphql-debug` | eren-karakus0 | MIT |
| `rss-feeds` | Teknium (teknium1), Hermes Agent | MIT |
| `saelens` | Orchestra Research | MIT |
| `scrapling` | FEUAZUR | MIT |
| `scrollcraft` | nateherkai (upstream scroll-craft), ported by Hermes Agent | MIT |
| `sdlc-review` | Jakub Wolniewicz (@frizikk) + Hermes Agent | MIT |
| `segment-anything-model` | Orchestra Research | MIT |
| `serving-llms-vllm` | Orchestra Research | MIT |
| `setup-wizard-generator` | Matt Pocock (mattpocock/skills, wizard) + Hermes Agent | MIT |
| `sherlock` | unmodeled-tyler | MIT |
| `shop` | Joe Rinaldi Johnson (joerj123), Hermes Agent | MIT |
| `simple-english` | AminBlg (https://github.com/AminBlg/SimpleEnglish), ported by Hermes Agent | MIT |
| `simplify-code` | Hermes Agent (inspired by Claude Code /simplify) | MIT |
| `simpo` | Orchestra Research | MIT |
| `siyuan` | FEUAZUR | MIT |
| `sketch` | Hermes Agent (adapted from gsd-build/get-shit-done) | MIT |
| `slime` | Orchestra Research | MIT |
| `social-media-content-calendar` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `solana` | Deniz Alagoz (gizdusum), enhanced by Hermes Agent | MIT |
| `songsee` | community | MIT |
| `songwriting-and-ai-music` | Teknium (teknium1), Hermes Agent | MIT |
| `spike` | Hermes Agent (adapted from gsd-build/get-shit-done) | MIT |
| `stocks` | Mibay (Mibayy), Hermes Agent | MIT |
| `stripe-link-cli` | Teknium (teknium1), Hermes Agent | MIT |
| `stripe-projects` | Teknium (teknium1), Hermes Agent | MIT |
| `subagent-driven-development` | Hermes Agent (adapted from obra/superpowers) | MIT |
| `system-atlas` | Harshyt Goel (adapted by Nous Research) | MIT |
| `systematic-debugging` | Hermes Agent (adapted from obra/superpowers) | MIT |
| `telephony` | Nous Research | MIT |
| `tensorrt-llm` | Orchestra Research | MIT |
| `test-driven-development` | Hermes Agent (adapted from obra/superpowers) | MIT |
| `tldraw-offline` | Teknium + Hermes Agent | MIT |
| `torchtitan` | Orchestra Research | MIT |
| `unreal-mcp` | Hermes Agent | MIT |
| `unsloth` | Orchestra Research | MIT |
| `video-production-team` | SHL0MS, alt-glitch, Amble Contributors | MIT |
| `watchers` | Hermes Agent | MIT |
| `web-pentest` | Teknium (teknium1), Hermes Agent | MIT |
| `weekly-review-planning` | Ben Barclay (benbarclay), Hermes Agent | MIT |
| `xurl` | xdevplatform + openclaw + Hermes Agent | MIT |
| `youtube-content` | Teknium (teknium1), Hermes Agent | MIT |
