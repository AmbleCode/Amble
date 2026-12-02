# Project design references

`DesignContextPanel` saves reviewed design notes, HTTPS reference links and project
file/asset paths on the current device. Storage is keyed by the selected computer and
the opaque project ID. References are reusable across that project's workspaces;
they are not synchronized to another client or stored in the repository.

The implementation reuses existing AsyncStorage, Zod and React tooling. It adds no
package, filesystem gateway or asset runtime. Project assets are references to files
already in the project, not copied binary attachments. The normal agent/filesystem
owner checks existence and permission when reading them.

## Explicit review and insertion

Saving requires the person's approval of the current value. Editing resets that
approval. Selecting saved references and pressing **Add to request** returns ordinary
draft text plus existing `workspace_file` composer attachments. Root composition
appends these to the current draft and retains its other attachments. It must not
automatically send, write `CLAUDE.md`/`AGENTS.md`, change system instructions or claim
that reference links have been fetched.

Paths reject absolute, drive, UNC and parent-directory segments; links require HTTPS
without an embedded username/password. These checks improve input, while existing
host/project authorization remains the authority. Content is not executed on saving.

The panel is keyed by computer/project. Its plain model owns pending writes, stable
drafts, load errors and request generations. Closing/switching scope suppresses late
UI completions. Storage errors preserve the current draft and persisted data; damaged
saved metadata is reported without deleting it. Removing a saved reference retains
project files and earlier conversation drafts.

## Integration and evidence

- Public entry: `index.ts`.
- Pure reference validation and existing attachment composition: `reference.ts`.
- Injectable, bounded metadata storage: `repository.ts`.
- Form and operation state: `model.ts`.
- Themed shared controls: `panel.tsx`.

`model.test.ts` verifies persistence, scope isolation, approval, duplicate suppression,
failure preservation, StrictMode replay, late-load suppression and path/link denial.
Browser checks cover the actual panel, draft survival, error recovery and compact
layout. Provider reading of a project asset still needs live authorized acceptance.

The empty panel offers note, link and project-asset creation. Request insertion
appears only after saved references exist, explains an empty selection and retains
the existing explicit selection/apply flow. The editor keeps approval, validation,
cancel and save recovery reachable. See the
[October 7 UI record](../../../../../../docs/implementation/project-context-ui-20261007.md).
