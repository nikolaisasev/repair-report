/**
 * Renders the read-only summary shown before a report is saved.
 * Every value is written with `textContent`.
 */

import { t } from './i18n.js';
import { appendRow, clear, createDataGroup, createEl, createFileItem, formatDate } from './dom.js';
import { isImageEntry } from './attachments.js';
import { CONTACT_TYPES, formatPhoneNational } from './validation.js';

const dash = () => t('common.notSpecified');
const yesNo = (value) => (value ? t('common.yes') : t('common.no'));

const createGroup = (container, titleKey) => createDataGroup(container, t(titleKey));

function fullName(person) {
  return [person.firstName, person.lastName].filter(Boolean).join(' ') || dash();
}

function addressLine(person) {
  const street = [person.street, person.houseNumber].filter(Boolean).join(' ');
  const city = [person.postalCode, person.city].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ') || dash();
}

function renderSender(container, submittedBy) {
  const list = createGroup(container, 'summary.sender');
  appendRow(list, t('fields.shopName'), submittedBy.shopName || dash());
  appendRow(list, t('profile.contactPerson'), fullName(submittedBy));
  appendRow(list, t('profile.address'), addressLine(submittedBy));
  appendRow(list, t('fields.phone'), formatPhoneNational(submittedBy.phone) || dash());
  appendRow(list, t('fields.email'), submittedBy.email || dash());
}

function renderLocation(container, report) {
  const section = createEl('section', { className: 'summary-group' });
  section.append(createEl('h3', { text: t('summary.location') }));
  section.append(createEl('p', { text: t(report.deviceInShop ? 'location.shop' : 'location.customer') }));
  container.append(section);
}

function renderContact(container, contact) {
  const list = createGroup(container, 'summary.contact');
  appendRow(list, t('profile.contactPerson'), fullName(contact));
  appendRow(list, t('profile.address'), addressLine(contact));
  appendRow(list, t('fields.phone'), formatPhoneNational(contact.phone) || dash());
  appendRow(list, t('fields.email'), contact.email || dash());
  if (contact.type === CONTACT_TYPES.CUSTOMER) {
    appendRow(list, t('contact.testEmail'), yesNo(contact.testEmailDelivered));
  }
}

function installationLabel(device) {
  if (device.installation === 'BUILT_IN') {
    return t(device.type === 'TV' ? 'device.installations.BUILT_IN_TV' : 'device.installations.BUILT_IN');
  }
  if (device.installation === 'FREESTANDING') return t('device.installations.FREESTANDING');
  return dash();
}

function flagsLabel(device) {
  const flags = [
    device.isDisplayUnit ? t('device.isDisplayUnit') : null,
    device.isBStock ? t('device.isBStock') : null,
  ].filter(Boolean);
  return flags.length > 0 ? flags.join(', ') : dash();
}

function renderDevice(container, device) {
  const list = createGroup(container, 'summary.device');
  appendRow(list, t('device.type'), device.type ? t(`device.types.${device.type}`) : dash());
  appendRow(list, t('device.modelNumber'), device.modelNumber || dash());
  appendRow(list, t('device.serialNumber'), device.serialNumber || dash());
  if (device.type !== 'TV') appendRow(list, t('device.errorCode'), device.errorCode || dash());
  appendRow(list, t('device.purchaseDate'), formatDate(device.purchaseDate));
  appendRow(list, t('device.deliveryDate'), device.deliveryDate ? formatDate(device.deliveryDate) : dash());
  appendRow(list, t('device.installation'), installationLabel(device));
  appendRow(list, t('inbox.flags'), flagsLabel(device));
}

function renderWarranty(container, warranty) {
  const list = createGroup(container, 'summary.warranty');
  appendRow(list, t('warranty.label'), t(`warranty.status.${warranty.status}`));
  appendRow(list, t('warranty.byDateLabel'), t(`warranty.short.${warranty.statusByDate}`));
  if (warranty.externalDamage) {
    appendRow(list, t('device.externalDamage'), t('warranty.externalDamageReason'));
  }
  if (warranty.paidRepairConsent !== null) {
    appendRow(list, t('consent.paidRepair'), yesNo(warranty.paidRepairConsent));
  }
}

function renderRemark(container, remark) {
  const section = createEl('section', { className: 'summary-group' });
  section.append(createEl('h3', { text: t('summary.remark') }));
  section.append(createEl('p', { text: remark || dash() }));
  container.append(section);
}

function renderFiles(container, { entries, previewUrlFor, isTv }) {
  const section = createEl('section', { className: 'summary-group' });
  section.append(createEl('h3', { text: t('summary.files') }));

  if (isTv) {
    section.append(createEl('p', { className: 'callout callout--tv', text: t('files.tvHint') }));
  }

  if (entries.length === 0) {
    section.append(createEl('p', { text: t('summary.noFiles') }));
  } else {
    const list = createEl('ul', { className: 'summary-files' });
    entries.forEach((entry) => {
      const item = createFileItem({
        name: entry.file.name,
        size: entry.file.size,
        isImage: isImageEntry(entry),
        previewUrl: previewUrlFor(entry),
      });
      item.append(createEl('span', { className: 'file-item__size', text: t(`attachmentKinds.${entry.kind}`) }));
      list.append(item);
    });
    section.append(list);
  }

  container.append(section);
}

function renderNotices(container, { notices, extraNotices }) {
  const messages = [...notices.map((code) => t(`notices.${code}`)), ...extraNotices];
  if (messages.length === 0) return;

  const section = createEl('section', { className: 'summary-group' });
  section.append(createEl('h3', { text: t('summary.notices') }));
  const list = createEl('ul', { className: 'notice-list' });
  messages.forEach((message) => list.append(createEl('li', { text: message })));
  section.append(list);
  container.append(section);
}

/**
 * Renders the groups that the summary and the manufacturer inbox share.
 * `extraNotices` holds ready made sentences, e.g. a duplicate warning.
 */
export function renderReportGroups(container, report, { extraNotices = [] } = {}) {
  renderNotices(container, { notices: report.notices ?? [], extraNotices });
  renderSender(container, report.submittedBy);
  renderLocation(container, report);
  renderContact(container, report.contact);
  renderDevice(container, report.device);
  renderWarranty(container, report.warranty);
  renderRemark(container, report.remark);
}

/**
 * Fills `container` with the summary of a normalized report draft.
 * @param {HTMLElement} container
 * @param {object} options report, picked entries, preview urls and duplicate hit
 */
export function renderSummary(container, { report, entries, previewUrlFor, duplicate }) {
  clear(container);
  const extraNotices = duplicate
    ? [t('summary.duplicateWarning', { reportId: duplicate.reportId, date: formatDate(duplicate.createdAt) })]
    : [];
  renderReportGroups(container, report, { extraNotices });
  renderFiles(container, { entries, previewUrlFor, isTv: report.device.type === 'TV' });
}
