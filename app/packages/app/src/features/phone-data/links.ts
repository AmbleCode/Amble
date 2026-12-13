export function isPhoneDataLink(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\/shortcut-result\//i.test(url);
}
