/**
 * Pure validation rules for RepairReport.
 *
 * This module must stay free of DOM access, network access and i18n texts:
 * every function returns error codes, the texts live in `locales/*.json`.
 * It is used twice per report - once by the form and once again by the
 * simulated API, which never trusts the form.
 */

/* ------------------------------------------------------------------ *
 * Constants
 * ------------------------------------------------------------------ */

export const SCHEMA_VERSION = 1;

export const DEVICE_TYPES = ['WASHING_MACHINE', 'REFRIGERATOR', 'TV'];
export const INSTALLATION_TYPES = ['FREESTANDING', 'BUILT_IN'];
export const CONTACT_TYPES = { CUSTOMER: 'CUSTOMER', SHOP: 'SHOP' };
export const PHONE_TYPES = { MOBILE: 'MOBILE', LANDLINE: 'LANDLINE' };

export const ATTACHMENT_KINDS = {
  PROOF_OF_PURCHASE: 'PROOF_OF_PURCHASE',
  PROBLEM_PHOTO: 'PROBLEM_PHOTO',
  RATING_PLATE: 'RATING_PLATE',
};

/** Form field each attachment kind reports its errors on. */
export const ATTACHMENT_FIELDS = {
  PROOF_OF_PURCHASE: 'attachments.proofOfPurchase',
  PROBLEM_PHOTO: 'attachments.problemPhotos',
  RATING_PLATE: 'attachments.ratingPlate',
};

export const NOTICES = {
  TEST_EMAIL_NOT_VERIFIED: 'TEST_EMAIL_NOT_VERIFIED',
  OOW_EXTERNAL_DAMAGE: 'OOW_EXTERNAL_DAMAGE',
  POSSIBLE_DUPLICATE_SERIAL: 'POSSIBLE_DUPLICATE_SERIAL',
};

export const WARRANTY_YEARS = 2;
export const REMARK_MAX_LENGTH = 500;
export const MAX_PROBLEM_FILES = 5;
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const DUPLICATE_WINDOW_DAYS = 14;
export const MODEL_NUMBER_MIN = 3;
export const MODEL_NUMBER_MAX = 30;
export const ERROR_CODE_MAX = 3;
export const DEFAULT_COUNTRY = 'DE';

export const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'];
export const PDF_MIME_TYPE = 'application/pdf';

/** Device types that may carry an error code. For TV the field is hidden. */
export const DEVICE_TYPES_WITH_ERROR_CODE = ['WASHING_MACHINE', 'REFRIGERATOR'];

const MOBILE_PATTERN = /^\+491[567]\d{8,9}$/;
const LANDLINE_PATTERN = /^\+49[2-9]\d{5,12}$/;
const POSTAL_CODE_PATTERN = /^(?!00)\d{5}$/;
const SERIAL_NUMBER_PATTERN = /^\d{3}[A-Z0-9]{4,9}$/;
const MODEL_NUMBER_PATTERN = /^[A-Z0-9./-]+$/;
const ERROR_CODE_PATTERN = /^[A-Z0-9]{1,3}$/;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

/** Trims a value and coerces null/undefined/numbers into a string. */
export function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

const isImage = (mimeType) => IMAGE_MIME_TYPES.includes(mimeType);
const isPdf = (mimeType) => mimeType === PDF_MIME_TYPE;
const error = (field, code, params) => (params ? { field, code, params } : { field, code });

/* ------------------------------------------------------------------ *
 * Phone numbers
 * ------------------------------------------------------------------ */

/**
 * Brings any common German notation into the canonical `+49...` form.
 * Accepts `0...`, `+49...`, `0049...`, `+49 (0)...` with spaces, dashes,
 * parentheses, dots and slashes. Returns '' for empty input.
 */
export function normalizePhone(value) {
  const compact = cleanText(value).replace(/[\s./()\u2010-\u2015-]/g, '');
  if (compact === '') return '';

  let digits = compact;
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  else if (digits.startsWith('0')) digits = `+49${digits.slice(1)}`;
  else if (!digits.startsWith('+')) digits = `+49${digits}`;

  // "+49 (0)30 ..." collapses to "+49030..." - drop the trunk prefix zero.
  if (digits.startsWith('+490')) digits = `+49${digits.slice(4)}`;

  return digits;
}

/** Returns 'MOBILE', 'LANDLINE' or null for an already normalized number. */
export function classifyPhone(normalizedPhone) {
  if (MOBILE_PATTERN.test(normalizedPhone)) return PHONE_TYPES.MOBILE;
  if (LANDLINE_PATTERN.test(normalizedPhone)) return PHONE_TYPES.LANDLINE;
  return null;
}

/**
 * Display form for counter staff: `+4915112345678` -> `0151 12345678`.
 * Storage always keeps the canonical `+49...` value.
 */
export function formatPhoneNational(normalizedPhone) {
  const value = cleanText(normalizedPhone);
  if (!value.startsWith('+49')) return value;
  const national = `0${value.slice(3)}`;
  const type = classifyPhone(value);
  if (type === PHONE_TYPES.MOBILE) return `${national.slice(0, 4)} ${national.slice(4)}`;
  return national;
}

/* ------------------------------------------------------------------ *
 * Dates and warranty
 * ------------------------------------------------------------------ */

/** Local calendar date of `date` as `YYYY-MM-DD` (never UTC). */
export function getTodayIso(date = new Date()) {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDateIso(value) {
  if (!ISO_DATE_PATTERN.test(cleanText(value))) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

/** Days in a 1-based month, computed in local time. */
function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/**
 * Adds whole years to a calendar date and clamps to the last day of the
 * month, so 29.02. + 2 years becomes 28.02.
 */
export function addYearsClamped(isoDate, years) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const targetYear = year + years;
  const targetDay = Math.min(day, daysInMonth(targetYear, month));
  return `${String(targetYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/** Whole calendar days between two ISO dates (later minus earlier). */
export function diffInDays(fromIso, toIso) {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / msPerDay);
}

/** Last day that is still covered by the statutory two year period. */
export function getWarrantyEndDate(purchaseDate) {
  return addYearsClamped(purchaseDate, WARRANTY_YEARS);
}

/**
 * Two step warranty decision.
 * Step 1 looks at the purchase date only, step 2 forces OOW when the damage
 * was caused externally. Delivery date, B-stock and display unit never matter.
 */
export function computeWarranty({ purchaseDate, externalDamage = false, today }) {
  const hasUsableDate = isValidDateIso(purchaseDate) && isValidDateIso(today);
  const statusByDate = hasUsableDate && purchaseDate <= today && today <= getWarrantyEndDate(purchaseDate)
    ? 'IW'
    : 'OOW';
  return {
    status: externalDamage ? 'OOW' : statusByDate,
    statusByDate,
    externalDamage: Boolean(externalDamage),
    // Without a purchase date the status says nothing - unless external damage
    // already forces OOW on its own.
    isDetermined: hasUsableDate || Boolean(externalDamage),
  };
}

/* ------------------------------------------------------------------ *
 * Single field rules
 * ------------------------------------------------------------------ */

export function validatePostalCode(value) {
  const text = cleanText(value);
  if (text === '') return 'postalCodeRequired';
  return POSTAL_CODE_PATTERN.test(text) ? null : 'postalCodeInvalid';
}

export function validateEmail(value) {
  const text = cleanText(value);
  if (text === '') return 'emailRequired';
  if (text.length > 254) return 'emailInvalid';
  return EMAIL_PATTERN.test(text) ? null : 'emailInvalid';
}

export function validateRequiredText(value, requiredCode) {
  return cleanText(value) === '' ? requiredCode : null;
}

/**
 * Customer and shop phone numbers share the format rules. The landline
 * restriction only applies to a customer number, see `isCustomer`.
 */
export function validatePhone(value, { testEmailDelivered = false, isCustomer = false } = {}) {
  const text = cleanText(value);
  if (text === '') return 'phoneRequired';

  const normalized = normalizePhone(text);
  const type = classifyPhone(normalized);
  if (type === null) return 'phoneInvalid';
  if (isCustomer && type === PHONE_TYPES.LANDLINE && !testEmailDelivered) {
    return 'phoneLandlineNotAllowed';
  }
  return null;
}

export function normalizeModelNumber(value) {
  return cleanText(value).toUpperCase();
}

export function validateModelNumber(value) {
  const text = normalizeModelNumber(value);
  if (text === '') return 'modelNumberRequired';
  if (text.length < MODEL_NUMBER_MIN || text.length > MODEL_NUMBER_MAX) return 'modelNumberInvalid';
  return MODEL_NUMBER_PATTERN.test(text) ? null : 'modelNumberInvalid';
}

export function normalizeSerialNumber(value) {
  return cleanText(value).toUpperCase();
}

export function validateSerialNumber(value) {
  const text = normalizeSerialNumber(value);
  if (text === '') return 'serialNumberRequired';
  return SERIAL_NUMBER_PATTERN.test(text) ? null : 'serialNumberInvalid';
}

export function normalizeErrorCode(value) {
  return cleanText(value).toUpperCase();
}

/** The error code is optional, but it is never kept for a TV. */
export function validateErrorCode(value, deviceType) {
  const text = normalizeErrorCode(value);
  if (text === '') return null;
  if (!DEVICE_TYPES_WITH_ERROR_CODE.includes(deviceType)) return null;
  if (text.length > ERROR_CODE_MAX) return 'errorCodeInvalid';
  return ERROR_CODE_PATTERN.test(text) ? null : 'errorCodeInvalid';
}

export function validatePurchaseDate(value, today) {
  const text = cleanText(value);
  if (text === '') return 'purchaseDateRequired';
  if (!isValidDateIso(text)) return 'purchaseDateInvalid';
  return text > today ? 'purchaseDateFuture' : null;
}

export function validateDeliveryDate(value, purchaseDate, today) {
  const text = cleanText(value);
  if (text === '') return null;
  if (!isValidDateIso(text)) return 'deliveryDateInvalid';
  if (text > today) return 'deliveryDateFuture';
  if (isValidDateIso(purchaseDate) && text < purchaseDate) return 'deliveryDateBeforePurchase';
  return null;
}

export function validateRemark(value) {
  const text = cleanText(value);
  if (text === '') return 'remarkRequired';
  return text.length > REMARK_MAX_LENGTH ? 'remarkTooLong' : null;
}

/* ------------------------------------------------------------------ *
 * Attachments
 * ------------------------------------------------------------------ */

/** Format, size and emptiness check for one picked file. */
export function validateFile({ mimeType, size }) {
  if (!ALLOWED_MIME_TYPES.includes(mimeType)) return 'fileType';
  if (!Number.isFinite(size) || size <= 0) return 'fileEmpty';
  return size > MAX_FILE_SIZE_BYTES ? 'fileTooLarge' : null;
}

const byKind = (attachments, kind) => attachments.filter((item) => item.kind === kind);

function validateProofOfPurchase(files, warrantyStatus) {
  if (files.length === 0) {
    return warrantyStatus === 'IW' ? 'proofOfPurchaseRequired' : null;
  }
  if (files.length > 1) return 'proofOfPurchaseTooMany';
  return ALLOWED_MIME_TYPES.includes(files[0].mimeType) ? null : 'proofOfPurchaseType';
}

/** Up to five files in total; PDF and images may be mixed. */
function validateProblemFiles(files) {
  if (files.length === 0) return 'problemPhotosRequired';
  if (files.some((file) => !isPdf(file.mimeType) && !isImage(file.mimeType))) return 'problemPhotosType';
  return files.length > MAX_PROBLEM_FILES ? 'problemPhotosTooMany' : null;
}

function validateRatingPlate(files) {
  if (files.length === 0) return null;
  if (files.length > 1) return 'ratingPlateTooMany';
  return isImage(files[0].mimeType) ? null : 'ratingPlateType';
}

/**
 * Checks all attachment groups of a report.
 * Returns a list of `{ field, code }` entries in form order.
 */
export function validateAttachments(attachments = [], warrantyStatus) {
  const list = Array.isArray(attachments) ? attachments : [];
  const errors = [];

  list.forEach((file) => {
    const code = validateFile(file);
    if (code) {
      const field = ATTACHMENT_FIELDS[file.kind] ?? ATTACHMENT_FIELDS.PROBLEM_PHOTO;
      errors.push(error(field, code, { name: file.name }));
    }
  });

  const proof = validateProofOfPurchase(byKind(list, ATTACHMENT_KINDS.PROOF_OF_PURCHASE), warrantyStatus);
  if (proof) errors.push(error('attachments.proofOfPurchase', proof));

  const problem = validateProblemFiles(byKind(list, ATTACHMENT_KINDS.PROBLEM_PHOTO));
  if (problem) errors.push(error('attachments.problemPhotos', problem));

  const plate = validateRatingPlate(byKind(list, ATTACHMENT_KINDS.RATING_PLATE));
  if (plate) errors.push(error('attachments.ratingPlate', plate));

  return errors;
}

/* ------------------------------------------------------------------ *
 * Shop profile
 * ------------------------------------------------------------------ */

export const PROFILE_FIELDS = [
  'shopName', 'street', 'houseNumber', 'postalCode', 'city', 'phone', 'email',
];

export const CONTACT_PERSON_FIELDS = ['firstName', 'lastName'];

/**
 * A shop has a list of contact persons; the one who files a report is chosen
 * in the form. Profiles written by an earlier version carry a single person in
 * the top level fields and are migrated here.
 */
export function normalizeContactPersons(profile = {}) {
  const stored = Array.isArray(profile.contactPersons) ? profile.contactPersons : [];
  const people = stored.map((person, index) => ({
    id: cleanText(person?.id) || `person-${index + 1}`,
    firstName: cleanText(person?.firstName),
    lastName: cleanText(person?.lastName),
  }));

  if (people.length > 0) return people;

  const legacy = { firstName: cleanText(profile.firstName), lastName: cleanText(profile.lastName) };
  return legacy.firstName === '' && legacy.lastName === ''
    ? []
    : [{ id: 'person-1', ...legacy }];
}

/** Trims every profile field and normalizes the phone number. */
export function normalizeProfile(profile = {}) {
  const normalized = {};
  PROFILE_FIELDS.forEach((field) => { normalized[field] = cleanText(profile[field]); });
  normalized.phone = normalizePhone(normalized.phone);
  normalized.contactPersons = normalizeContactPersons(profile);
  return normalized;
}

export function isCompletePerson(person) {
  return cleanText(person?.firstName) !== '' && cleanText(person?.lastName) !== '';
}

/**
 * The chosen person. Without a choice only an unambiguous list decides, so a
 * missing or unknown id is never silently replaced by somebody else.
 */
export function findContactPerson(profile, personId) {
  const people = normalizeContactPersons(profile);
  const wanted = cleanText(personId);
  if (wanted !== '') return people.find((person) => person.id === wanted) ?? null;
  return people.length === 1 ? people[0] : null;
}

/** A shop may use any German number, mobile or landline. */
export function validateProfile(profile = {}) {
  const data = normalizeProfile(profile);
  const errors = [];
  const required = {
    shopName: 'shopNameRequired',
    street: 'streetRequired',
    houseNumber: 'houseNumberRequired',
    city: 'cityRequired',
  };

  Object.entries(required).forEach(([field, code]) => {
    const result = validateRequiredText(data[field], code);
    if (result) errors.push(error(`profile.${field}`, result));
  });

  const postalCode = validatePostalCode(data.postalCode);
  if (postalCode) errors.push(error('profile.postalCode', postalCode));

  const phone = validatePhone(data.phone, { isCustomer: false });
  if (phone) errors.push(error('profile.phone', phone));

  const email = validateEmail(data.email);
  if (email) errors.push(error('profile.email', email));

  if (data.contactPersons.length === 0) {
    errors.push(error('profile.contactPersons', 'contactPersonRequired'));
  } else if (!data.contactPersons.every(isCompletePerson)) {
    errors.push(error('profile.contactPersons', 'contactPersonIncomplete'));
  }

  return errors;
}

export function isProfileComplete(profile) {
  return Boolean(profile) && validateProfile(profile).length === 0;
}

/* ------------------------------------------------------------------ *
 * Draft normalization
 * ------------------------------------------------------------------ */

/**
 * The sender of a report: the shop plus the contact person who filed it.
 * Key order follows the documented schema.
 */
function normalizeSubmittedBy(profile, personId) {
  const data = normalizeProfile(profile);
  const person = findContactPerson(data, personId) ?? { firstName: '', lastName: '' };
  return {
    shopName: data.shopName,
    firstName: person.firstName,
    lastName: person.lastName,
    street: data.street,
    houseNumber: data.houseNumber,
    postalCode: data.postalCode,
    city: data.city,
    phone: data.phone,
    email: data.email,
  };
}

/** When the device is in the shop, the sender's data is the contact data. */
function contactFromSubmittedBy(submittedBy) {
  return {
    type: CONTACT_TYPES.SHOP,
    firstName: submittedBy.firstName,
    lastName: submittedBy.lastName,
    street: submittedBy.street,
    houseNumber: submittedBy.houseNumber,
    postalCode: submittedBy.postalCode,
    city: submittedBy.city,
    country: DEFAULT_COUNTRY,
    phone: submittedBy.phone,
    phoneType: classifyPhone(submittedBy.phone),
    email: submittedBy.email,
    testEmailDelivered: null,
  };
}

function normalizeCustomerContact(contact = {}) {
  const phone = normalizePhone(contact.phone);
  return {
    type: CONTACT_TYPES.CUSTOMER,
    firstName: cleanText(contact.firstName),
    lastName: cleanText(contact.lastName),
    street: cleanText(contact.street),
    houseNumber: cleanText(contact.houseNumber),
    postalCode: cleanText(contact.postalCode),
    city: cleanText(contact.city),
    country: DEFAULT_COUNTRY,
    phone,
    phoneType: classifyPhone(phone),
    email: cleanText(contact.email),
    testEmailDelivered: Boolean(contact.testEmailDelivered),
  };
}

function normalizeDevice(device = {}) {
  const type = DEVICE_TYPES.includes(device.type) ? device.type : '';
  const errorCode = normalizeErrorCode(device.errorCode);
  const keepsErrorCode = DEVICE_TYPES_WITH_ERROR_CODE.includes(type) && errorCode !== '';
  const deliveryDate = cleanText(device.deliveryDate);

  return {
    type,
    modelNumber: normalizeModelNumber(device.modelNumber),
    serialNumber: normalizeSerialNumber(device.serialNumber),
    errorCode: keepsErrorCode ? errorCode : null,
    purchaseDate: cleanText(device.purchaseDate),
    deliveryDate: deliveryDate === '' ? null : deliveryDate,
    isDisplayUnit: Boolean(device.isDisplayUnit),
    isBStock: Boolean(device.isBStock),
    installation: INSTALLATION_TYPES.includes(device.installation) ? device.installation : '',
  };
}

function buildNotices(contact, warranty) {
  const notices = [];
  if (contact.type === CONTACT_TYPES.CUSTOMER && contact.testEmailDelivered !== true) {
    notices.push(NOTICES.TEST_EMAIL_NOT_VERIFIED);
  }
  if (warranty.externalDamage) notices.push(NOTICES.OOW_EXTERNAL_DAMAGE);
  return notices;
}

/**
 * Turns raw form state into the report payload.
 *
 * Hidden fields are dropped here, not in the UI: customer data is replaced by
 * the shop profile when the device is in the shop, the error code is removed
 * for a TV and the paid repair consent is removed as soon as the final status
 * is IW. The warranty status is always recomputed from the purchase date.
 * Returns a new object, the input is never mutated.
 */
export function normalizeDraft(draft = {}, today = getTodayIso()) {
  const deviceInShop = draft.deviceInShop === true;
  const hasLocation = draft.deviceInShop === true || draft.deviceInShop === false;
  const submittedBy = normalizeSubmittedBy(draft.submittedBy, draft.submittedByPersonId);
  const contact = deviceInShop
    ? contactFromSubmittedBy(submittedBy)
    : normalizeCustomerContact(draft.contact);

  const device = normalizeDevice(draft.device);
  const externalDamage = Boolean(draft.warranty?.externalDamage);
  const warrantyState = computeWarranty({ purchaseDate: device.purchaseDate, externalDamage, today });
  const consentGiven = draft.warranty?.paidRepairConsent === true;

  const attachments = (Array.isArray(draft.attachments) ? draft.attachments : []).map((file) => ({
    id: cleanText(file.id),
    kind: file.kind,
    name: cleanText(file.name),
    mimeType: cleanText(file.mimeType),
    size: Number(file.size) || 0,
  }));

  return {
    schemaVersion: SCHEMA_VERSION,
    deviceInShop: hasLocation ? deviceInShop : null,
    submittedBy,
    contact,
    device,
    warranty: {
      status: warrantyState.status,
      statusByDate: warrantyState.statusByDate,
      externalDamage,
      // The consent only exists while the final status is a decided OOW.
      paidRepairConsent: warrantyState.status === 'OOW' && warrantyState.isDetermined ? consentGiven : null,
    },
    remark: cleanText(draft.remark),
    attachments,
    notices: buildNotices(contact, warrantyState),
  };
}

/* ------------------------------------------------------------------ *
 * Full report validation
 * ------------------------------------------------------------------ */

const CONTACT_REQUIRED_FIELDS = {
  firstName: 'firstNameRequired',
  lastName: 'lastNameRequired',
  street: 'streetRequired',
  houseNumber: 'houseNumberRequired',
  city: 'cityRequired',
};

function validateContact(contact) {
  const errors = [];
  if (contact.type !== CONTACT_TYPES.CUSTOMER) return errors;

  ['firstName', 'lastName', 'street', 'houseNumber'].forEach((field) => {
    const code = validateRequiredText(contact[field], CONTACT_REQUIRED_FIELDS[field]);
    if (code) errors.push(error(`contact.${field}`, code));
  });

  const postalCode = validatePostalCode(contact.postalCode);
  if (postalCode) errors.push(error('contact.postalCode', postalCode));

  const city = validateRequiredText(contact.city, CONTACT_REQUIRED_FIELDS.city);
  if (city) errors.push(error('contact.city', city));

  const phone = validatePhone(contact.phone, {
    testEmailDelivered: contact.testEmailDelivered === true,
    isCustomer: true,
  });
  if (phone) errors.push(error('contact.phone', phone));

  const email = validateEmail(contact.email);
  if (email) errors.push(error('contact.email', email));

  return errors;
}

function validateDevice(device, today) {
  const errors = [];

  if (!DEVICE_TYPES.includes(device.type)) errors.push(error('device.type', 'deviceTypeRequired'));

  const modelNumber = validateModelNumber(device.modelNumber);
  if (modelNumber) errors.push(error('device.modelNumber', modelNumber));

  const serialNumber = validateSerialNumber(device.serialNumber);
  if (serialNumber) errors.push(error('device.serialNumber', serialNumber));

  const errorCode = validateErrorCode(device.errorCode, device.type);
  if (errorCode) errors.push(error('device.errorCode', errorCode));

  const purchaseDate = validatePurchaseDate(device.purchaseDate, today);
  if (purchaseDate) errors.push(error('device.purchaseDate', purchaseDate));

  const deliveryDate = validateDeliveryDate(device.deliveryDate, device.purchaseDate, today);
  if (deliveryDate) errors.push(error('device.deliveryDate', deliveryDate));

  if (!INSTALLATION_TYPES.includes(device.installation)) {
    errors.push(error('device.installation', 'installationRequired'));
  }

  return errors;
}

/**
 * Validates a normalized draft. Pass the result of `normalizeDraft`, or a
 * stored report - both have the same shape.
 */
export function validateDraft(draft, today = getTodayIso()) {
  const errors = [];
  const hasLocation = draft.deviceInShop === true || draft.deviceInShop === false;

  if (!isCompletePerson(draft.submittedBy)) {
    errors.push(error('submittedByPerson', 'submittedByPersonRequired'));
  }

  if (!hasLocation) errors.push(error('deviceLocation', 'deviceLocationRequired'));

  // Customer data is only asked for, and only checked, when the device is at the customer.
  if (draft.deviceInShop === false) errors.push(...validateContact(draft.contact));

  errors.push(...validateDevice(draft.device, today));

  const remark = validateRemark(draft.remark);
  if (remark) errors.push(error('remark', remark));

  errors.push(...validateAttachments(draft.attachments, draft.warranty.status));

  // A hidden consent box is never validated: without a purchase date and without
  // external damage the status is not decided yet.
  const consentApplies = draft.warranty.status === 'OOW'
    && (isValidDateIso(draft.device.purchaseDate) || draft.warranty.externalDamage === true);
  if (consentApplies && draft.warranty.paidRepairConsent !== true) {
    errors.push(error('warranty.paidRepairConsent', 'paidRepairConsentRequired'));
  }

  return errors;
}

/** Convenience wrapper: normalize first, then validate. */
export function validateRawDraft(draft, today = getTodayIso()) {
  const normalized = normalizeDraft(draft, today);
  return { normalized, errors: validateDraft(normalized, today) };
}

/* ------------------------------------------------------------------ *
 * Duplicate detection
 * ------------------------------------------------------------------ */

/**
 * Finds the most recent earlier report with the same serial number inside the
 * 14 day window, the 14th day included. Returns `{ reportId, createdAt }` or
 * null. A warning only, it never blocks the submission.
 */
export function findDuplicateReport(serialNumber, reports = [], today = getTodayIso()) {
  const serial = normalizeSerialNumber(serialNumber);
  if (serial === '') return null;

  const matches = (Array.isArray(reports) ? reports : [])
    .filter((report) => normalizeSerialNumber(report?.device?.serialNumber) === serial)
    .map((report) => ({ reportId: report.reportId, createdAt: report.createdAt }))
    .filter((report) => {
      const createdDate = cleanText(report.createdAt).slice(0, 10);
      if (!isValidDateIso(createdDate)) return false;
      const age = diffInDays(createdDate, today);
      return age >= 0 && age <= DUPLICATE_WINDOW_DAYS;
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return matches.length > 0 ? matches[0] : null;
}
