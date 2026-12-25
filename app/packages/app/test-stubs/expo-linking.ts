// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export async function openURL(): Promise<void> {}
export function addEventListener(): { remove(): void } {
  return { remove() {} };
}
export async function getInitialURL(): Promise<string | null> {
  return null;
}
export function createURL(path: string): string {
  return `amble:///${path}`;
}
