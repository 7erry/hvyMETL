import { describe, expect, it } from 'vitest';
import {
  enrichHostedMongoHint,
  formatMongoConnectivityFailure,
  identifyMongoServerName,
  isMongoConnectivityError,
  maskMongoUri,
  mongoUriHostnames,
  verifyMongoUri,
} from '../utilities/mongoConnectivity.js';

describe('mongoConnectivity', () => {
  it('masks credentials in URI', () => {
    expect(maskMongoUri('mongodb+srv://user:secret@cluster.example.mongodb.net/mydb?retryWrites=true')).toBe(
      'mongodb+srv://***@cluster.example.mongodb.net/mydb',
    );
  });

  it('returns missing URI failure', async () => {
    const result = await verifyMongoUri('');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('MISSING_URI');
    }
  });

  it('classifies DNS ENOTFOUND with actionable hint', async () => {
    const result = await verifyMongoUri('mongodb+srv://user:pass@nonexistent-hvymetl-test.example.mongodb.net', {
      timeoutMs: 3000,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('ENOTFOUND');
      expect(formatMongoConnectivityFailure(result)).toContain('HVYMETL_SKIP_ATLAS_IMPORT');
    }
  });

  it('detects TLS server selection errors', () => {
    expect(
      isMongoConnectivityError(
        new Error(
          'MongoServerSelectionError: 4072A6DAF57F0000:error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error',
        ),
      ),
    ).toBe(true);
  });

  it('reads destination hostnames without credentials', () => {
    expect(mongoUriHostnames('mongodb+srv://user:secret@cluster.example.mongodb.net/app')).toEqual([
      'cluster.example.mongodb.net',
    ]);
    expect(mongoUriHostnames('mongodb://user:secret@localhost:27017,other:27017/app')).toEqual([
      'localhost',
      'other',
    ]);
  });

  it('rejects Cosmos DB, DocumentDB, and Firestore destination hosts before connecting', async () => {
    const cosmos = await verifyMongoUri('mongodb+srv://user:pass@acct.mongocluster.cosmos.azure.com/');
    const documentDb = await verifyMongoUri(
      'mongodb://user:pass@cluster.docdb.amazonaws.com:27017/?tls=true',
    );
    const firestore = await verifyMongoUri('mongodb://user:pass@abc.firestore.goog:443/');
    expect(cosmos.ok).toBe(false);
    expect(documentDb.ok).toBe(false);
    expect(firestore.ok).toBe(false);
    if (!cosmos.ok) expect(cosmos.code).toBe('NON_GENUINE');
    if (!documentDb.ok) expect(documentDb.code).toBe('NON_GENUINE');
    if (!firestore.ok) expect(firestore.code).toBe('NON_GENUINE');
  });

  it('treats Atlas hosts as genuine MongoDB', async () => {
    const adminCommand = async () => {
      throw new Error('Atlas hostname should not need a command');
    };
    await expect(
      identifyMongoServerName('mongodb+srv://user@cluster.abc123.mongodb.net/', adminCommand),
    ).resolves.toBe('mongodb');
  });

  it('detects FerretDB and DocumentDB API signatures on a custom host', async () => {
    await expect(
      identifyMongoServerName('mongodb://db.example.net:27017', async (command) => {
        if ('buildInfo' in command) return { ferretdb: { version: '2.0.0' } };
        return { ok: 1 };
      }),
    ).resolves.toBe('ferretdb');

    await expect(
      identifyMongoServerName('mongodb://db.example.net:27017', async (command) => {
        if ('buildInfo' in command) return { _t: 'ferretdb' };
        return { ok: 1 };
      }),
    ).resolves.toBe('ferretdb');

    await expect(
      identifyMongoServerName('mongodb://db.example.net:27017', async (command) => {
        if ('buildInfo' in command) return { version: '7.0.0', gitVersion: 'abc' };
        throw new Error('parameter foo documentdb_api is not supported');
      }),
    ).resolves.toBe('pg_documentdb');

    await expect(
      identifyMongoServerName('mongodb://127.0.0.1:27017', async (command) => {
        if ('buildInfo' in command) return { version: '8.0.0', gitVersion: 'abc123' };
        throw new Error('no option found for getParameter');
      }),
    ).resolves.toBe('mongodb');
  });

  it('adds hosted studio guidance for TLS failures', () => {
    const enriched = enrichHostedMongoHint(
      {
        ok: false,
        code: 'TLS_OR_SELECTION',
        message: 'MongoDB connection failed during TLS or server selection.',
        hint: 'Base hint.',
      },
      { hostedUrl: 'https://hvymetl.studio', serverEgressIp: '203.0.113.10' },
    );
    expect(enriched.hint).toContain('hvymetl.studio');
    expect(enriched.hint).toContain('203.0.113.10');
    expect(enriched.hint).toContain('not your browser');
  });
});
