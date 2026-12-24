import { describe, expect, it } from 'vitest';
import {
  detectLiveAgentPlatform,
  liveAgentDownloadUrl,
  liveAgentOneLiner,
  liveAgentRunCommand,
  liveAgentUriFlag,
  liveAgentVisibleCommand,
  liveConnectionHint,
  liveImportFormNotice,
} from './LiveMongoImportForm';

describe('liveImportFormNotice', () => {
  it('repeats live-import status and ignores unrelated studio messages', () => {
    expect(liveImportFormNotice('Reading the live database…')).toBe('Reading the live database…');
    expect(liveImportFormNotice('Import failed: Could not connect to MongoDB.')).toMatch(/Could not connect/);
    expect(liveImportFormNotice('Command copied. On the computer with the database, run: ./hvymetl-agent-macos-aarch64')).toMatch(
      /hvymetl-agent/,
    );
    expect(liveImportFormNotice('Agent ready. Click Import schema.')).toMatch(/Agent ready/);
    expect(liveImportFormNotice('Loaded example "Catalog" (4 tables).')).toBe('');
  });
});

describe('liveConnectionHint', () => {
  it('matches the connection string shape to the selected engine', () => {
    expect(liveConnectionHint('mongodb').placeholder).toMatch(/^mongodb:\/\//);
    expect(liveConnectionHint('documentdb').placeholder).toMatch(/docdb\.amazonaws\.com/);
    expect(liveConnectionHint('documentdb').hint).toMatch(/retryWrites=false/);
    expect(liveConnectionHint('postgresql').placeholder).toMatch(/^postgresql:\/\//);
    expect(liveConnectionHint('mysql').placeholder).toMatch(/^mysql:\/\//);
    expect(liveConnectionHint('mssql').placeholder).toMatch(/^mssql:\/\//);
    expect(liveConnectionHint('sqlite').placeholder).toMatch(/^sqlite:/);
    expect(liveConnectionHint('postgresql').hint).toMatch(/DATABASE_URL|schema=/);
  });
});

describe('liveAgentUriFlag', () => {
  it('uses shell env when URI is blank so credentials stay off the browser', () => {
    expect(liveAgentUriFlag('macos-aarch64', '')).toBe('--uri "$DATABASE_URL"');
    expect(liveAgentUriFlag('windows-x64', '')).toBe('--uri $env:DATABASE_URL');
    expect(liveAgentUriFlag('linux-x64', 'postgresql://localhost/shop')).toContain("--uri 'postgresql://localhost/shop'");
  });
});

describe('liveAgentRunCommand', () => {
  it('builds a paste-ready command for each download', () => {
    const mac = liveAgentRunCommand('macos-aarch64', 'abc', 'mongodb://localhost:27017', 'sample_airbnb');
    expect(mac).toContain('chmod +x hvymetl-agent-macos-aarch64 && ./hvymetl-agent-macos-aarch64 --token abc');
    expect(mac).toContain("--uri 'mongodb://localhost:27017'");
    expect(mac).toContain("--database 'sample_airbnb'");
    expect(liveAgentRunCommand('macos-x64', 'abc', 'mongodb://localhost:27017', '')).toContain('./hvymetl-agent-macos-x64');
    expect(liveAgentRunCommand('linux-x64', 'abc', 'mongodb://localhost:27017', '')).toContain('./hvymetl-agent-linux-x64');
    expect(liveAgentRunCommand('windows-x64', 'abc', 'mongodb://localhost:27017', 'shop')).toContain('.\\hvymetl-agent-windows-x64.exe');
    expect(liveAgentRunCommand('macos-aarch64', 'abc', 'mongodb://localhost:27017', 'shop', 'http://localhost:3847')).toContain(
      "--server 'http://localhost:3847'",
    );
    expect(mac).not.toContain('npx');
  });
});

describe('liveAgentOneLiner', () => {
  it('downloads the release asset then runs it, preferring env URI when blank', () => {
    const mac = liveAgentOneLiner('macos-aarch64', 'abc', '', '', 'https://hvymetl.studio');
    expect(mac).toContain("curl -fsSL 'https://github.com/7erry/hvyMETL/releases/download/v11.1.9/hvymetl-agent-macos-aarch64'");
    expect(mac).toContain('--uri "$DATABASE_URL"');
    expect(mac).toContain("--server 'https://hvymetl.studio'");
    expect(mac).not.toContain('npx');

    const encoded = liveAgentOneLiner(
      'macos-aarch64',
      'tok',
      'postgresql://hippo:p=a{b^c,d(e-f*@127.0.0.1:5432/dvdrental',
      'dvdrental',
      'https://hvymetl.studio',
    );
    expect(encoded).toContain("'postgresql://hippo:p%3Da%7Bb%5Ec%2Cd(e-f*@127.0.0.1:5432/dvdrental'");
    expect(encoded).not.toContain('{');
    expect(encoded).not.toContain('^');
    const already = liveAgentOneLiner(
      'macos-aarch64',
      'tok',
      'postgresql://hippo:p%3Da%7B@127.0.0.1:5432/dvdrental',
      'dvdrental',
    );
    expect(already).toContain('p%3Da%7B@');
    expect(already).not.toContain('%253D');

    const win = liveAgentOneLiner('windows-x64', 'tok', 'mssql://localhost/shop', 'dbo');
    expect(win).toContain('Invoke-WebRequest');
    expect(win).toContain('--uri');
    expect(win).toContain("--database 'dbo'");
  });

  it('shows the issued session token and never the placeholder', () => {
    const token = 'a1b2c3d4e5f6';
    const uri = 'mysql://127.0.0.1:3306/classic_models';
    const shown = liveAgentVisibleCommand('macos-aarch64', token, uri, 'classic_models', 'http://localhost:3847');
    expect(shown).toContain(`--token ${token}`);
    expect(shown).toContain(uri);
    expect(shown).not.toContain('<token>');
    expect(liveAgentVisibleCommand('macos-aarch64', '<token>', uri, 'classic_models')).toBe('');
    expect(liveAgentVisibleCommand('macos-aarch64', '', uri, 'classic_models')).toBe('');
    expect(liveAgentVisibleCommand('', token, uri, 'classic_models')).toBe('');
  });
});

describe('detectLiveAgentPlatform', () => {
  it('selects Windows, Linux, and a known Mac, and leaves an ambiguous Mac unset', () => {
    expect(detectLiveAgentPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' })).toBe(
      'windows-x64',
    );
    expect(detectLiveAgentPlatform({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64' })).toBe(
      'linux-x64',
    );
    expect(detectLiveAgentPlatform({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'macOS', architecture: 'arm' })).toBe(
      'macos-aarch64',
    );
    expect(detectLiveAgentPlatform({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'macOS', architecture: 'x86' })).toBe(
      'macos-x64',
    );
    expect(detectLiveAgentPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel' })).toBeNull();
    expect(liveAgentDownloadUrl('linux-x64')).toBe(
      'https://github.com/7erry/hvyMETL/releases/download/v11.1.9/hvymetl-agent-linux-x64',
    );
  });
});
