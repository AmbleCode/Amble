# Talk to your agent from Remote Desktop

A small microphone over the live Remote Desktop picture (web, desktop and phone). Off by default;
the switch is **Talk to your agent** in a computer's Remote Desktop settings and applies to the
device it is set on.

- Tap to record, tap again to send. The transcript goes to the chat named on the pill, through the
  same path as a composer message, and follows the person's send behaviour (steer, interrupt,
  queue). The chat's computer transcribes, with its existing dictation setup.
- The chat is the one picked on the pill, else the chat the viewer was opened from, else the chat
  last focused on the viewed computer. With none of those, the person picks; nothing is guessed.
- A failed transcription or send keeps the audio or text for Retry.
- Hiding the viewer or moving it to the background cancels a recording.
- The pill takes only its own space and can be dragged. It never sends input to the remote
  computer, and the microphone audio does not go to the viewed computer unless the chat runs there.
- Not shown to shared or restricted viewers (`viewerClient`).
