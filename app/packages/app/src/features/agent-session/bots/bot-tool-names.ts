/**
 * COMPAT(botToolNames): added in v0.1.11, remove after 2027-05-07. The Song and Chords agent
 * tools became Bots tools. A prompt written here can reach a bot on a computer that has not
 * updated, where the tool still has its former name, so the prompt names both.
 */
export function botToolRef(current: string, former: string): string {
  return `${current} (${former} on a computer that has not updated)`;
}
