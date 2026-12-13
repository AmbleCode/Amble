// Session-only storage until the desktop profile has a reviewed persistence owner.
const entries = new Map();
const read = (key) => entries.get(key) ?? null;
export default {
  async getItem(key) {
    return read(key);
  },
  async setItem(key, value) {
    entries.set(key, value);
  },
  async removeItem(key) {
    entries.delete(key);
  },
  async getAllKeys() {
    return [...entries.keys()];
  },
  async multiGet(keys) {
    return keys.map((key) => [key, read(key)]);
  },
  async multiSet(items) {
    for (const [key, value] of items) entries.set(key, value);
  },
  async multiRemove(keys) {
    for (const key of keys) entries.delete(key);
  },
  async clear() {
    entries.clear();
  },
};
