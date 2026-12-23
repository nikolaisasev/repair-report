/**
 * Attachment entries held by the form before a report is submitted.
 * No DOM access: the form renders, this module only keeps the data.
 */

import { IMAGE_MIME_TYPES } from './validation.js';

let counter = 0;

/** Creates a stable id so metadata and blob stay connected. */
function createId() {
  counter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `att-${Date.now().toString(36)}-${counter}-${random}`;
}

/** Wraps a picked `File` together with its attachment kind. */
export function createAttachmentEntry(file, kind) {
  return { id: createId(), kind, file };
}

export function isImageEntry(entry) {
  return IMAGE_MIME_TYPES.includes(entry.file.type);
}

/** Metadata sent with the report; the blob itself goes to IndexedDB. */
export function toAttachmentMeta(entries = []) {
  return entries.map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    name: entry.file.name,
    mimeType: entry.file.type,
    size: entry.file.size,
  }));
}
