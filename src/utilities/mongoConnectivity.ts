/**
 * Pre-flight MongoDB checks for pipeline and csvToAtlas import.
 */

import { MongoClient, type Document } from 'mongodb';

export type MongoConnectivityFailure = {
  ok: false;
  code: string;
  message: string;
  hint: string;
};

export type MongoConnectivityResult = { ok: true } | MongoConnectivityFailure;

/** True when an error looks like Atlas DNS/TLS/auth/server-selection failure. */
export function isMongoConnectivityError(error: unknown): boolean {
  const message = String((error as { message?: string })?.message ?? error);
  const code = (error as { code?: string })?.code;
  return (
    message.includes('MongoServerSelectionError') ||
    message.includes('SSL routines') ||
    message.includes('tlsv1 alert') ||
    message.includes('querySrv ENOTFOUND') ||
    message.includes('Authentication failed') ||
    message.includes('auth failed') ||
    code === 'ENOTFOUND'
  );
}

/** Mask credentials in a MongoDB URI for logs. */
export function maskMongoUri(uri: string): string {
  return uri.replace(/\/\/[^@]+@/, '//***@').split('?')[0];
}

const ATLAS_HOST = /\.mongodb(-dev|-qa|-stage)?\.net$/i;
const COSMOS_HOST = /\.cosmos\.azure\.com$/i;
const DOCUMENT_DB_HOST = /docdb(-elastic)?\.amazonaws\.com$/i;
const FIRESTORE_HOST = /\.firestore\.goog$/i;

type MongoAdminCommand = (command: Document) => Promise<Document>;

/** Hostnames from a mongodb:// or mongodb+srv:// URI, credentials stripped. */
export function mongoUriHostnames(uri: string): string[] {
  const trimmed = uri.trim();
  const scheme = trimmed.match(/^mongodb(?:\+srv)?:\/\//i);
  if (!scheme) return [];
  const rest = trimmed.slice(scheme[0].length);
  const at = rest.lastIndexOf('@');
  const hostAndPath = at >= 0 ? rest.slice(at + 1) : rest;
  const hostPart = hostAndPath.split(/[/?]/)[0] ?? '';
  return hostPart
    .split(',')
    .map((entry) => {
      const host = entry.trim();
      if (host.startsWith('[')) {
        const end = host.indexOf(']');
        return (end >= 0 ? host.slice(1, end) : host).toLowerCase();
      }
      return host.replace(/:\d+$/, '').toLowerCase();
    })
    .filter(Boolean);
}

function hostnameServerName(uri: string): string | null {
  const hosts = mongoUriHostnames(uri);
  if (hosts.some((host) => ATLAS_HOST.test(host))) return 'mongodb';
  if (hosts.some((host) => COSMOS_HOST.test(host))) return 'cosmosdb';
  if (hosts.some((host) => DOCUMENT_DB_HOST.test(host))) return 'documentdb';
  if (hosts.some((host) => FIRESTORE_HOST.test(host))) return 'firestore';
  return null;
}

/**
 * Name the destination server the way mongosh does.
 * `mongodb` is genuine. Command failures stay genuine so a locked-down Atlas user is not blocked.
 */
export async function identifyMongoServerName(uri: string, adminCommand: MongoAdminCommand): Promise<string> {
  const fromHost = hostnameServerName(uri);
  if (fromHost) return fromHost;

  const candidates: string[] = [];
  try {
    const buildInfo = await adminCommand({ buildInfo: 1 });
    if (buildInfo && typeof buildInfo === 'object' && ('ferretdb' in buildInfo || '_t' in buildInfo)) {
      candidates.push('ferretdb');
    }
  } catch {
    // Command failure is not a fake-server signature.
  }

  try {
    await adminCommand({ getParameter: 'foo' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/documentdb_api/.test(message)) candidates.push('pg_documentdb');
  }

  if (candidates.length === 0) return 'mongodb';
  if (candidates.length === 1) return candidates[0] ?? 'mongodb';
  return 'unknown';
}

function nonGenuineDestinationFailure(serverName: string, uri: string): MongoConnectivityFailure {
  return {
    ok: false,
    code: 'NON_GENUINE',
    message: 'Destination must be a genuine MongoDB server.',
    hint:
      `This server appears to be ${serverName}, which is not MongoDB. Use a MongoDB Atlas or self-managed MongoDB URI for the destination.\n` +
      `  URI: ${maskMongoUri(uri)}`,
  };
}

async function destinationServerFailure(
  client: MongoClient,
  uri: string,
): Promise<MongoConnectivityFailure | null> {
  const serverName = await identifyMongoServerName(uri, (command) => client.db('admin').command(command));
  if (serverName === 'mongodb') return null;
  return nonGenuineDestinationFailure(serverName, uri);
}

/** Refuse a destination connection that is not genuine MongoDB. Source imports do not call this. */
export async function assertGenuineMongoDestination(client: MongoClient, uri: string): Promise<void> {
  const failure = await destinationServerFailure(client, uri);
  if (failure) throw new Error(formatMongoConnectivityFailure(failure));
}

function classifyMongoError(error: unknown, uri: string): MongoConnectivityFailure {
  const message = String((error as { message?: string })?.message ?? error);
  const code = (error as { code?: string })?.code;
  const masked = maskMongoUri(uri);

  if (message.includes('querySrv ENOTFOUND') || code === 'ENOTFOUND') {
    const hostMatch = message.match(/_mongodb\._tcp\.([^\s'"]+)/) ?? message.match(/ENOTFOUND ([^\s'"]+)/);
    const host = hostMatch?.[1] ?? 'unknown host';
    return {
      ok: false,
      code: 'ENOTFOUND',
      message: `Cannot resolve MongoDB host "${host}" (DNS ENOTFOUND).`,
      hint:
        `Check MONGODB_URI in .env — the Atlas cluster may be deleted, renamed, or unreachable from this network/VPN.\n` +
        `  URI: ${masked}\n` +
        `  If .env is correct, a stale shell export may still win — run \`unset MONGODB_URI\` or use the updated import-cli (loads .env with override).\n` +
        `  Design + ETL without Atlas: HVYMETL_SKIP_ATLAS_IMPORT=1 npm run run-all-examples`,
    };
  }

  if (message.includes('Authentication failed') || message.includes('auth failed')) {
    return {
      ok: false,
      code: 'AUTH_FAILED',
      message: 'MongoDB authentication failed.',
      hint: `Verify username, password, and IP access list in Atlas for:\n  URI: ${masked}`,
    };
  }

  if (
    message.includes('SSL routines') ||
    message.includes('tlsv1 alert') ||
    message.includes('MongoServerSelectionError')
  ) {
    return {
      ok: false,
      code: 'TLS_OR_SELECTION',
      message: 'MongoDB connection failed during TLS or server selection.',
      hint:
        `Common causes: wrong cluster hostname in MONGODB_URI, cluster deleted/renamed, IP not on Atlas access list, or VPN/firewall blocking Atlas.\n` +
        `  URI: ${masked}\n` +
        `  Fix .env MONGODB_URI to match Atlas → Connect → Drivers. Allow your IP under Network Access.\n` +
        `  If .env is correct, unset a stale shell export: unset MONGODB_URI and restart the UI server.`,
    };
  }

  return {
    ok: false,
    code: code ?? 'CONNECT_FAILED',
    message: message.split('\n')[0],
    hint: `Could not connect to MongoDB. Check MONGODB_URI and network access.\n  URI: ${masked}`,
  };
}

/** Verify that MONGODB_URI resolves and accepts a ping before csvToAtlas import. */
export async function verifyMongoUri(
  uri: string,
  options: { timeoutMs?: number } = {},
): Promise<MongoConnectivityResult> {
  const trimmed = uri?.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: 'MISSING_URI',
      message: 'MONGODB_URI is not set.',
      hint: 'Add MONGODB_URI to .env (see .env.example).',
    };
  }

  const hostServer = hostnameServerName(trimmed);
  if (hostServer && hostServer !== 'mongodb') {
    return nonGenuineDestinationFailure(hostServer, trimmed);
  }

  const timeoutMs = options.timeoutMs ?? 10_000;
  const client = new MongoClient(trimmed, {
    serverSelectionTimeoutMS: timeoutMs,
    connectTimeoutMS: timeoutMs,
  });

  try {
    await client.connect();
    await client.db('admin').command({ ping: 1 });
    const genuineFailure = await destinationServerFailure(client, trimmed);
    if (genuineFailure) return genuineFailure;
    return { ok: true };
  } catch (error) {
    return classifyMongoError(error, trimmed);
  } finally {
    try {
      await client.close();
    } catch {
      // ignore close errors after failed connect
    }
  }
}

export function formatMongoConnectivityFailure(failure: { message: string; hint?: string }): string {
  return `${failure.message}\n${failure.hint ?? ''}`;
}

let cachedServerEgressIp: string | null | undefined;

/** Best-effort public egress IP for hosted deployments (Atlas Network Access allow-list). */
export async function getServerEgressIp(): Promise<string | null> {
  if (cachedServerEgressIp !== undefined) return cachedServerEgressIp;
  try {
    const response = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      cachedServerEgressIp = null;
      return null;
    }
    const data = (await response.json()) as { ip?: string };
    cachedServerEgressIp = typeof data.ip === 'string' && data.ip.trim() ? data.ip.trim() : null;
  } catch {
    cachedServerEgressIp = null;
  }
  return cachedServerEgressIp;
}

/** Reset cached egress IP (tests). */
export function resetServerEgressIpCache(): void {
  cachedServerEgressIp = undefined;
}

/** Append hosted-app guidance when Atlas rejects the server, not the user's laptop. */
export function enrichHostedMongoHint(
  failure: MongoConnectivityFailure,
  options: { hostedUrl?: string; serverEgressIp?: string | null } = {},
): MongoConnectivityFailure {
  if (failure.ok !== false || failure.code !== 'TLS_OR_SELECTION') return failure;

  const hostedUrl = options.hostedUrl?.trim() || 'https://hvymetl.studio';
  const egress = options.serverEgressIp?.trim();
  const hostedLines = [
    '',
    `Hosted app note (${hostedUrl}): MongoDB is contacted from the studio server, not your browser.`,
    'In Atlas → Network Access, allow the studio server — not just your laptop IP.',
    egress
      ? `  Allow this egress IP: ${egress}`
      : '  For quick testing, add Allow Access from Anywhere (0.0.0.0/0).',
    '  Each Atlas cluster you connect must allow this server.',
  ];

  return {
    ...failure,
    hint: `${failure.hint ?? ''}${hostedLines.join('\n')}`,
  };
}

/** MongoDB rejects creating a DB whose name only differs by case from an existing DB. */
export async function resolveMongoDatabaseNameCasing(
  uri: string,
  requestedDbName: string,
  options: { timeoutMs?: number } = {},
): Promise<string> {
  const trimmedUri = uri?.trim();
  const requested = requestedDbName.trim();
  if (!trimmedUri || !requested) return requested;

  const timeoutMs = options.timeoutMs ?? 10_000;
  const client = new MongoClient(trimmedUri, {
    serverSelectionTimeoutMS: timeoutMs,
    connectTimeoutMS: timeoutMs,
  });

  try {
    await client.connect();
    await assertGenuineMongoDestination(client, trimmedUri);
    const databases = await client.db('admin').admin().listDatabases({ nameOnly: true });
    const existing = databases.databases.find((database) => database.name.toLowerCase() === requested.toLowerCase());
    return existing?.name ?? requested;
  } finally {
    try {
      await client.close();
    } catch {
      // ignore close errors after failed connect
    }
  }
}
