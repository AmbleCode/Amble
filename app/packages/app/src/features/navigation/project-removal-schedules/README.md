# Project removal and schedules

A schedule that starts new agents registers its folder as a project on every run. Removing the
project leaves the schedule in place, so the next run adds the project back. Before a removal,
this feature lists the active schedules that would do that and offers:

- **Pause and remove**
- **Move and remove**: each schedule's folder becomes another project on the same computer.
  Files stay where they are. A schedule that creates worktrees can only move to a Git project.
- **Remove only**: the schedules stay active.

With no affected schedule, the ordinary removal prompt appears unchanged. When a computer does
not answer the schedule list, the prompt says the check did not happen. A failed pause or move
keeps the project and names the schedules that did not change; earlier changes are kept.

Schedules that message an existing agent are not listed, because they never add a project.

It uses the existing `schedule/list`, `schedule/pause` and `schedule/update` requests, so it
works with older hosts. The sidebar and Projects menus call `useConfirmProjectRemoval`.
Removal from the CLI does not warn.
