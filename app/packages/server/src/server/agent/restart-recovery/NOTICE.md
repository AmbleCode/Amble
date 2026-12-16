# Third-party notice

Parts of restart recovery are adapted from bb, at commit
`feac1ee3f2bd688486932c96b30e91faefe5bd5f` of https://github.com/get-bb/bb, under the MIT License
(Copyright (c) 2026 Michael Yong; full text in `legal/third-party-notices.txt`).

From `apps/server/src/services/threads/restart-resume.ts`: naming the command a restart cut off
in the continuation message, telling the agent the restart and not the person stopped it, not
resuming a thread that was waiting on the person, and capping repeated resumes. Amble resumes at
most once and keeps its own recovery and authorization code.
