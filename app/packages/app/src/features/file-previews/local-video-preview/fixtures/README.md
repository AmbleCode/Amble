# LAN video fixture

`lan-clip.mp4` is an original synthetic five-second clip generated for these tests.
It contains colored frames and the words "LAN playback" with a frame counter, without
audio, personal data or external content. Chromium MediaRecorder encoded its 160 x 90
canvas frames as H.264 (`video/mp4;codecs=avc1.42001E`).

Keep it as a fixed fixture so Chromium and WebKit decode the same video without
depending on canvas capture or MediaRecorder support in the browser under test.
The browser checks play it through the production worker and seek forward/backward.
