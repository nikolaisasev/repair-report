/**
 * Small shared helpers for building DOM and formatting values.
 * User input is always written with `textContent`, never with `innerHTML`.
 */

import { t } from './i18n.js';
import { isImageEntry } from './attachments.js';

export const byId = (id) => document.getElementById(id);

export function setHidden(element, hidden) {
  if (element) element.hidden = Boolean(hidden);
}

export function setText(element, text) {
  if (element) element.textContent = text ?? '';
}

export function clear(element) {
  while (element?.firstChild) element.removeChild(element.firstChild);
}

/** Creates an element; `text` is assigned as textContent. */
export function createEl(tag, { className, text, attrs } = {}) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  Object.entries(attrs ?? {}).forEach(([name, value]) => element.setAttribute(name, value));
  return element;
}

/** Section with a heading and an empty definition list; returns the list. */
export function createDataGroup(container, title) {
  const section = createEl('section', { className: 'summary-group' });
  section.append(createEl('h3', { text: title }));
  const list = createEl('dl', { className: 'data-list' });
  section.append(list);
  container.append(section);
  return list;
}

/** Appends a `dt`/`dd` pair to a definition list. */
export function appendRow(list, label, value) {
  list.append(createEl('dt', { text: label }), createEl('dd', { text: value }));
}

/* ------------------------------------------------------------------ *
 * Formatting
 * ------------------------------------------------------------------ */

const KILOBYTE = 1024;

export function formatFileSize(bytes) {
  if (bytes < KILOBYTE) return `${bytes} ${t('units.bytes')}`;
  if (bytes < KILOBYTE * KILOBYTE) return `${(bytes / KILOBYTE).toFixed(0)} ${t('units.kilobytes')}`;
  return `${(bytes / (KILOBYTE * KILOBYTE)).toFixed(1)} ${t('units.megabytes')}`;
}

/** `2026-12-22` -> `22.12.2026`, parsed as a calendar date, not as UTC. */
export function formatDate(isoDate) {
  if (typeof isoDate !== 'string' || isoDate.length < 10) return t('common.notSpecified');
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return `${day}.${month}.${year}`;
}

/** `2026-12-22T23:15:00+01:00` -> `22.12.2026, 23:15`. */
export function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return formatDate(isoString);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${formatDate(getLocalDatePart(date))}, ${time}`;
}

function getLocalDatePart(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ *
 * Attachment rows
 * ------------------------------------------------------------------ */

/**
 * One file row: thumbnail for images, a PDF marker otherwise.
 * `urlFor` returns an object URL for an image entry, or null.
 */
export function createFileItem({ name, size, isImage, previewUrl }) {
  const item = createEl('li', { className: 'file-item' });

  if (isImage && previewUrl) {
    item.append(createEl('img', {
      className: 'file-item__thumb',
      attrs: { src: previewUrl, alt: t('files.previewAlt', { name }), loading: 'lazy' },
    }));
  } else {
    item.append(createEl('span', { className: 'file-item__badge', text: t('files.pdfBadge') }));
  }

  const text = createEl('div', { className: 'file-item__text' });
  text.append(
    createEl('span', { className: 'file-item__name', text: name }),
    createEl('span', { className: 'file-item__size', text: formatFileSize(size) }),
  );
  item.append(text);
  return item;
}

/** Row for a picked file plus its remove button. */
export function createRemovableFileItem(entry, previewUrl, onRemove) {
  const item = createFileItem({
    name: entry.file.name,
    size: entry.file.size,
    isImage: isImageEntry(entry),
    previewUrl,
  });

  const button = createEl('button', {
    className: 'button button--quiet',
    text: t('files.remove'),
    attrs: { type: 'button', 'aria-label': t('files.removeLabel', { name: entry.file.name }) },
  });
  button.addEventListener('click', () => onRemove(entry.id));
  item.append(button);
  return item;
}
