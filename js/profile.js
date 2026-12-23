/**
 * Shop profile: the shop's own data plus the list of contact persons.
 *
 * A shop is not tied to one person. The profile keeps every person who files
 * reports; the form picks one of them, and a new one can be added there too.
 */

import { t } from './i18n.js';
import { byId, clear, createEl, setHidden, setText } from './dom.js';
import { fieldNames, forgetTouched, groupErrors, markTouched, paintErrors, shakeFields, focusFirstInvalid } from './fields.js';
import { StorageError, readProfile, writeProfile } from './storage.js';
import {
  PROFILE_FIELDS,
  formatPhoneNational,
  isProfileComplete,
  normalizeContactPersons,
  normalizeProfile,
  validateProfile,
} from './validation.js';

const PROFILE_FIELD_NAMES = () => fieldNames((name) => name.startsWith('profile.'));

let profile = null;
/** Working copy while the editor is open. */
let editorPersons = [];
let editorOpen = true;
let notifyChange = () => {};
let personCounter = 0;

function createPersonId() {
  personCounter += 1;
  return `person-${Date.now().toString(36)}-${personCounter}`;
}

export const getProfile = () => profile;
export const isEditorOpen = () => editorOpen;
export const isProfileReady = () => isProfileComplete(profile);
export const getContactPersons = () => (profile ? normalizeContactPersons(profile) : []);

/* ------------------------------------------------------------------ *
 * Person rows
 * ------------------------------------------------------------------ */

function createPersonRow(person, canRemove) {
  const row = createEl('li', { className: 'person-row' });

  ['firstName', 'lastName'].forEach((part) => {
    const id = `p-${person.id}-${part}`;
    const wrapper = createEl('div', { className: 'text-field' });
    const input = createEl('input', {
      attrs: {
        type: 'text',
        id,
        placeholder: ' ',
        autocomplete: 'off',
        'aria-required': 'true',
        'data-person': person.id,
        'data-part': part,
      },
    });
    input.value = person[part] ?? '';

    const label = createEl('label', { attrs: { for: id } });
    label.append(
      createEl('span', { text: t(`fields.${part}`) }),
      createEl('span', { className: 'required-mark', text: '*', attrs: { 'aria-hidden': 'true' } }),
    );
    wrapper.append(input, label);
    row.append(wrapper);
  });

  if (canRemove) {
    const name = [person.firstName, person.lastName].filter(Boolean).join(' ');
    const label = t('profile.removePersonLabel', { name: name || t('profile.newPerson') });
    // The glyph carries no language; the accessible name comes from de.json.
    const button = createEl('button', {
      className: 'icon-button',
      text: '\u00d7',
      attrs: { type: 'button', 'aria-label': label, title: label },
    });
    button.addEventListener('click', () => removePerson(person.id));
    row.append(button);
  } else {
    row.append(createEl('span'));
  }

  return row;
}

function renderPersons() {
  const list = byId('profile-persons');
  clear(list);
  editorPersons.forEach((person) => list.append(createPersonRow(person, editorPersons.length > 1)));
}

/** Keeps the working copy in step with what is typed before re-rendering. */
function syncPersonsFromDom() {
  const byIdMap = new Map(editorPersons.map((person) => [person.id, { ...person }]));
  byId('profile-persons').querySelectorAll('input[data-person]').forEach((input) => {
    const person = byIdMap.get(input.dataset.person);
    if (person) person[input.dataset.part] = input.value;
  });
  editorPersons = editorPersons.map((person) => byIdMap.get(person.id) ?? person);
}

function addEmptyPerson() {
  syncPersonsFromDom();
  const person = { id: createPersonId(), firstName: '', lastName: '' };
  editorPersons = [...editorPersons, person];
  renderPersons();
  byId(`p-${person.id}-firstName`)?.focus();
}

function removePerson(personId) {
  syncPersonsFromDom();
  editorPersons = editorPersons.filter((person) => person.id !== personId);
  renderPersons();
}

/* ------------------------------------------------------------------ *
 * Editor
 * ------------------------------------------------------------------ */

function fillEditor(data) {
  PROFILE_FIELDS.forEach((field) => {
    const value = field === 'phone' ? formatPhoneNational(data[field]) : data[field];
    byId(`f-profile-${field}`).value = value ?? '';
  });
  editorPersons = normalizeContactPersons(data);
  if (editorPersons.length === 0) editorPersons = [{ id: createPersonId(), firstName: '', lastName: '' }];
  renderPersons();
}

function collectEditor() {
  syncPersonsFromDom();
  const data = Object.fromEntries(PROFILE_FIELDS.map((field) => [field, byId(`f-profile-${field}`).value]));
  return { ...data, contactPersons: editorPersons };
}

function showStatus(messageKey, variant) {
  const status = byId('page-status');
  status.className = `alert alert--${variant}`;
  setText(status, t(messageKey));
  setHidden(status, false);
}

const hideStatus = () => setHidden(byId('page-status'), true);

function persist(next) {
  try {
    writeProfile(next);
    return true;
  } catch (error) {
    console.error('[profile] cannot store the profile', error);
    showStatus(`errors.${error instanceof StorageError ? error.code : 'storageWriteFailed'}`, 'error');
    return false;
  }
}

function onSubmit(event) {
  event.preventDefault();
  markTouched(PROFILE_FIELD_NAMES());

  const data = collectEditor();
  const grouped = groupErrors(validateProfile(data));
  paintErrors(grouped, PROFILE_FIELD_NAMES());

  if (grouped.size > 0) {
    hideStatus();
    shakeFields([...grouped.keys()]);
    focusFirstInvalid(grouped);
    return;
  }

  const next = normalizeProfile(data);
  if (!persist(next)) return;

  profile = next;
  editorOpen = false;
  fillEditor(profile);
  showStatus('profile.saved', 'success');
  notifyChange();
}

function onSample() {
  PROFILE_FIELDS.forEach((field) => { byId(`f-profile-${field}`).value = t(`sample.${field}`); });
  editorPersons = [{ id: createPersonId(), firstName: t('sample.firstName'), lastName: t('sample.lastName') }];
  renderPersons();
  paintErrors(new Map(), PROFILE_FIELD_NAMES());
  hideStatus();
}

export function toggleEditor() {
  editorOpen = !editorOpen;
  if (editorOpen && profile) fillEditor(profile);
  hideStatus();
  notifyChange();
  if (editorOpen) byId('f-profile-shopName').focus();
}

function onCancel() {
  if (!isProfileReady()) return;
  editorOpen = false;
  fillEditor(profile);
  forgetTouched(PROFILE_FIELD_NAMES());
  paintErrors(new Map(), PROFILE_FIELD_NAMES());
  hideStatus();
  notifyChange();
}

/* ------------------------------------------------------------------ *
 * Adding a person from the report form
 * ------------------------------------------------------------------ */

/**
 * Stores one more contact person and returns it, or null when the profile
 * cannot be written. Names are expected to be checked by the caller.
 */
export function addContactPerson(firstName, lastName) {
  if (!profile) return null;
  const person = { id: createPersonId(), firstName, lastName };
  const next = normalizeProfile({ ...profile, contactPersons: [...getContactPersons(), person] });
  if (!persist(next)) return null;

  profile = next;
  if (editorOpen) fillEditor(profile);
  return person;
}

/* ------------------------------------------------------------------ *
 * Start
 * ------------------------------------------------------------------ */

export function initProfile({ onChange }) {
  notifyChange = onChange;

  const stored = readProfile();
  const complete = isProfileComplete(stored);
  profile = complete ? normalizeProfile(stored) : null;
  editorOpen = !complete;
  fillEditor(profile ?? stored ?? {});

  byId('profile-form').addEventListener('submit', onSubmit);
  byId('profile-sample').addEventListener('click', onSample);
  byId('profile-toggle').addEventListener('click', toggleEditor);
  byId('profile-cancel').addEventListener('click', onCancel);
  byId('profile-person-add').addEventListener('click', addEmptyPerson);

  PROFILE_FIELD_NAMES().forEach((name) => {
    const field = byId(`f-profile-${name.replace('profile.', '')}`);
    if (!field) return;
    const revalidate = () => paintErrors(groupErrors(validateProfile(collectEditor())), PROFILE_FIELD_NAMES());
    field.addEventListener('blur', () => { markTouched([name]); revalidate(); });
    field.addEventListener('input', () => revalidate());
  });
}
