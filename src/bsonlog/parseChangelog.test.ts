import { describe, expect, it } from 'vitest';
import { parseChangelog } from './parseChangelog.js';

const YAML = `databaseChangeLog:
  - changeSet:
      id: "001-users"
      author: platform
      comment: create users
      changes:
        - createCollection:
            collectionName: users
      rollback:
        - dropCollection:
            collectionName: users
  - changeSet:
      id: "002-users-email"
      author: platform
      changes:
        - collectionValidator:
            collectionName: users
`;

describe('parseChangelog', () => {
  it('reads changesets in file order from YAML', () => {
    const result = parseChangelog(YAML);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changeSets.map((changeSet) => changeSet.id)).toEqual(['001-users', '002-users-email']);
    expect(result.changeSets[0]?.author).toBe('platform');
    expect(result.changeSets[0]?.comment).toBe('create users');
    expect(result.changeSets[0]?.rollback).toEqual([{ dropCollection: { collectionName: 'users' } }]);
    expect(result.changeSets[1]?.changes).toEqual([{ collectionValidator: { collectionName: 'users' } }]);
  });

  it('reads the same document as JSON', () => {
    const result = parseChangelog(
      JSON.stringify({
        databaseChangeLog: [
          { changeSet: { id: '001', author: 'platform', changes: [{ createIndex: { collectionName: 'users' } }] } },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changeSets).toHaveLength(1);
    expect(result.changeSets[0]?.changes).toEqual([{ createIndex: { collectionName: 'users' } }]);
  });

  it('rejects a file that is not a databaseChangeLog', () => {
    expect(parseChangelog('tables:\n  - users\n')).toEqual({
      ok: false,
      error: 'Changelog must contain a databaseChangeLog list.',
    });
    expect(parseChangelog('')).toEqual({ ok: false, error: 'Changelog text is required.' });
  });
});
