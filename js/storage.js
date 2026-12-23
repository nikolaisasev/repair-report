/**
 * Browser storage for the prototype.
 *
 * Report data lives in localStorage, attachment blobs live in IndexedDB.
 * Only `js/api.js` talks to this module, so swapping the simulated API for a
 * real server touches nothing else.
 */

const STORAGE_KEYS = {
  profile: 'rr.profile.v1',
  reports: 'rr.reports.v1',
  counter: 'rr.counter.v1',
};

const DB_NAME = 'repair-report';
const DB_VERSION = 1;
const ATTACHMENT_STORE = 'attachments';

/** Thrown when the browser refuses to store data (private mode, quota). */
export class StorageError extends Error {
  constructor(code, cause) {
    super(code);
    this.name = 'StorageError';
    this.code = code;
    this.cause = cause;
  }
}

/* ------------------------------------------------------------------ *
 * localStorage
 * ------------------------------------------------------------------ */

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (cause) {
    console.error(`[storage] cannot read ${key}`, cause);
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (cause) {
    throw new StorageError('storageWriteFailed', cause);
  }
}

export function readProfile() {
  const profile = readJson(STORAGE_KEYS.profile, null);
  return profile && typeof profile === 'object' ? profile : null;
}

export function writeProfile(profile) {
  writeJson(STORAGE_KEYS.profile, profile);
  return profile;
}

/** Stored newest first. */
export function readReports() {
  const reports = readJson(STORAGE_KEYS.reports, []);
  return Array.isArray(reports) ? reports : [];
}

export function writeReports(reports) {
  writeJson(STORAGE_KEYS.reports, reports);
  return reports;
}

/**
 * Daily sequence for report ids. Returns the next number and persists it.
 * `dateKey` is the local date as `YYYYMMDD`.
 */
export function nextSequence(dateKey) {
  const counter = readJson(STORAGE_KEYS.counter, null);
  const previous = counter && counter.date === dateKey ? Number(counter.sequence) || 0 : 0;
  const sequence = previous + 1;
  writeJson(STORAGE_KEYS.counter, { date: dateKey, sequence });
  return sequence;
}

/* ------------------------------------------------------------------ *
 * IndexedDB
 * ------------------------------------------------------------------ */

let databasePromise = null;

function openDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new StorageError('indexedDbUnavailable'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ATTACHMENT_STORE)) {
        const store = db.createObjectStore(ATTACHMENT_STORE, { keyPath: 'id' });
        store.createIndex('reportId', 'reportId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new StorageError('indexedDbOpenFailed', request.error));
    request.onblocked = () => reject(new StorageError('indexedDbBlocked'));
  }).catch((error) => {
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

function runTransaction(mode, work) {
  return openDatabase().then((db) => new Promise((resolve, reject) => {
    let result;
    const transaction = db.transaction(ATTACHMENT_STORE, mode);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(new StorageError('indexedDbWriteFailed', transaction.error));
    transaction.onabort = () => reject(new StorageError('indexedDbAborted', transaction.error));
    try {
      result = work(transaction.objectStore(ATTACHMENT_STORE), (value) => { result = value; });
    } catch (cause) {
      transaction.abort();
      reject(new StorageError('indexedDbWriteFailed', cause));
    }
  }));
}

/** Stores one attachment: `{ id, reportId, kind, name, mimeType, size, blob }`. */
export function putAttachment(record) {
  return runTransaction('readwrite', (store) => { store.put(record); });
}

export function getAttachment(id) {
  return runTransaction('readonly', (store, setResult) => {
    const request = store.get(id);
    request.onsuccess = () => setResult(request.result ?? null);
  });
}

export function deleteAttachments(ids) {
  return runTransaction('readwrite', (store) => { ids.forEach((id) => store.delete(id)); });
}

export function clearAttachments() {
  return runTransaction('readwrite', (store) => { store.clear(); });
}

/* ------------------------------------------------------------------ *
 * Reset
 * ------------------------------------------------------------------ */

/** Removes every report and attachment. The shop profile is kept. */
export async function clearReportData() {
  Object.values(STORAGE_KEYS)
    .filter((key) => key !== STORAGE_KEYS.profile)
    .forEach((key) => {
      try {
        window.localStorage.removeItem(key);
      } catch (cause) {
        console.error(`[storage] cannot remove ${key}`, cause);
      }
    });
  await clearAttachments();
}
