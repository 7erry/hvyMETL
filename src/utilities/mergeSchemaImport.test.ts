import { describe, expect, it } from 'vitest';
import { parseDdlToModel } from './ddlParser.js';
import { mergeStructuralModels } from './mergeSchemaImport.js';
import { parseMongoJsonToModel } from './mongoJsonParser.js';

describe('mergeStructuralModels', () => {
  it('keeps earlier tables and replaces a table that is added again', () => {
    const first = parseDdlToModel(
      'CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(255)); CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id));',
      'ddl:postgresql',
    );
    const second = parseDdlToModel(
      'CREATE TABLE orders (id INTEGER PRIMARY KEY, total INTEGER); CREATE TABLE payments (id INTEGER PRIMARY KEY);',
      'ddl:postgresql',
    );

    const merged = mergeStructuralModels(first, second);
    expect(merged.tables.map((table) => table.name)).toEqual(['users', 'orders', 'payments']);
    expect(merged.tables.find((table) => table.name === 'orders')?.columns.map((column) => column.name)).toEqual([
      'id',
      'total',
    ]);
    expect(merged.source).toBe('ddl:postgresql');
    expect(merged.relationships.map((relationship) => relationship.childTable)).not.toContain('orders');
  });

  it('adds a second MongoDB JSON file as its own collection', () => {
    const rights = parseMongoJsonToModel(
      `{
        "_id": "rgt_55410",
        "assetRef": { "title": "The Last of Us - S01E01" },
        "term": { "start": { "$date": "2025-01-01T00:00:00Z" } }
      }`,
      'rights.json',
    );
    const assets = parseMongoJsonToModel(
      '{ "_id": "ast_99812", "title": "The Last of Us - S01E01" }',
      'assets.json',
    );

    const merged = mergeStructuralModels(rights, assets);
    expect(merged.tables.map((table) => table.name)).toEqual(['rights', 'assets']);
    expect(merged.tables[0]?.columns.map((column) => column.name)).toEqual(['_id', 'assetRef', 'term']);
    expect(merged.tables[1]?.columns.map((column) => column.name)).toEqual(['_id', 'title']);
  });
});
