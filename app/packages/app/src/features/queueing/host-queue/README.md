# Host queue additions

The chat's Queue is the host's message queue (`agent-queue/`, `composer/queue/`). This folder
holds only what Amble adds around it. It is not a second queue: anything the host can hold, the
host holds.

- `hold.ts`, `deliver.ts`, `ports.ts`: a message the host cannot take yet (disconnected, a host
  without a queue, a task mode it cannot keep) stays on this device, saved so it survives closing the app, and is handed
  over with the same id as soon as it can be. `policy.ts` says what the host can keep.
- `enqueue.ts` decides between the two for a message from the composer; `track.tsx` lists what
  is still on this device.
- `previews.ts`, `images.tsx`: thumbnails on a queued row, from the images this device queued.
  Other devices see the attachment count: the host queue serves no image bytes.
- `device-label.ts`, `device-name.ts`: the name a queued message carries, shown on rows queued
  from another device.
- `edit-place.ts`: an edited message queued again goes back where it was.
- `panel.tsx`, `pill.tsx`, `disclosure-state.ts`: one open/close control, with the count, over
  everything waiting.
- `message.tsx`: a long queued message expands in place.
- `device-line.ts`: the line naming the device that queued, and who edited.
- `persist.ts`: held messages survive closing the app, and their files are not collected.
- `images.tsx`, `remote-images.ts`: previews on every device, opening full size.
- `legacy-store.ts`, `legacy-track.tsx`: what older apps left in the host's shared queue.
- `pending.ts`: asks the host whether a chat still has a waiting message, so bulk archiving
  leaves it open.
- `../reorder/`: the grip that reorders queued rows, on the list the sidebar's workspaces use. Host
  rows move through `agent.queue.move` (hosts with `agentQueueReorder`); rows still on this device
  move in `hold.ts`. A dispatching row and older-app rows have no grip. Web reorders by keyboard
  through the grip; native screen readers get Move up and Move down actions.
