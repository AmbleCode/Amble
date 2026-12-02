/** Runs only in the authored capture page. Queues at most 200 ms of stereo PCM. */
export const SYSTEM_AUDIO_WORKLET = `
class AmbleSystemAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.frames = 0;
    this.offset = 0;
    this.port.onmessage = ({ data }) => {
      if (!(data instanceof Float32Array) || data.length < 2 || data.length > 9600 || data.length % 2) return;
      if (this.frames + data.length / 2 > 9600) {
        this.queue = []; this.frames = 0; this.offset = 0;
      }
      this.queue.push(data); this.frames += data.length / 2;
    };
  }
  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length < 2) return true;
    for (let i = 0; i < output[0].length; i++) {
      if (!this.queue.length) break;
      const packet = this.queue[0];
      output[0][i] = packet[this.offset++];
      output[1][i] = packet[this.offset++];
      this.frames--;
      if (this.offset === packet.length) { this.queue.shift(); this.offset = 0; }
    }
    return true;
  }
}
registerProcessor("amble-system-audio", AmbleSystemAudio);
`;
