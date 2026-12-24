import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_DIALECT_IDS } from '../dialects.js';
import {
  dialectExampleFor,
  dialectExamplePickerLabel,
} from '../examples/dialectPatternManifest.js';
import {
  listBuiltinExamples,
  readBuiltinExample,
  resolveBuiltinExamplePath,
  resolveBuiltinExamplesDir,
} from './builtinExamples.js';
import { readPackageVersion } from '../utilities/version.js';

describe('resolveBuiltinExamplesDir', () => {
  it('prefers HVYMETL_EXAMPLES_DIR when set', () => {
    const location = resolveBuiltinExamplesDir({
      env: { HVYMETL_EXAMPLES_DIR: '/custom/examples' },
      homeDir: '/home/test',
    });
    expect(location.path).toBe('/custom/examples');
    expect(location.source).toBe('env');
  });

  it('falls back to repo examples when home copy is missing', () => {
    const location = resolveBuiltinExamplesDir({
      env: {},
      homeDir: join(tmpdir(), 'hvymetl-no-home-examples'),
      repoRoot: join(import.meta.dirname, '../..'),
    });
    expect(location.source).toBe('repo');
    expect(location.path).toContain('examples');
  });
});

describe('listBuiltinExamples', () => {
  it('lists seeded domains and oracle DDL files from a temp tree', () => {
    const root = mkdtempSync(join(tmpdir(), 'hvymetl-examples-'));
    mkdirSync(join(root, 'catalog'));
    writeFileSync(join(root, 'catalog', 'catalog.sql'), '-- Catalog demo\nCREATE TABLE brands (id INTEGER PRIMARY KEY);');
    mkdirSync(join(root, 'oracle'));
    writeFileSync(join(root, 'oracle', 'oracle-hr.ddl'), '-- HR schema\nCREATE TABLE employees (id NUMBER PRIMARY KEY);');

    const examples = listBuiltinExamples(root);
    expect(examples.map((example) => example.id).sort()).toEqual(['catalog', 'oracle/oracle-hr.ddl']);
    expect(examples.find((example) => example.id === 'catalog')?.suggestedProfileId).toBe('catalog');
    expect(examples.find((example) => example.id === 'oracle/oracle-hr.ddl')?.dialect).toBe('oracle');
  });
});

describe('readBuiltinExample', () => {
  it('rejects unknown ids and path traversal', () => {
    const root = mkdtempSync(join(tmpdir(), 'hvymetl-examples-read-'));
    mkdirSync(join(root, 'iot'));
    writeFileSync(join(root, 'iot', 'iot.sql'), 'CREATE TABLE devices (id INTEGER PRIMARY KEY);');

    expect(() => resolveBuiltinExamplePath(root, '../secrets')).toThrow(/Invalid example id/);
    expect(() => readBuiltinExample(root, 'missing')).toThrow(/Unknown built-in example/);

    const loaded = readBuiltinExample(root, 'iot');
    expect(loaded.dialect).toBe('sqlite');
    expect(loaded.ddl).toContain('CREATE TABLE devices');
  });
});

describe('repo bundled examples', () => {
  it('includes all seven seeded SQLite domains from the repository', () => {
    const { path } = resolveBuiltinExamplesDir();
    const ids = listBuiltinExamples(path)
      .filter((example) => example.dialect === 'sqlite' && !example.id.includes('/'))
      .map((example) => example.id)
      .sort();
    expect(ids).toEqual([
      'analytics',
      'catalog',
      'cms',
      'iot',
      'mobile',
      'personalization',
      'singleview',
    ]);
  });

  it('loads catalog DDL from the repository examples folder', () => {
    const { path } = resolveBuiltinExamplesDir();
    const { ddl, summary } = readBuiltinExample(path, 'catalog');
    expect(summary.suggestedProfileId).toBe('catalog');
    expect(ddl).toContain('CREATE TABLE products');
  });

  it('loads ledger as PostgreSQL with ledger profile suggestion', () => {
    const { path } = resolveBuiltinExamplesDir();
    const example = listBuiltinExamples(path).find((item) => item.id === 'ledger');
    expect(example?.dialect).toBe('postgresql');
    expect(example?.suggestedProfileId).toBe('ledger');

    const { ddl, summary } = readBuiltinExample(path, 'ledger');
    expect(summary.label).toBe('Financial Ledger (Enterprise)');
    expect(ddl).toContain('CREATE TABLE journal_entries');
  });

  it('labels dialect examples as Dialect - Profile in the Load example picker', () => {
    const { path } = resolveBuiltinExamplesDir();
    const db2Entry = dialectExampleFor('db2');
    expect(db2Entry).toBeDefined();
    const db2 = listBuiltinExamples(path).find((item) => item.id === 'dialects/db2.sql');
    expect(db2?.label).toBe(dialectExamplePickerLabel(db2Entry!));
    expect(db2?.suggestedProfileId).toBe(db2Entry?.suggestedProfileId);

    const clickhouseEntry = dialectExampleFor('clickhouse');
    const clickhouse = listBuiltinExamples(path).find((item) => item.id === 'dialects/clickhouse.sql');
    expect(clickhouse?.label).toBe(dialectExamplePickerLabel(clickhouseEntry!));
  });

  it('lists one design-pattern example per supported dialect', () => {
    const { path } = resolveBuiltinExamplesDir();
    const dialectExamples = listBuiltinExamples(path)
      .filter((item) => item.id.startsWith('dialects/'))
      .map((item) => item.id)
      .sort();
    expect(dialectExamples).toHaveLength(
      SUPPORTED_DIALECT_IDS.filter((id) => id !== 'mongodb-json' && id !== 'documentdb').length,
    );
    expect(dialectExamples).toContain('dialects/postgresql.sql');
    expect(dialectExamples).toContain('dialects/dynamodb.yaml');
    expect(dialectExamples).toContain('dialects/json-schema.json');
  });

  it('loads the CMS DynamoDB CloudFormation example with cms profile suggestion', () => {
    const { path } = resolveBuiltinExamplesDir();
    const example = listBuiltinExamples(path).find((item) => item.id === 'dynamodb/cms-platform-table.yaml');
    expect(example?.label).toBe('Amazon DynamoDB (CloudFormation) - CMS Platform');
    expect(example?.suggestedProfileId).toBe('cms');

    const { ddl, summary } = readBuiltinExample(path, 'dynamodb/cms-platform-table.yaml');
    expect(summary.dialect).toBe('dynamodb');
    expect(ddl).toContain('CmsPlatformTable');
    expect(ddl).toContain('GSI2-Author-Moderation-Index');
  });

  it('prefixes every DynamoDB Load example with Amazon DynamoDB and excludes the legacy Mobile dialect entry', () => {
    const { path } = resolveBuiltinExamplesDir();
    const dynamoExamples = listBuiltinExamples(path).filter((item) => item.dialect === 'dynamodb');
    expect(dynamoExamples.length).toBeGreaterThan(0);
    for (const example of dynamoExamples) {
      expect(example.label.startsWith('Amazon DynamoDB')).toBe(true);
      expect(example.label).not.toMatch(/\bMobile\b/);
    }
    const dialectDynamo = listBuiltinExamples(path).find((item) => item.id === 'dialects/dynamodb.yaml');
    expect(dialectDynamo?.label).toBe('Amazon DynamoDB (CloudFormation) - IoT');
    expect(dialectDynamo?.suggestedProfileId).toBe('iot');
  });

  it('documents the full Load example catalog count (examples/README.md)', () => {
    const { path } = resolveBuiltinExamplesDir();
    expect(listBuiltinExamples(path)).toHaveLength(142);
    const drawdb = listBuiltinExamples(path).filter((item) => item.source === 'drawdb');
    expect(drawdb).toHaveLength(100);
    const github = drawdb.find((item) => item.id === 'drawdb/github/schema.sql');
    expect(github?.previewUrl).toBe(`/example-previews/drawdb/github.svg?v=${readPackageVersion()}`);
    expect(github?.dialect).toBe('postgresql');
    const githubSvg = readFileSync(
      join(import.meta.dirname, '../../web/public/example-previews/drawdb/github.svg'),
      'utf8',
    );
    const githubBox = githubSvg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    expect(githubBox).not.toBeNull();
    expect(Number(githubBox?.[1])).toBeLessThan(560);
    expect(githubSvg.match(/<text /g)?.length ?? 0).toBeGreaterThan(8);

    const catalog = listBuiltinExamples(path).find((item) => item.id === 'catalog');
    expect(catalog?.previewUrl).toBe(`/example-previews/studio/catalog.svg?v=${readPackageVersion()}`);
    const catalogSvg = readFileSync(
      join(import.meta.dirname, '../../web/public/example-previews/studio/catalog.svg'),
      'utf8',
    );
    expect(catalogSvg).toContain('sku');

    const orders = listBuiltinExamples(path).find((item) => item.id === 'dynamodb/orders-table.yaml');
    expect(orders?.previewUrl).toBe(`/example-previews/studio/dynamodb-orders-table.svg?v=${readPackageVersion()}`);
    expect(
      readFileSync(
        join(import.meta.dirname, '../../web/public/example-previews/studio/dynamodb-orders-table.svg'),
        'utf8',
      ),
    ).toContain('CustomerId');
    const { ddl } = readBuiltinExample(path, 'drawdb/github/schema.sql');
    expect(ddl).toMatch(/CREATE TABLE/i);
  });
});
