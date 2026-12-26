/**
 * Work of Foundry's own that a page does over and over with the same result, done once. Nothing here may change what a
 * page does or when: a case plays to the millisecond the same with and without (checked with TABLE_SHORTCUTS=0).
 */
export function takeShortcuts({ g, foundry }) {
  if (process.env.TABLE_SHORTCUTS === "0") return;
  rememberSettings(g, foundry.helpers?.ClientSettings ?? g.foundry.helpers.ClientSettings);
}

/**
 * A setting nobody has set is a new Setting document each time it is asked for, and core asks for one in every frame of
 * every walking token. While there is still nothing (or, a client's own, the same text) in storage, a value that cannot
 * be changed in place is the same one.
 */
function rememberSettings(g, { prototype }) {
  const { get } = prototype, known = new Map();
  prototype.get = function(namespace, key, options) {
    const id = `${namespace}.${key}`, setting = options?.document ? null : this.settings.get(id);
    if (!setting) return get.call(this, namespace, key, options);
    const storage = this.storage.get(setting.scope), client = setting.scope === "client", text = client ? storage.getItem(id) : null;
    if (!client) { const doc = storage.getSetting(id, setting.scope === "user" ? g.game.userId : null); if (doc) return doc.value; }
    const was = known.get(id);
    if (was && was.setting === setting && was.text === text) return was.value;
    const value = get.call(this, namespace, key, options);
    if (value === null || typeof value !== "object") known.set(id, { setting, text, value });
    return value;
  };
}
