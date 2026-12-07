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
      'user_id',
      'total',
    ]);
    expect(merged.source).toBe('ddl:postgresql');
    expect(merged.relationships.map((relationship) => relationship.childTable)).toContain('orders');
  });

  it('keeps each pasted JSON document as its own table', () => {
    const asset = parseMongoJsonToModel(
      '{ "_id": "rgt_55410", "assetId": "ast_99812", "dealId": "deal_101" }',
      'ddl:mongodb-json',
    );
    const deal = parseMongoJsonToModel('{ "_id": "deal_1", "dealId": "deal_101", "vendorName": "Sony" }', 'ddl:mongodb-json');
    expect(asset.tables.map((table) => table.name)).toEqual(['asset']);
    expect(deal.tables.map((table) => table.name)).toEqual(['deal']);

    const merged = mergeStructuralModels(asset, deal);
    expect(merged.tables.map((table) => table.name)).toEqual(['asset', 'deal']);
    expect(merged.tables[0]?.columns.map((column) => column.name)).toEqual(['_id', 'assetId', 'dealId']);
    expect(merged.tables[1]?.columns.map((column) => column.name)).toEqual(['_id', 'dealId', 'vendorName']);
  });

  it('names a paste with no ID field from the first other field, or documents', () => {
    const named = parseMongoJsonToModel('{ "_id": "deal_1", "vendorName": "Sony" }', 'ddl:mongodb-json');
    const empty = parseMongoJsonToModel('{ "_id": "1", "id": "2" }', 'ddl:mongodb-json');
    expect(named.tables[0]?.name).toBe('vendorName');
    expect(empty.tables[0]?.name).toBe('documents');
  });

  it('suffixes a second JSON document that infers the same name', () => {
    const first = parseMongoJsonToModel('{ "_id": "a", "assetId": "1" }', 'ddl:mongodb-json');
    const second = parseMongoJsonToModel('{ "_id": "b", "assetId": "2", "title": "x" }', 'ddl:mongodb-json');
    const third = parseMongoJsonToModel('{ "_id": "c", "assetId": "3" }', 'ddl:mongodb-json');
    const merged = mergeStructuralModels(mergeStructuralModels(first, second), third);
    expect(merged.tables.map((table) => table.name)).toEqual(['asset', 'asset_2', 'asset_3']);
    expect(merged.tables[1]?.columns.map((column) => column.name)).toEqual(['_id', 'assetId', 'title']);
    expect(merged.tables[0]?.columns.map((column) => column.name)).toEqual(['_id', 'assetId']);
  });

  it('suffixes a second JSON file instead of unioning its columns', () => {
    const first = parseMongoJsonToModel('{ "_id": "rgt_1" }', 'rights.json');
    const second = parseMongoJsonToModel('{ "_id": "rgt_2", "assetId": "ast_1" }', 'rights.json');
    const merged = mergeStructuralModels(first, second);
    expect(merged.tables.map((table) => table.name)).toEqual(['rights', 'rights_2']);
    expect(merged.tables[0]?.columns.map((column) => column.name)).toEqual(['_id']);
    expect(merged.tables[1]?.columns.map((column) => column.name)).toEqual(['_id', 'assetId']);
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
