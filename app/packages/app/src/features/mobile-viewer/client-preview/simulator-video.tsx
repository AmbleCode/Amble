/** Web media presentation is optional; native phone preview retains its owner. */
export interface SimulatorVideoProps {
  stream: MediaStream;
  poster?: string;
  onReady(): void;
  onUnavailable(): void;
}
export function SimulatorVideo(_props: SimulatorVideoProps) {
  return null;
}
