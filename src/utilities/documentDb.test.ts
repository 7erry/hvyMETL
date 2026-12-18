import { describe, expect, it } from 'vitest';
import { applyDocumentDbUriOptions, isDocumentDbUri, prepareLiveMongoUri } from './documentDb.js';

describe('DocumentDB URI options', () => {
  it('recognizes cluster and elastic DocumentDB hosts', () => {
    expect(isDocumentDbUri('mongodb://user:pass@docs.cluster-abc.us-east-1.docdb.amazonaws.com:27017/shop')).toBe(
      true,
    );
    expect(isDocumentDbUri('mongodb://user:pass@cluster.docdb-elastic.amazonaws.com:27017/shop')).toBe(true);
    expect(isDocumentDbUri('mongodb://localhost:27017/shop')).toBe(false);
    expect(isDocumentDbUri('mongodb+srv://cluster.mongodb.net/shop')).toBe(false);
  });

  it('adds TLS, disables retryable writes, and sets replicaSet when missing', () => {
    expect(applyDocumentDbUriOptions('mongodb://db.example:27017/shop')).toBe(
      'mongodb://db.example:27017/shop?tls=true&retryWrites=false&replicaSet=rs0',
    );
    expect(
      applyDocumentDbUriOptions('mongodb://db.example:27017/shop?replicaSet=custom&tls=false&retryWrites=true'),
    ).toBe('mongodb://db.example:27017/shop?replicaSet=custom&tls=true&retryWrites=false');
  });

  it('rewrites DocumentDB hosts and leaves MongoDB URIs unchanged', () => {
    expect(prepareLiveMongoUri('mongodb://localhost:27017/shop')).toBe('mongodb://localhost:27017/shop');
    expect(
      prepareLiveMongoUri('mongodb://user:pass@docs.cluster-abc.us-east-1.docdb.amazonaws.com:27017/shop'),
    ).toContain('retryWrites=false');
    expect(() => prepareLiveMongoUri('mongodb+srv://docs.cluster-abc.us-east-1.docdb.amazonaws.com/shop')).toThrow(
      /mongodb:\/\//,
    );
  });
});
