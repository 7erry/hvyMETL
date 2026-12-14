import { useCallback, useEffect, useRef, useState, type ChangeEvent, type JSX } from 'react';
import type { BsonlogChangeSet } from '../../../src/bsonlog/parseChangelog.ts';
import {
  describeApiError,
  generateBsonlogFromCollection,
  parseBsonlogChangelog,
  runMongoshScript,
  validateBsonlogChangelog,
} from '../api';
import { readChangelogDraft, writeChangelogDraft } from '../changelogDrafts';
import { MONGO_SHELL_LIST_DATABASES_SCRIPT, mongoShellListCollectionsScript } from '../mongoShellCompletions';
import {
  databaseFromMongoUri,
  listMongoShellConnections,
  type MongoShellConnection,
} from '../mongoShellConnections';
import { collectionNamesFromShellOutput, databaseNamesFromShellOutput } from '../mongoShellReplicate';
import { SavedMongoConnectionField } from './SavedMongoConnectionField';

function changeNames(changes: readonly unknown[]): string[] {
  const names: string[] = [];
  for (const change of changes) {
    if (!change || typeof change !== 'object' || Array.isArray(change)) continue;
    names.push(...Object.keys(change));
  }
  return names;
}

export function ChangelogView(): JSX.Element {
  const [connections, setConnections] = useState<MongoShellConnection[]>(() => listMongoShellConnections());
  const [connectionId, setConnectionId] = useState(() => listMongoShellConnections()[0]?.id ?? '');
  const [databases, setDatabases] = useState<string[]>([]);
  const [collections, setCollections] = useState<string[]>([]);
  const [database, setDatabase] = useState('');
  const [collection, setCollection] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [text, setText] = useState('');
  const [changeSets, setChangeSets] = useState<BsonlogChangeSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);
  const databaseRef = useRef(database);
  databaseRef.current = database;
  const openedSelection = useRef('');

  const selected = connections.find((row) => row.id === connectionId) ?? null;
  const selectedUri = selected?.uri.trim() ?? '';

  const show = useCallback(async (next: string): Promise<void> => {
    const id = ++requestId.current;
    if (!next.trim()) {
      setChangeSets(null);
      setError('Changelog text is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const sets = await parseBsonlogChangelog(next);
      if (id !== requestId.current) return;
      setChangeSets(sets);
    } catch (err) {
      if (id !== requestId.current) return;
      setChangeSets(null);
      setError(describeApiError(err));
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  }, []);

  const fetchCollectionNames = useCallback(async (uri: string, dbName: string): Promise<string[]> => {
    const listed = await runMongoshScript({
      uri,
      script: mongoShellListCollectionsScript(dbName),
      dbName,
    });
    if (!listed.ok) {
      throw new Error(listed.stderr.trim() || listed.stdout.trim() || `Could not list collections in "${dbName}".`);
    }
    return collectionNamesFromShellOutput(listed.stdout);
  }, []);

  useEffect(() => {
    if (!selectedUri) {
      setDatabases([]);
      setCollections([]);
      setDatabase('');
      setCollection('');
      return;
    }
    let cancelled = false;
    setCatalogLoading(true);
    void (async () => {
      try {
        const dbResult = await runMongoshScript({
          uri: selectedUri,
          script: MONGO_SHELL_LIST_DATABASES_SCRIPT,
        });
        if (cancelled) return;
        if (!dbResult.ok) {
          setError(dbResult.stderr.trim() || dbResult.stdout.trim() || 'Could not list databases from this connection.');
          setDatabases([]);
          setCollections([]);
          setCollection('');
          return;
        }
        const dbNames = databaseNamesFromShellOutput(dbResult.stdout);
        setDatabases(dbNames);
        const uriDb = databaseFromMongoUri(selectedUri) || '';
        const prev = databaseRef.current.trim();
        const nextDb =
          prev && dbNames.includes(prev) ? prev : uriDb && dbNames.includes(uriDb) ? uriDb : (dbNames[0] ?? '');
        setDatabase(nextDb);
        if (!nextDb) {
          setCollections([]);
          setCollection('');
          return;
        }
        const names = await fetchCollectionNames(selectedUri, nextDb);
        if (cancelled) return;
        setCollections(names);
        setCollection((current) => (current && names.includes(current) ? current : (names[0] ?? '')));
        setError(null);
      } catch (err) {
        if (!cancelled) setError(describeApiError(err));
      } finally {
        if (!cancelled) setCatalogLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [connectionId, fetchCollectionNames, selectedUri]);

  useEffect(() => {
    if (!connectionId || !database || !collection) return;
    const selection = `${connectionId}\0${database}\0${collection}`;
    if (openedSelection.current === selection) return;
    const switched = openedSelection.current !== '';
    openedSelection.current = selection;
    const saved = readChangelogDraft(connectionId, database, collection);
    if (!saved.trim() && !switched) return;
    setText(saved);
    setNotice(null);
    setError(null);
    setChangeSets(null);
    if (saved.trim()) void show(saved);
  }, [collection, connectionId, database, show]);

  async function onDatabaseChange(nextDb: string): Promise<void> {
    setDatabase(nextDb);
    setCollections([]);
    setCollection('');
    if (!selectedUri || !nextDb.trim()) return;
    setCatalogLoading(true);
    setError(null);
    try {
      const names = await fetchCollectionNames(selectedUri, nextDb);
      setCollections(names);
      setCollection(names[0] ?? '');
    } catch (err) {
      setError(describeApiError(err));
      setCollections([]);
      setCollection('');
    } finally {
      setCatalogLoading(false);
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    const next = await file.text();
    setText(next);
    setNotice(null);
    await show(next);
  }

  async function onGenerate(): Promise<void> {
    if (!selectedUri || !database || !collection) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const yaml = await generateBsonlogFromCollection({
        uri: selectedUri,
        database,
        collection,
      });
      setText(yaml);
      setNotice(null);
      await show(yaml);
    } catch (err) {
      setError(describeApiError(err));
      setBusy(false);
    }
  }

  async function onSave(): Promise<void> {
    if (!connectionId || !database || !collection) {
      setError('Pick a connection, database, and collection before saving.');
      return;
    }
    writeChangelogDraft(connectionId, database, collection, text);
    setNotice('Saved in this browser for this collection.');
    await show(text);
  }

  async function onValidate(): Promise<void> {
    setNotice(null);
    setBusy(true);
    setError(null);
    try {
      await validateBsonlogChangelog(text);
      setNotice('Valid.');
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const canGenerate = Boolean(selectedUri && database && collection) && !busy && !catalogLoading;

  return (
    <div className="changelog-view">
      <div className="changelog-view__pick">
        <SavedMongoConnectionField
          connections={connections}
          connectionId={connectionId}
          onConnectionIdChange={(id) => {
            setConnectionId(id);
            setDatabase('');
            setCollection('');
            setDatabases([]);
            setCollections([]);
          }}
          onConnectionsChange={setConnections}
          fieldClassName="changelog-view__field"
          label="Connection"
          emptyLabel="No saved connections"
        />
        <label className="changelog-view__field">
          <span>Database</span>
          <select
            value={database}
            aria-label="Database"
            disabled={!selectedUri || catalogLoading || databases.length === 0}
            onChange={(event) => void onDatabaseChange(event.target.value)}
          >
            {databases.length === 0 ? (
              <option value="">{catalogLoading ? '…' : 'No databases'}</option>
            ) : (
              databases.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))
            )}
          </select>
        </label>
        <label className="changelog-view__field">
          <span>Collection</span>
          <select
            value={collection}
            aria-label="Collection"
            disabled={!database || catalogLoading || collections.length === 0}
            onChange={(event) => setCollection(event.target.value)}
          >
            {collections.length === 0 ? (
              <option value="">{catalogLoading ? '…' : 'No collections'}</option>
            ) : (
              collections.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))
            )}
          </select>
        </label>
      </div>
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
        <div className="changelog-view__actions">
          <button type="button" className="primary" data-action="generate-from-collection" disabled={!canGenerate} onClick={() => void onGenerate()}>
            {busy ? 'Working…' : 'Generate from collection'}
          </button>
          <button type="button" disabled={busy || !text.trim()} onClick={() => void onSave()}>
            Save
          </button>
          <button type="button" disabled={busy || !text.trim()} onClick={() => void onValidate()}>
            Validate
          </button>
          <button type="button" disabled={busy} onClick={() => void show(text)}>
            Show changesets
          </button>
        </div>
        <p className="changelog-view__note">Saved only in this browser for this connection, database, and collection.</p>
      </div>
      {error ? <p className="changelog-view__error">{error}</p> : null}
      {notice ? <p className="changelog-view__note">{notice}</p> : null}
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
        <p>Open a BSONLog changelog file, paste it, or generate from a collection.</p>
      )}
    </div>
  );
}
