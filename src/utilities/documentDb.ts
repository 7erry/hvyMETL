/** Amazon DocumentDB speaks the MongoDB wire protocol with a few required URI options. */

const DOCUMENTDB_HOST =
  /\.docdb(?:-elastic)?\.amazonaws\.com(?:\.cn)?$/i;

function mongoUrl(uri: string): URL | null {
  const trimmed = uri.trim();
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) return null;
  try {
    return new URL(trimmed.replace(/^mongodb\+srv/i, 'https').replace(/^mongodb/i, 'https'));
  } catch {
    return null;
  }
}

/** True when the URI host is an Amazon DocumentDB cluster or elastic endpoint. */
export function isDocumentDbUri(uri: string): boolean {
  const parsed = mongoUrl(uri);
  return Boolean(parsed && DOCUMENTDB_HOST.test(parsed.hostname));
}

function setQueryParam(uri: string, key: string, value: string): string {
  const hash = uri.indexOf('#');
  const withoutHash = hash >= 0 ? uri.slice(0, hash) : uri;
  const suffix = hash >= 0 ? uri.slice(hash) : '';
  const q = withoutHash.indexOf('?');
  const base = q >= 0 ? withoutHash.slice(0, q) : withoutHash;
  const params = new URLSearchParams(q >= 0 ? withoutHash.slice(q + 1) : '');
  params.set(key, value);
  const query = params.toString();
  return `${base}${query ? `?${query}` : ''}${suffix}`;
}

/**
 * DocumentDB requires TLS and does not support retryable writes.
 * replicaSet=rs0 is the cluster default when the URI does not already name one.
 */
export function applyDocumentDbUriOptions(uri: string): string {
  let next = uri.trim();
  next = setQueryParam(next, 'tls', 'true');
  next = setQueryParam(next, 'retryWrites', 'false');
  const parsed = mongoUrl(next);
  if (parsed && !parsed.searchParams.get('replicaSet')) {
    next = setQueryParam(next, 'replicaSet', 'rs0');
  }
  return next;
}

/** Prepare a MongoDB-wire URI for connect. DocumentDB hosts get the required options. */
export function prepareLiveMongoUri(uri: string): string {
  const trimmed = uri.trim();
  if (trimmed.toLowerCase().startsWith('mongodb+srv://') && isDocumentDbUri(trimmed)) {
    throw new Error('DocumentDB needs a mongodb:// URI. mongodb+srv:// is not supported.');
  }
  return isDocumentDbUri(trimmed) ? applyDocumentDbUriOptions(trimmed) : trimmed;
}
