# Amble (formerly Amble) Context

Review linked information from Slack, Microsoft Teams, Discord, Linear, GitHub and Notion. See the exact excerpt and its source, keep it in a workspace, and cite or attach it later.

This optional trusted extension uses the connections saved on the selected computer in **Settings → Integrations**. A credential being saved is not proof of source access. Each read requires an explicit link and uses Amble's existing bounded reader; nothing is synced or posted. It does not import old agent reads or browse everyone's accounts.

## Install from source

The unqualified **0.1.0-preview.2** source candidate accepts stable Amble
`>=0.1.6 <0.3.0` and the specific `0.1.8-test` and `0.2.0-test` prereleases, with **context-links-v1**
support in both the host and app. The inherited foundation runtime is 0.11; the
host protocol adds explicit reads at beta.98. A version match alone does not add
that support. Successor package checks and public/installed qualification remain
pending; earlier preview.1 evidence retains its original input scope.

Use **Settings → Plugins → Install from folder** and select this extension's extracted folder, or the matching Amble CLI:

```powershell
amble-foundation plugin check C:\path\to\amble-context --amble-version 0.1.6 --json
amble-foundation plugin install C:\path\to\amble-context
```

Plugins are trusted, unsandboxed code. Server code runs with the host user's access; client contributions run in Amble. Installing and enabling are separate operations. If plugins are globally disabled, review the existing enablement flow. This source implementation does not publish a download, install itself or enable plugins.

The static check's `--amble-version` describes the intended Amble product version; it does not upgrade the installed host. The iOS and Android apps load plugin client code too, but this extension has not been verified there.

## Use

1. Open **Context** from workspace panels, Command Center, or `/context`.
2. Choose **Read a link**, paste a source link and review **What will be read**. Choose **Read link**.
3. Read and scroll through the returned messages, with author identifiers and source times. Choose **Save to workspace** to retain the excerpt.
4. Search or filter **Saved**. Open **Source details and actions** for provenance, the original link, citation/excerpt copy, **Read again**, or guarded deletion.
5. In the conversation's attachment menu, choose **Saved context**. The picker searches only that workspace. Selecting an excerpt adds a text attachment with provenance; sending stays with the composer.

**Dismiss read** discards the eventual UI result; the computer may finish the current bounded source request. A failed save keeps the review for retry. Reviews expire after 20 minutes or extension restart. Delete asks before removing a saved excerpt; existing conversations retain their attached copy. Up to 100 excerpts and 5 MiB are retained per workspace. Removal of the plugin retains the host's private data.

The surface is owner-only. Pairing, Developer access and app-only viewer access do not grant access to host-wide integration credentials or saved excerpts. The existing agent tool and credential editor retain their owners.

Message counts describe recognized messages in the displayed excerpt. If the formatted source cannot be safely separated into messages, the complete retained text appears as a source excerpt. Exact-copy and attachments always retain the original returned markdown. Notion pages remain page content.

## Development and evidence

Run TypeScript using the checkout's SDK dependencies, then the extension tests in `vitest.config.ts` and the host's plugin static check. The [plan](../../../docs/plan/amble-context/plan.md), [Opus UI/UX blueprint](../../../docs/design/amble-context/opus-blueprint.md) and implementation record distinguish concepts, browser evidence, source checks and installed/live-account acceptance.
