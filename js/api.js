/**
 * Simulated backend for the prototype.
 *
 * This is the only place that submits and reads reports. It deliberately
 * revalidates every submission with `js/validation.js` instead of trusting the
 * form, and it computes the warranty status itself.
 *
 * Replacing it with a real server means replacing the bodies of the exported
 * functions with `fetch()` calls; the shapes below stay the same:
 *   POST   /reports              -> submitReport
 *   GET    /reports              -> listReports
 *   GET    /reports/:id          -> getReport
 *   GET    /attachments/:id      -> getAttachmentBlob
 *   GET    /reports?serial=...   -> checkDuplicate
 *   DELETE /reports              -> clearAllReports
 */

import {
  findDuplicateReport,
  getTodayIso,
  normalizeDraft,
  validateDraft,
  NOTICES,
} from './validation.js';
import { toAttachmentMeta } from './attachments.js';
import {
  StorageError,
  clearReportData,
  deleteAttachments,
  getAttachment,
  nextSequence,
  putAttachment,
  readReports,
  writeReports,
} from './storage.js';

const SIMULATED_LATENCY_MS = 600;
const SEQUENCE_DIGITS = 4;

/** Submissions are serialized so two clicks can never share a report id. */
let pendingWrite = Promise.resolve();

const delay = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** `?simulateError=1` makes every submission fail with status 500. */
export function isErrorSimulated() {
  try {
    return new URLSearchParams(window.location.search).get('simulateError') === '1';
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Report identity
 * ------------------------------------------------------------------ */

const pad = (value, length) => String(value).padStart(length, '0');

/** Local time with offset, e.g. `2026-12-22T23:15:00+01:00`. */
function toLocalIsoString(date) {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
  const timePart = `${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}:${pad(date.getSeconds(), 2)}`;
  return `${datePart}T${timePart}${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
}

function createReportId(todayIso) {
  const dateKey = todayIso.replaceAll('-', '');
  return `RR-${dateKey}-${pad(nextSequence(dateKey), SEQUENCE_DIGITS)}`;
}

/* ------------------------------------------------------------------ *
 * Report assembly
 * ------------------------------------------------------------------ */

/** Builds the stored report, key order follows the documented schema. */
function buildReport(normalized, { reportId, createdAt, duplicateOf }) {
  const notices = duplicateOf
    ? [...normalized.notices, NOTICES.POSSIBLE_DUPLICATE_SERIAL]
    : normalized.notices;

  return {
    schemaVersion: normalized.schemaVersion,
    reportId,
    createdAt,
    deviceInShop: normalized.deviceInShop,
    submittedBy: normalized.submittedBy,
    contact: normalized.contact,
    device: normalized.device,
    warranty: normalized.warranty,
    remark: normalized.remark,
    attachments: normalized.attachments,
    notices,
    duplicateOf: duplicateOf ?? null,
  };
}

async function storeAttachments(entries, reportId) {
  const stored = [];
  try {
    for (const entry of entries) {
      await putAttachment({
        id: entry.id,
        reportId,
        kind: entry.kind,
        name: entry.file.name,
        mimeType: entry.file.type,
        size: entry.file.size,
        blob: entry.file,
      });
      stored.push(entry.id);
    }
  } catch (cause) {
    // Never leave half written attachments behind.
    await deleteAttachments(stored).catch(() => {});
    throw cause;
  }
}

/* ------------------------------------------------------------------ *
 * Endpoints
 * ------------------------------------------------------------------ */

/**
 * POST /reports
 * @param {object} draft raw form state, without attachment metadata
 * @param {Array<{id: string, kind: string, file: File}>} files picked files
 * @returns {Promise<{status: number, reportId?: string, report?: object, errors?: Array}>}
 */
export function submitReport(draft, files = []) {
  const run = async () => {
    await delay(SIMULATED_LATENCY_MS);

    if (isErrorSimulated()) return { status: 500, error: 'serverError' };

    const today = getTodayIso();
    // Attachment metadata is derived here, the form cannot fake it.
    const withAttachments = { ...draft, attachments: toAttachmentMeta(files) };
    const normalized = normalizeDraft(withAttachments, today);
    const errors = validateDraft(normalized, today);
    if (errors.length > 0) return { status: 422, errors };

    try {
      const reports = readReports();
      const duplicateOf = findDuplicateReport(normalized.device.serialNumber, reports, today);
      const reportId = createReportId(today);
      const report = buildReport(normalized, {
        reportId,
        createdAt: toLocalIsoString(new Date()),
        duplicateOf,
      });

      await storeAttachments(files, reportId);
      writeReports([report, ...reports]);
      return { status: 201, reportId, report };
    } catch (cause) {
      console.error('[api] submit failed', cause);
      return { status: 500, error: cause instanceof StorageError ? cause.code : 'serverError' };
    }
  };

  pendingWrite = pendingWrite.then(run, run);
  return pendingWrite;
}

/** GET /reports - newest first. */
export async function listReports() {
  try {
    return { status: 200, reports: readReports() };
  } catch (cause) {
    console.error('[api] list failed', cause);
    return { status: 500, error: 'serverError', reports: [] };
  }
}

/** GET /reports/:id */
export async function getReport(reportId) {
  const report = readReports().find((item) => item.reportId === reportId);
  return report ? { status: 200, report } : { status: 404 };
}

/** GET /reports?serial=... - duplicate warning for the summary. */
export async function checkDuplicate(serialNumber) {
  const duplicate = findDuplicateReport(serialNumber, readReports(), getTodayIso());
  return { status: 200, duplicate };
}

/** GET /attachments/:id - returns the stored blob with its metadata. */
export async function getAttachmentBlob(id) {
  try {
    const record = await getAttachment(id);
    return record ? { status: 200, record } : { status: 404 };
  } catch (cause) {
    console.error('[api] attachment read failed', cause);
    return { status: 500, error: cause instanceof StorageError ? cause.code : 'serverError' };
  }
}

/** DELETE /reports - removes all local test data. */
export async function clearAllReports() {
  try {
    await clearReportData();
    return { status: 204 };
  } catch (cause) {
    console.error('[api] clear failed', cause);
    return { status: 500, error: cause instanceof StorageError ? cause.code : 'serverError' };
  }
}
