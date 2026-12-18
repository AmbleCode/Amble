---
name: video-production-team
description: "Plan a video and split the work across Amble agents: scenes, rendering, audio, final cut."
version: 1.0.0
author: SHL0MS, alt-glitch, Amble Contributors
license: MIT
platforms: [linux, macos, windows]
---

> Rewritten for Amble from `kanban-video-orchestrator` in Hermes Agent by Nous Research (MIT).

# Video production with a team of agents

For videos with several distinct scenes or tools. For one clip, one conversion or one animation,
do it yourself or use the matching skill (`ascii-video`, `manim-video`, `p5js`).

You are the director. Other agents render scenes, you keep the brief and assemble the result.

## 1. Ask

Only what you can't infer, a few questions at a time:

- What is the video, in one sentence?
- How long?
- What shape and where is it going? (16:9, 9:16, 1:1)
- Any footage, logo, music or voice that must be used?

## 2. Write the brief

Make a project folder with `brief.md`: the pitch, resolution and frame rate, then a numbered scene
list with each scene's duration, content, tool and output path. Scene durations must add up to the
total. Show it to the person and wait for their OK.

## 3. Check the tools

Confirm `ffmpeg -version` works and that whatever each scene needs is installed. If a scene needs a
paid API, say which and roughly what it costs, and get an OK before calling it. Change the plan now
rather than halfway through.

## 4. Hand out the scenes

If this session can start agents (Amble's `create_agent`, or your own agent tool), give each
independent scene to one agent. Tell the person how many you'll start first: each one uses their
model quota. Two to four is plenty. Without an agent tool, do the scenes yourself in order.

Each agent's prompt must stand alone:

- the path to `brief.md` and which scene is theirs
- the exact output path, resolution, frame rate and duration
- which skill or tool to use
- "write only inside `scenes/<n>/`" so agents don't overwrite each other
- "report the output path and the `ffprobe` result when done"

## 5. Check each scene

Don't take "done" on trust. Run `ffprobe` on the file for duration and size, and look at two or
three extracted frames. Send a failed scene back to the same agent with what was wrong. If it fails
twice, do it yourself or tell the person.

## 6. Assemble

Normalise every scene to the same resolution, frame rate and pixel format, then join them with
ffmpeg's concat demuxer and mix in audio last. Keep the scene files so one scene can be redone
without re-rendering the rest.

## 7. Deliver

Give the path to the final file, its duration and size, and anything that isn't as briefed.
