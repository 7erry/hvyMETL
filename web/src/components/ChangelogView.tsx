import { useState, type ChangeEvent, type JSX } from 'react';
import type { BsonlogChangeSet } from '../../../src/bsonlog/parseChangelog.ts';
import { describeApiError, parseBsonlogChangelog } from '../api';

function changeNames(changes: readonly unknown[]): string[] {
  const names: string[] = [];
  for (const change of changes) {
    if (!change || typeof change !== 'object' || Array.isArray(change)) continue;
    names.push(...Object.keys(change));
  }
  return names;
}

export function ChangelogView(): JSX.Element {
  // shortcut: the changelog text is not stored in the session, so leaving the view drops it. Persist it only if reload must keep the file.
  const [text, setText] = useState('');
  const [changeSets, setChangeSets] = useState<BsonlogChangeSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function show(next: string): Promise<void> {
    if (!next.trim()) {
      setChangeSets(null);
      setError('Changelog text is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setChangeSets(await parseBsonlogChangelog(next));
    } catch (err) {
      setChangeSets(null);
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    const next = await file.text();
    setText(next);
    await show(next);
  }

  return (
    <div className="changelog-view">
      <div className="changelog-view__input">
        <label>
          BSONLog changelog
          <input type="file" accept=".yaml,.yml,.json" onChange={(event) => void onFile(event)} />
        </label>
        <textarea
          value={text}
          spellCheck={false}
          placeholder="Paste a databaseChangeLog here."
          onChange={(event) => setText(event.target.value)}
        />
        <button type="button" className="primary" disabled={busy} onClick={() => void show(text)}>
          {busy ? 'Reading…' : 'Show changesets'}
        </button>
      </div>
      {error ? <p className="changelog-view__error">{error}</p> : null}
      {changeSets && changeSets.length > 0 ? (
        <ol className="changelog-view__list">
          {changeSets.map((changeSet) => (
            <li key={changeSet.id} className="changelog-view__entry">
              <details>
                <summary>
                  <span className="changelog-view__id">{changeSet.id}</span>
                  <span className="changelog-view__author">{changeSet.author}</span>
                  <span className="changelog-view__names">{changeNames(changeSet.changes).join(', ')}</span>
                </summary>
                {changeSet.comment ? <p>{changeSet.comment}</p> : null}
                <h3>Changes</h3>
                <pre>
                  <code>{JSON.stringify(changeSet.changes, null, 2)}</code>
                </pre>
                <h3>Rollback</h3>
                <pre>
                  <code>{JSON.stringify(changeSet.rollback ?? [], null, 2)}</code>
                </pre>
              </details>
            </li>
          ))}
        </ol>
      ) : changeSets ? (
        <p>No changesets.</p>
      ) : (
        <p>Open a BSONLog changelog file, or paste it and show changesets.</p>
      )}
    </div>
  );
}
