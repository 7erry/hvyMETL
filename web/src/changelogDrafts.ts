/** Browser-only BSONLog text for one shell connection, database, and collection. */

export const CHANGELOG_DRAFTS_KEY = 'hvymetl.changelog.drafts';

// shortcut: saved changelog text stays in this browser only. Move it server-side when another browser must open the same collection.

export function changelogDraftKey(connectionId: string, database: string, collection: string): string {
  return `${connectionId}\0${database}\0${collection}`;
}

function readStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CHANGELOG_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const store: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') store[key] = value;
    }
    return store;
  } catch {
    return {};
  }
}

export function readChangelogDraft(connectionId: string, database: string, collection: string): string {
  return readStore()[changelogDraftKey(connectionId, database, collection)] ?? '';
}

export function writeChangelogDraft(
  connectionId: string,
  database: string,
  collection: string,
  text: string,
): void {
  const store = readStore();
  store[changelogDraftKey(connectionId, database, collection)] = text;
  localStorage.setItem(CHANGELOG_DRAFTS_KEY, JSON.stringify(store));
}
