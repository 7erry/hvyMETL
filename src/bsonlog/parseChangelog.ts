import { parse as parseYaml } from 'yaml';

export type BsonlogChangeSet = {
  id: string;
  author: string;
  comment?: string;
  changes: unknown[];
  rollback?: unknown[];
};

export type ParseChangelogResult =
  | { ok: true; changeSets: BsonlogChangeSet[] }
  | { ok: false; error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readId(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** Read a BSONLog databaseChangeLog (YAML or JSON) into changeset order. */
export function parseChangelog(text: string): ParseChangelogResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: 'Changelog text is required.' };

  let parsed: unknown;
  try {
    parsed = parseYaml(trimmed);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Changelog could not be parsed.';
    return { ok: false, error: message };
  }

  const root = asRecord(parsed);
  const list = root?.databaseChangeLog;
  if (!Array.isArray(list)) {
    return { ok: false, error: 'Changelog must contain a databaseChangeLog list.' };
  }
  if (list.length === 0) return { ok: false, error: 'Changelog has no changesets.' };

  const changeSets: BsonlogChangeSet[] = [];
  for (const item of list) {
    const entry = asRecord(item);
    const changeSet = asRecord(entry?.changeSet);
    if (!changeSet) return { ok: false, error: 'Each databaseChangeLog entry must be a changeSet.' };

    const id = readId(changeSet.id);
    const author = typeof changeSet.author === 'string' ? changeSet.author.trim() : '';
    if (!id || !author) return { ok: false, error: 'Each changeSet needs an id and an author.' };
    if (!Array.isArray(changeSet.changes) || changeSet.changes.length === 0) {
      return { ok: false, error: `ChangeSet ${id} needs at least one change.` };
    }

    const next: BsonlogChangeSet = { id, author, changes: changeSet.changes };
    if (typeof changeSet.comment === 'string' && changeSet.comment.trim()) next.comment = changeSet.comment;
    if (Array.isArray(changeSet.rollback)) next.rollback = changeSet.rollback;
    changeSets.push(next);
  }

  return { ok: true, changeSets };
}
