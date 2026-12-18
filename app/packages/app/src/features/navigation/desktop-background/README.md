# Desktop background and Quick Ask (renderer)

- `quick-ask-window.tsx` is the whole renderer of the small Quick Ask window.
- `listener.tsx` runs in a main window and opens a new chat for each question.
- `use-question-submit.ts` sends it from the new-chat composer once a model and project are ready.
- `settings-rows.tsx` holds the two settings on this computer's host page.

The desktop half is `desktop/src/features/navigation/background`.
