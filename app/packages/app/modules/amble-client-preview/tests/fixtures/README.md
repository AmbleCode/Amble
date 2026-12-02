# Installed iOS viewer boundary checks

Serve `capability-probe.html` as a temporary, explicitly shared app through the ordinary
host preview service. Open it through Amble's private viewer, never a public Safari URL.
These are physical-device checks; keeping this fixture does not mark them passed.

- **Capture and file-input denial:** tap each camera, photo and file input. No picker,
  camera, photos prompt or file selection may appear. Deny each media request in Amble's
  native prompt: media must be denied without an OS prompt. Repeat after allowing Amble's
  separate pairing-camera/voice permissions; those do not authorize a preview.
- **Device-local capture:** with the tester's permission, explicitly allow camera,
  microphone and both together in separate fresh previews. Check OS Allow and Deny,
  including first-use prompts on a device without previous Amble permissions. The local
  video must show the viewing phone's camera, not the host. Repeat on the second phone;
  no consent transfers. The fixture does not record, upload or play microphone audio.
- **Capture teardown:** while capturing, use native Stop & close, Library, Agent,
  Refresh, document navigation, background, lock, host disconnect and app-grant revocation
  in separate runs. OS capture indicators must stop, including with page code that retries
  `getUserMedia` after losing a track. The old page must never reacquire capture; returning
  requires fresh host authorization and preview/resource consent. Native Refresh creates
  a fresh document; granted document navigation closes the viewer. Check failure then
  Refresh also creates a usable fresh document. Never mark these passed from source tests.
- **First-use escalation:** request camera first, then a never-allowed microphone. Inactivity
  while capture was already granted must stop/reset the old document, not preserve its grant.
  Requesting both together avoids that reset; a later explicit retry must still ask for
  preview consent. Cancel or background during the OS prompt, then allow it: the stale
  result must not grant the former document or start a second OS request.
- **External navigation and long-press denial:** tap both external links and long press
  the link and image. No Safari window, context menu, image save or share action may open.
- **Media suspension:** start the quiet tone, then use native Return, background Amble and
  lock the phone in separate runs. Sound must stop and remain stopped even though this
  page keeps attempting `AudioContext.resume()`. Returning needs fresh host authorization.
- **Native controls:** Return and Preview controls have 44-point touch targets. Check
  the project title and recovery text at the largest text size supported by the device.
- **Revocation:** revoke only this temporary app grant while its viewer is open. The
  document must close, sound must stop and reopening must fail until shared again.

Record the installed build, host identity, test result and diagnostic codes separately.
Do not record credentials, selected files, camera frames or microphone audio.
