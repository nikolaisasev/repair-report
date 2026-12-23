/**
 * Report form: who files the report, conditional sections, live validation,
 * summary and submission.
 *
 * All rules come from `js/validation.js`, all texts from `js/i18n.js`, the
 * shop profile from `js/profile.js`. The form never decides the warranty
 * status on its own - it shows what `computeWarranty` returns, and the API
 * computes it again on submit.
 */

import { applyTranslations, loadMessages, t } from './i18n.js';
import { appendRow, byId, clear, createEl, createRemovableFileItem, formatDate, setHidden, setText } from './dom.js';
import {
  fieldNames,
  focusFirstInvalid,
  groupErrors,
  indexFields,
  isTouched,
  markTouched,
  paintErrors,
  prefersReducedMotion,
  shakeFields,
} from './fields.js';
import { addContactPerson, getContactPersons, getProfile, initProfile, isEditorOpen, isProfileReady } from './profile.js';
import { createAttachmentEntry, isImageEntry, toAttachmentMeta } from './attachments.js';
import { renderSummary } from './summary.js';
import { checkDuplicate, submitReport } from './api.js';
import {
  ATTACHMENT_FIELDS,
  ATTACHMENT_KINDS,
  REMARK_MAX_LENGTH,
  cleanText,
  computeWarranty,
  formatPhoneNational,
  getTodayIso,
  getWarrantyEndDate,
  isValidDateIso,
  normalizeDraft,
  validateDraft,
} from './validation.js';

const FILE_INPUTS = [
  { kind: ATTACHMENT_KINDS.PROOF_OF_PURCHASE, inputId: 'f-proof', listId: 'list-proof', multiple: false },
  { kind: ATTACHMENT_KINDS.PROBLEM_PHOTO, inputId: 'f-photos', listId: 'list-photos', multiple: true },
  { kind: ATTACHMENT_KINDS.RATING_PLATE, inputId: 'f-plate', listId: 'list-plate', multiple: false },
];

const EMPTY_ATTACHMENTS = Object.freeze({
  [ATTACHMENT_KINDS.PROOF_OF_PURCHASE]: [],
  [ATTACHMENT_KINDS.PROBLEM_PHOTO]: [],
  [ATTACHMENT_KINDS.RATING_PLATE]: [],
});

const reportFieldNames = () => fieldNames((name) => !name.startsWith('profile.'));

/* ------------------------------------------------------------------ *
 * State - always replaced, never mutated
 * ------------------------------------------------------------------ */

let state = Object.freeze({
  attachments: EMPTY_ATTACHMENTS,
  selectedPersonId: '',
  submitting: false,
  view: 'form',
});

function setState(patch) {
  state = Object.freeze({ ...state, ...patch });
}

/** Object URLs for image previews; a browser resource, not application state. */
const previewUrls = new Map();

/* ------------------------------------------------------------------ *
 * Reading the form
 * ------------------------------------------------------------------ */

const inputValue = (id) => byId(id).value;
const inputChecked = (id) => byId(id).checked;
const radioValue = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value ?? null;

function allEntries() {
  return FILE_INPUTS.flatMap((config) => state.attachments[config.kind]);
}

function collectDraft() {
  const location = radioValue('deviceLocation');
  return {
    deviceInShop: location === null ? null : location === 'shop',
    submittedBy: getProfile() ?? {},
    submittedByPersonId: state.selectedPersonId,
    contact: {
      firstName: inputValue('f-contact-firstName'),
      lastName: inputValue('f-contact-lastName'),
      street: inputValue('f-contact-street'),
      houseNumber: inputValue('f-contact-houseNumber'),
      postalCode: inputValue('f-contact-postalCode'),
      city: inputValue('f-contact-city'),
      phone: inputValue('f-contact-phone'),
      email: inputValue('f-contact-email'),
      testEmailDelivered: inputChecked('f-contact-testEmailDelivered'),
    },
    device: {
      type: inputValue('f-device-type'),
      modelNumber: inputValue('f-device-modelNumber'),
      serialNumber: inputValue('f-device-serialNumber'),
      errorCode: inputValue('f-device-errorCode'),
      purchaseDate: inputValue('f-device-purchaseDate'),
      deliveryDate: inputValue('f-device-deliveryDate'),
      isDisplayUnit: inputChecked('f-device-isDisplayUnit'),
      isBStock: inputChecked('f-device-isBStock'),
      installation: radioValue('installation') ?? '',
    },
    warranty: {
      externalDamage: inputChecked('f-device-externalDamage'),
      paidRepairConsent: inputChecked('f-consent'),
    },
    remark: inputValue('f-remark'),
    attachments: toAttachmentMeta(allEntries()),
  };
}

function validateReport({ touch } = {}) {
  if (touch) markTouched([touch]);
  const today = getTodayIso();
  const report = normalizeDraft(collectDraft(), today);
  const errors = validateDraft(report, today);
  const grouped = groupErrors(errors);
  paintErrors(grouped, reportFieldNames());
  return { report, errors, grouped };
}

function showErrorSummary(fieldCount) {
  setText(byId('error-summary-count'), fieldCount === 1
    ? t('form.errorSummaryOne')
    : t('form.errorSummaryMany', { count: fieldCount }));
  setHidden(byId('error-summary'), false);
}

const hideErrorSummary = () => setHidden(byId('error-summary'), true);

/* ------------------------------------------------------------------ *
 * Who files the report
 * ------------------------------------------------------------------ */

const personName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(' ');
const squash = (value) => cleanText(value).replace(/\s+/g, ' ');

function selectedPerson() {
  return getContactPersons().find((person) => person.id === state.selectedPersonId) ?? null;
}

/** Fills the suggestion list and writes the chosen name back into the field. */
function renderReporterOptions() {
  const people = getContactPersons();
  const options = byId('reporter-options');
  clear(options);
  people.forEach((person) => {
    options.append(createEl('option', { attrs: { value: personName(person) } }));
  });

  // One person in the shop needs no choice; several always do.
  if (state.selectedPersonId === '' && people.length === 1) {
    setState({ selectedPersonId: people[0].id });
  }

  const current = selectedPerson();
  byId('f-reporter').value = current ? personName(current) : '';
}

function findPersonByName(value) {
  const wanted = squash(value).toLowerCase();
  if (wanted === '') return null;
  return getContactPersons().find((person) => personName(person).toLowerCase() === wanted) ?? null;
}

/** Splits "Anna Maria Schmidt" into the first name and the rest. */
function splitName(value) {
  const parts = squash(value).split(' ');
  if (parts.length < 2) return null;
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function showPageStatus(text, variant = 'success') {
  const status = byId('page-status');
  status.className = `alert alert--${variant}`;
  setText(status, text);
  setHidden(status, false);
}

/**
 * Resolves what was typed into a stored contact person.
 * With `create`, an unknown but complete name is added to the shop profile.
 */
function resolveReporter({ create = false } = {}) {
  const typed = inputValue('f-reporter');
  const known = findPersonByName(typed);

  if (known) {
    setState({ selectedPersonId: known.id });
    return known;
  }

  setState({ selectedPersonId: '' });
  if (!create) return null;

  const name = splitName(typed);
  if (!name) return null;

  const person = addContactPerson(name.firstName, name.lastName);
  if (!person) {
    showPageStatus(t('errors.storageWriteFailed'), 'error');
    return null;
  }

  setState({ selectedPersonId: person.id });
  renderReporterOptions();
  showPageStatus(t('reporter.added', { name: personName(person) }));
  return person;
}

function onReporterCommit() {
  resolveReporter({ create: true });
  renderShopContact();
  validateReport({ touch: 'submittedByPerson' });
}

/* ------------------------------------------------------------------ *
 * Derived interface state
 * ------------------------------------------------------------------ */

function applyWarrantyDependentFields(status) {
  const isOutOfWarranty = status === 'OOW';
  const isInWarranty = status === 'IW';

  setHidden(byId('field-consent'), !isOutOfWarranty);
  // The consent only exists while the status is OOW, so it is reset here too.
  if (!isOutOfWarranty) byId('f-consent').checked = false;

  setHidden(byId('proof-required-mark'), !isInWarranty);
  setText(byId('h-proof-status'), status === null
    ? ''
    : t(isInWarranty ? 'files.proofOfPurchaseRequiredHint' : 'files.proofOfPurchaseOptionalHint'));
}

function updateWarrantyBox() {
  const purchaseDate = inputValue('f-device-purchaseDate');
  const box = byId('warranty-box');
  const warranty = computeWarranty({
    purchaseDate,
    externalDamage: inputChecked('f-device-externalDamage'),
    today: getTodayIso(),
  });

  if (!warranty.isDetermined) {
    box.className = 'warranty-box';
    setText(byId('warranty-status'), t('warranty.statusUnknown'));
    setText(byId('warranty-detail'), '');
    setHidden(byId('warranty-reason'), true);
    applyWarrantyDependentFields(null);
    return;
  }

  box.className = `warranty-box warranty-box--${warranty.status.toLowerCase()}`;
  setText(byId('warranty-status'), t(`warranty.status.${warranty.status}`));
  setText(byId('warranty-detail'), isValidDateIso(purchaseDate)
    ? t(
      warranty.statusByDate === 'IW' ? 'warranty.untilDate' : 'warranty.sinceDate',
      { date: formatDate(getWarrantyEndDate(purchaseDate)) },
    )
    : '');
  setText(byId('warranty-reason'), t('warranty.externalDamageReason'));
  setHidden(byId('warranty-reason'), !warranty.externalDamage);
  applyWarrantyDependentFields(warranty.status);
}

function updateDeviceTypeFields() {
  const isTv = inputValue('f-device-type') === 'TV';
  setHidden(byId('field-errorCode'), isTv);
  setHidden(byId('h-photos-tv'), !isTv);
  setText(byId('installation-builtin-label'), t(
    isTv ? 'device.installations.BUILT_IN_TV' : 'device.installations.BUILT_IN',
  ));
}

function renderShopContact() {
  const list = byId('contact-shop-data');
  clear(list);
  const profile = getProfile();
  if (!profile) return;

  appendRow(list, t('profile.contactPerson'), personName(selectedPerson()) || t('common.notSpecified'));
  appendRow(list, t('profile.address'), `${profile.street} ${profile.houseNumber}, ${profile.postalCode} ${profile.city}`);
  appendRow(list, t('fields.phone'), formatPhoneNational(profile.phone));
  appendRow(list, t('fields.email'), profile.email);
}

function updateLocationFields() {
  const location = radioValue('deviceLocation');
  const isShop = location === 'shop';
  setHidden(byId('contact-customer'), location === null || isShop);
  setHidden(byId('contact-shop'), !isShop);
  if (isShop) renderShopContact();
}

function updateCounter() {
  setText(byId('c-remark'), t('device.remarkCounter', {
    count: inputValue('f-remark').length,
    max: REMARK_MAX_LENGTH,
  }));
}

function updateDerived() {
  updateDeviceTypeFields();
  updateWarrantyBox();
  updateLocationFields();
}

/* ------------------------------------------------------------------ *
 * Attachments
 * ------------------------------------------------------------------ */

function previewUrlFor(entry) {
  if (!isImageEntry(entry)) return null;
  if (!previewUrls.has(entry.id)) previewUrls.set(entry.id, URL.createObjectURL(entry.file));
  return previewUrls.get(entry.id);
}

function releaseEntries(entries) {
  entries.forEach((entry) => {
    const url = previewUrls.get(entry.id);
    if (!url) return;
    URL.revokeObjectURL(url);
    previewUrls.delete(entry.id);
  });
}

function renderFileList(config) {
  const list = byId(config.listId);
  clear(list);
  state.attachments[config.kind].forEach((entry) => {
    list.append(createRemovableFileItem(entry, previewUrlFor(entry), (id) => removeEntry(config, id)));
  });
}

function setAttachments(kind, entries) {
  setState({ attachments: { ...state.attachments, [kind]: entries } });
}

function onFilesPicked(config) {
  const input = byId(config.inputId);
  const picked = Array.from(input.files).map((file) => createAttachmentEntry(file, config.kind));
  input.value = '';
  if (picked.length === 0) return;

  const current = state.attachments[config.kind];
  if (config.multiple) {
    setAttachments(config.kind, [...current, ...picked]);
  } else {
    releaseEntries(current);
    setAttachments(config.kind, picked.slice(-1));
  }

  renderFileList(config);
  validateReport({ touch: ATTACHMENT_FIELDS[config.kind] });
}

function removeEntry(config, id) {
  const current = state.attachments[config.kind];
  releaseEntries(current.filter((entry) => entry.id === id));
  setAttachments(config.kind, current.filter((entry) => entry.id !== id));
  renderFileList(config);
  validateReport({ touch: ATTACHMENT_FIELDS[config.kind] });
}

/* ------------------------------------------------------------------ *
 * Views
 * ------------------------------------------------------------------ */

function showView(view) {
  setState({ view });
  const hasProfile = isProfileReady();
  const onForm = view === 'form';

  setHidden(byId('report-form'), !onForm || !hasProfile);
  setHidden(byId('summary-view'), view !== 'summary');
  setHidden(byId('success-view'), view !== 'success');
  setHidden(byId('profile-card'), !onForm || (hasProfile && !isEditorOpen()));
  setHidden(byId('profile-required'), hasProfile);
  setHidden(byId('profile-cancel'), !hasProfile);
}

function renderHeaderShop() {
  const shopName = getProfile()?.shopName ?? '';
  setText(byId('header-shop'), shopName);
  setHidden(byId('header-shop'), shopName === '');
}

/** Called by the profile module whenever the profile was saved or toggled. */
function onProfileChange() {
  renderHeaderShop();
  renderReporterOptions();
  renderShopContact();
  showView('form');
}

async function openSummary(report) {
  const { duplicate } = await checkDuplicate(report.device.serialNumber);
  renderSummary(byId('summary-content'), {
    report,
    entries: allEntries(),
    previewUrlFor,
    duplicate,
  });
  setHidden(byId('summary-error'), true);
  showView('summary');
  byId('summary-view').focus();
}

function resetForm() {
  byId('report-form').reset();
  Object.values(state.attachments).forEach(releaseEntries);
  setState({ attachments: EMPTY_ATTACHMENTS });
  FILE_INPUTS.forEach(renderFileList);
  paintErrors(new Map(), reportFieldNames());
  hideErrorSummary();
  renderReporterOptions();
  updateDerived();
  updateCounter();
  showView('form');
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/* ------------------------------------------------------------------ *
 * Submission
 * ------------------------------------------------------------------ */

function onReportSubmit(event) {
  event.preventDefault();
  markTouched(reportFieldNames());
  const { report, grouped } = validateReport();

  if (grouped.size > 0) {
    showErrorSummary(grouped.size);
    shakeFields([...grouped.keys()]);
    focusFirstInvalid(grouped);
    return;
  }

  hideErrorSummary();
  openSummary(report);
}

function showValidationFallback(errors) {
  const grouped = groupErrors(errors);
  markTouched(reportFieldNames());
  paintErrors(grouped, reportFieldNames());
  showView('form');
  setText(byId('error-summary-count'), t('summary.validationError'));
  setHidden(byId('error-summary'), false);
  focusFirstInvalid(grouped);
}

async function onSave() {
  if (state.submitting) return;

  const button = byId('summary-save');
  setState({ submitting: true });
  button.disabled = true;
  setText(button, t('summary.saving'));
  setHidden(byId('summary-error'), true);

  const result = await submitReport(collectDraft(), allEntries());

  setState({ submitting: false });
  button.disabled = false;
  setText(button, t('summary.save'));

  if (result.status === 201) {
    setText(byId('success-report-id'), result.reportId);
    setText(byId('success-copy-status'), '');
    showView('success');
    byId('success-view').focus();
    return;
  }

  if (result.status === 422) {
    showValidationFallback(result.errors);
    return;
  }

  setText(byId('summary-error'), `${t('summary.submitError')} ${t(`errors.${result.error ?? 'serverError'}`)}`);
  setHidden(byId('summary-error'), false);
}

async function onCopyReportId() {
  const reportId = byId('success-report-id').textContent;
  try {
    await navigator.clipboard.writeText(reportId);
    setText(byId('success-copy-status'), t('success.copied'));
  } catch (error) {
    console.error('[form] clipboard failed', error);
    setText(byId('success-copy-status'), t('success.copyFailed'));
  }
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */

function wireFieldValidation() {
  reportFieldNames().forEach((name) => {
    const wrapper = document.querySelector(`[data-field="${name}"]`);
    if (!wrapper) return;
    wrapper.querySelectorAll('input, select, textarea').forEach((control) => {
      if (control.type === 'file' || control.dataset.manual === 'true') return;
      control.addEventListener('blur', () => validateReport({ touch: name }));
      control.addEventListener('change', () => validateReport({ touch: name }));
      control.addEventListener('input', () => {
        if (isTouched(name)) validateReport();
      });
    });
  });
}

function wireEvents() {
  byId('report-form').addEventListener('submit', onReportSubmit);

  const reporter = byId('f-reporter');
  reporter.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    // Enter takes the typed person over instead of submitting the form.
    event.preventDefault();
    onReporterCommit();
  });
  reporter.addEventListener('blur', onReporterCommit);
  reporter.addEventListener('input', () => {
    resolveReporter();
    if (isTouched('submittedByPerson')) validateReport();
  });

  byId('summary-back').addEventListener('click', () => {
    showView('form');
    byId('submit-button').focus();
  });
  byId('summary-save').addEventListener('click', onSave);
  byId('success-copy').addEventListener('click', onCopyReportId);
  byId('success-new').addEventListener('click', resetForm);

  document.querySelectorAll('input[name="deviceLocation"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      updateLocationFields();
      validateReport({ touch: 'deviceLocation' });
    });
  });

  byId('f-device-type').addEventListener('change', updateDeviceTypeFields);
  byId('f-device-purchaseDate').addEventListener('change', updateWarrantyBox);
  byId('f-device-purchaseDate').addEventListener('input', updateWarrantyBox);
  byId('f-device-externalDamage').addEventListener('change', updateWarrantyBox);
  byId('f-remark').addEventListener('input', updateCounter);

  // Changing the test e-mail flag changes what counts as a valid phone number.
  byId('f-contact-testEmailDelivered').addEventListener('change', () => {
    validateReport({ touch: 'contact.phone' });
  });

  FILE_INPUTS.forEach((config) => {
    byId(config.inputId).addEventListener('change', () => onFilesPicked(config));
  });
}

function setDateLimits() {
  const today = getTodayIso();
  ['f-device-purchaseDate', 'f-device-deliveryDate'].forEach((id) => {
    byId(id).max = today;
  });
}

/* ------------------------------------------------------------------ *
 * Start
 * ------------------------------------------------------------------ */

async function bootstrap() {
  try {
    await loadMessages();
  } catch (error) {
    console.error('[form] cannot load texts', error);
    setHidden(byId('boot-error'), false);
    return;
  }

  applyTranslations();
  document.title = `${t('app.name')} – ${t('app.formTitle')}`;
  indexFields();
  setDateLimits();
  initProfile({ onChange: onProfileChange });
  wireFieldValidation();
  wireEvents();

  renderHeaderShop();
  renderReporterOptions();
  renderShopContact();
  updateDerived();
  updateCounter();
  showView('form');
}

bootstrap();
