export type StoredSession = {
  sessionKey: { privateKey: string; publicKey: string };
  sessionExpiry: number;
};

const DB_NAME = 'sumo-secure-store';
const DB_VERSION = 1;
const KEY_STORE = 'keys';
const SESSION_STORE = 'sessions';
const MASTER_KEY_ID = 'session-key-v1';

const openDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE);
      }
      if (!db.objectStoreNames.contains(SESSION_STORE)) {
        db.createObjectStore(SESSION_STORE);
      }
    };
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
    request.onsuccess = () => resolve(request.result);
  });

const idbGet = <T>(db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<T | null> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.get(key);
    request.onerror = () => reject(request.error || new Error('IndexedDB get failed'));
    request.onsuccess = () => resolve((request.result as T) ?? null);
  });

const idbPut = (db: IDBDatabase, storeName: string, key: IDBValidKey, value: unknown): Promise<void> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.put(value, key);
    request.onerror = () => reject(request.error || new Error('IndexedDB put failed'));
    request.onsuccess = () => resolve();
  });

const idbDelete = (db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<void> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.delete(key);
    request.onerror = () => reject(request.error || new Error('IndexedDB delete failed'));
    request.onsuccess = () => resolve();
  });

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
};

const base64ToBytes = (value: string): Uint8Array => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const toArrayBufferBacked = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(bytes.length);
  out.set(bytes);
  return out;
};

const getMasterKey = async (): Promise<CryptoKey> => {
  const db = await openDb();
  const existing = await idbGet<CryptoKey>(db, KEY_STORE, MASTER_KEY_ID);
  if (existing) return existing;

  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  await idbPut(db, KEY_STORE, MASTER_KEY_ID, key);
  return key;
};

export const storeSecureSession = async (addressSeed: string, session: StoredSession): Promise<void> => {
  if (typeof window === 'undefined') return;
  try {
    const key = await getMasterKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = new TextEncoder().encode(JSON.stringify(session));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload);
    const record = {
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ciphertext)),
    };
    const db = await openDb();
    await idbPut(db, SESSION_STORE, addressSeed, record);
  } catch (err) {
    console.warn('secure session store failed', err);
  }
};

export const loadSecureSession = async (addressSeed: string): Promise<StoredSession | null> => {
  if (typeof window === 'undefined') return null;
  try {
    const db = await openDb();
    const record = await idbGet<{ iv: string; ct: string }>(db, SESSION_STORE, addressSeed);
    if (!record) return null;

    const key = await getMasterKey();
    const iv = toArrayBufferBacked(base64ToBytes(record.iv));
    const ct = toArrayBufferBacked(base64ToBytes(record.ct));
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    const decoded = new TextDecoder().decode(plaintext);
    const parsed = JSON.parse(decoded) as StoredSession;
    if (!parsed?.sessionKey?.privateKey || !parsed?.sessionKey?.publicKey) return null;
    if (!Number.isFinite(parsed.sessionExpiry)) return null;
    return parsed;
  } catch (err) {
    console.warn('secure session load failed', err);
    return null;
  }
};

export const clearSecureSession = async (addressSeed: string): Promise<void> => {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await idbDelete(db, SESSION_STORE, addressSeed);
  } catch (err) {
    console.warn('secure session clear failed', err);
  }
};
