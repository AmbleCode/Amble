Whisper dictation is an optional Amble (formerly Amble) plugin for multilingual offline dictation.
Record up to thirty seconds, review and edit the transcript, then copy it into
your work. Recognition runs on the selected computer; the built-in speech
providers keep their existing settings.

Supply a trusted, compatible whisper.cpp CPU CLI on that computer, enable
dictation and explicitly download the tiny or base multilingual model. Models
come from a pinned Hugging Face revision with size and hash verification.
No native executable or model is downloaded by merely opening the controls.

Starting dictation requests microphone permission on the client. Stop &
transcribe sends the recording to the selected computer through Amble's
authenticated plugin connection. Audio is never sent to a transcription service.
The local CLI and plugin are trusted code with access to that computer.

Requires an Amble host and client supporting the optional dictation capture API.
Windows, macOS and Linux computers need their own compatible CPU CLI; physical
mobile microphones and installed native runtimes require separate acceptance.
This package does not claim a published registry listing or runtime download.

Cancel stops the current operation. Disable retains downloaded models; remove
them in the controls before uninstalling if you want to free the storage.
Amble retains plugin data after uninstall. Transcript edits are temporary and
should be copied before closing the panel or changing computers.
