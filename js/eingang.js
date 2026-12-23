/**
 * Manufacturer inbox: list of received reports, full detail view,
 * attachment preview and download, JSON export and a reset button.
 *
 * Reports are read through `js/api.js` only.
 */

import { applyTranslations, loadMessages, t } from './i18n.js';
import {
  appendRow,
  byId,
  clear,
  createDataGroup,
  createEl,
  createFileItem,
  formatDate,
  formatDateTime,
  setHidden,
  setText,
} from './dom.js';
import { renderReportGroups } from './summary.js';
import { clearAllReports, getAttachmentBlob, listReports } from './api.js';
import { IMAGE_MIME_TYPES } from './validation.js';

/** Object URLs of the report currently shown; revoked when another is opened. */
let openUrls = [];
let reports = [];
let selectedReportId = null;

function releaseOpenUrls() {
  openUrls.forEach((url) => URL.revokeObjectURL(url));
  openUrls = [];
}

function showStatus(message, variant) {
  const status = byId('inbox-status');
  status.className = `alert alert--${variant}`;
  setText(status, message);
  setHidden(status, false);
}

/* ------------------------------------------------------------------ *
 * List
 * ------------------------------------------------------------------ */

function createBadge(status) {
  return createEl('span', {
    className: `badge badge--${status.toLowerCase()}`,
    text: t(`warranty.short.${status}`),
  });
}

function createReportCard(report) {
  const button = createEl('button', {
    className: 'report-card',
    attrs: { type: 'button', 'aria-current': String(report.reportId === selectedReportId) },
  });

  button.append(createEl('span', { className: 'report-card__id', text: report.reportId }));
  button.append(createEl('span', {
    className: 'report-card__meta',
    text: `${formatDateTime(report.createdAt)} · ${report.submittedBy.shopName}`,
  }));

  const row = createEl('div', { className: 'report-card__row' });
  row.append(createBadge(report.warranty.status));
  row.append(createEl('span', {
    className: 'report-card__meta',
    text: `${t(`device.types.${report.device.type}`)} · ${report.device.modelNumber}`,
  }));
  row.append(createEl('span', {
    className: 'report-card__meta',
    text: t(report.deviceInShop ? 'inbox.locationShop' : 'inbox.locationCustomer'),
  }));
  button.append(row);

  button.addEventListener('click', () => selectReport(report.reportId));
  return button;
}

function renderList() {
  const list = byId('report-list');
  clear(list);
  setHidden(byId('empty-state'), reports.length > 0);
  // With no reports the empty state already says everything.
  setHidden(byId('report-count'), reports.length === 0);
  setText(byId('report-count'), reports.length === 1
    ? t('inbox.countOne')
    : t('inbox.countMany', { count: reports.length }));

  reports.forEach((report) => {
    const item = createEl('li');
    item.append(createReportCard(report));
    list.append(item);
  });
}

/* ------------------------------------------------------------------ *
 * Detail
 * ------------------------------------------------------------------ */

function renderOverview(container, report) {
  const list = createDataGroup(container, t('inbox.overview'));
  appendRow(list, t('inbox.columns.reportId'), report.reportId);
  appendRow(list, t('inbox.columns.createdAt'), formatDateTime(report.createdAt));
  appendRow(list, t('inbox.columns.shop'), report.submittedBy.shopName);
}

async function createAttachmentRow(attachment) {
  const item = createEl('li', { className: 'attachment-item' });
  const result = await getAttachmentBlob(attachment.id);

  if (result.status !== 200) {
    item.append(createFileItem({
      name: attachment.name,
      size: attachment.size,
      isImage: false,
      previewUrl: null,
    }));
    item.append(createEl('span', { className: 'field__error', text: t('inbox.attachmentMissing') }));
    return item;
  }

  const url = URL.createObjectURL(result.record.blob);
  openUrls = [...openUrls, url];
  const isImage = IMAGE_MIME_TYPES.includes(attachment.mimeType);

  const file = createFileItem({
    name: attachment.name,
    size: attachment.size,
    isImage,
    previewUrl: isImage ? url : null,
  });
  file.append(createEl('span', {
    className: 'file-item__size',
    text: t(`attachmentKinds.${attachment.kind}`),
  }));
  item.append(file);

  item.append(createEl('a', {
    className: 'button',
    text: t('inbox.view'),
    attrs: { href: url, target: '_blank', rel: 'noopener' },
  }));
  item.append(createEl('a', {
    className: 'button',
    text: t('inbox.download'),
    attrs: { href: url, download: attachment.name },
  }));

  return item;
}

async function renderAttachments(container, report) {
  const section = createEl('section', { className: 'summary-group' });
  section.append(createEl('h3', { text: t('inbox.attachments') }));

  if (report.attachments.length === 0) {
    section.append(createEl('p', { text: t('summary.noFiles') }));
    container.append(section);
    return;
  }

  const list = createEl('ul', { className: 'attachment-list' });
  section.append(list);
  container.append(section);

  const rows = await Promise.all(report.attachments.map(createAttachmentRow));
  rows.forEach((row) => list.append(row));
}

function extraNoticesFor(report) {
  if (!report.duplicateOf) return [];
  return [t('inbox.duplicateOf', {
    reportId: report.duplicateOf.reportId,
    date: formatDate(report.duplicateOf.createdAt),
  })];
}

async function renderDetail(report) {
  releaseOpenUrls();
  const container = byId('detail-content');
  clear(container);

  setText(byId('detail-heading'), t('inbox.detailTitle', { reportId: report.reportId }));
  setHidden(byId('detail-placeholder'), true);
  setHidden(byId('detail-actions'), false);

  renderOverview(container, report);
  renderReportGroups(container, report, { extraNotices: extraNoticesFor(report) });
  await renderAttachments(container, report);
}

function selectReport(reportId) {
  const report = reports.find((item) => item.reportId === reportId);
  if (!report) return;
  selectedReportId = reportId;
  renderList();
  renderDetail(report);
  byId('detail-card').focus();
}

function clearDetail() {
  releaseOpenUrls();
  selectedReportId = null;
  clear(byId('detail-content'));
  setText(byId('detail-heading'), t('inbox.overview'));
  setHidden(byId('detail-placeholder'), false);
  setHidden(byId('detail-actions'), true);
}

/* ------------------------------------------------------------------ *
 * Actions
 * ------------------------------------------------------------------ */

function downloadJson() {
  const report = reports.find((item) => item.reportId === selectedReportId);
  if (!report) return;

  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = createEl('a', { attrs: { href: url, download: `${report.reportId}.json` } });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function onClearAll() {
  if (!window.confirm(t('inbox.clearConfirm'))) return;

  const result = await clearAllReports();
  if (result.status !== 204) {
    showStatus(t(`errors.${result.error ?? 'serverError'}`), 'error');
    return;
  }

  clearDetail();
  await loadList();
  showStatus(t('inbox.cleared'), 'success');
}

async function loadList() {
  const result = await listReports();
  if (result.status !== 200) {
    showStatus(t('inbox.loadError'), 'error');
    reports = [];
  } else {
    reports = result.reports;
  }
  renderList();
}

/* ------------------------------------------------------------------ *
 * Start
 * ------------------------------------------------------------------ */

async function bootstrap() {
  try {
    await loadMessages();
  } catch (error) {
    console.error('[inbox] cannot load texts', error);
    setHidden(byId('boot-error'), false);
    return;
  }

  applyTranslations();
  document.title = `${t('app.name')} – ${t('app.inboxTitle')}`;
  byId('clear-all').addEventListener('click', onClearAll);
  byId('download-json').addEventListener('click', downloadJson);
  clearDetail();
  await loadList();
}

bootstrap();
