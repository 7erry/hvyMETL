/**
 * Shell out to the BSONLog CLI. Changelog files stay in the OS temp dir.
 */

import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const GENERATE_TIMEOUT_MS = 120_000;
const VALIDATE_TIMEOUT_MS = 30_000;

type SpawnResult = {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

/** Drop connection strings from text we return to the browser. */
export function redactMongoUri(text: string): string {
  return text.replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb://***');
}

function isExecutable(filePath: string): boolean {
  if (!existsSync(filePath)) return false;
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** `HVYMETL_BSONLOG_PATH`, a `bsonlog` on PATH, or `npx --yes bsonlog`. */
export function bsonlogCommand(env: NodeJS.ProcessEnv = process.env): { command: string; argsPrefix: string[] } {
  const configured = env.HVYMETL_BSONLOG_PATH?.trim();
  if (configured) return { command: configured, argsPrefix: [] };
  for (const dir of (env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, 'bsonlog');
    if (isExecutable(candidate)) return { command: candidate, argsPrefix: [] };
  }
  return { command: 'npx', argsPrefix: ['--yes', 'bsonlog'] };
}

function childEnv(uri?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.MONGODB_URL;
  if (uri) env.MONGODB_URL = uri;
  return env;
}

function runBsonlog(args: string[], env: NodeJS.ProcessEnv, timeoutMs: number): Promise<SpawnResult> {
  const { command, argsPrefix } = bsonlogCommand(env);
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...argsPrefix, ...args], {
      env,
      cwd: tmpdir(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (stdout.length < 256_000) stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < 64_000) stderr += chunk;
    });
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish(() => {
        if (error.code === 'ENOENT') {
          reject(new Error('bsonlog is not available. Install it or set HVYMETL_BSONLOG_PATH.'));
          return;
        }
        reject(error);
      });
    });
    child.on('close', (code: number | null) => {
      finish(() => resolve({ code, stdout, stderr, timedOut }));
    });
  });
}

function failureMessage(result: SpawnResult): string {
  if (result.timedOut) return 'bsonlog timed out.';
  const stdout = result.stdout.trim();
  const stderr = result.stderr.trim();
  if (stdout.startsWith('{')) {
    try {
      const parsed = JSON.parse(stdout) as { errors?: unknown; message?: unknown };
      if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        return redactMongoUri(parsed.errors.map((item) => String(item)).join('\n'));
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return redactMongoUri(parsed.message.trim());
      }
    } catch {
      // stdout was not the validate JSON report
    }
  }
  const lines = stderr.split('\n');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]?.trim() ?? '';
    if (!line.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(line) as { message?: unknown };
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return redactMongoUri(parsed.message.trim());
      }
    } catch {
      // keep scanning
    }
  }
  return redactMongoUri(stderr || stdout || `bsonlog exited with code ${result.code ?? '?'}.`);
}

/** `bsonlog generate` for one collection. The YAML is read from a temp file and the file is removed. */
export async function generateBsonlogChangelog(input: {
  uri: string;
  database: string;
  collection: string;
}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'hvymetl-bsonlog-'));
  const outFile = join(dir, 'changelog.yaml');
  try {
    const result = await runBsonlog(
      ['generate', '--database', input.database, '--collection', input.collection, '--out', outFile],
      childEnv(input.uri),
      GENERATE_TIMEOUT_MS,
    );
    if (result.code !== 0) throw new Error(failureMessage(result));
    const text = await readFile(outFile, 'utf8');
    if (!text.trim()) throw new Error('bsonlog generate wrote an empty changelog.');
    return text;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** `bsonlog validate --json` on the changelog text. No Mongo URL is passed. */
export async function validateBsonlogChangelog(
  text: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'hvymetl-bsonlog-'));
  const file = join(dir, 'changelog.yaml');
  try {
    await writeFile(file, text, 'utf8');
    const result = await runBsonlog(
      ['validate', '--changelog', file, '--json'],
      childEnv(),
      VALIDATE_TIMEOUT_MS,
    );
    if (result.code === 0) return { ok: true };
    return { ok: false, error: failureMessage(result) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: redactMongoUri(message) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
