import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACHMENT_KINDS,
  NOTICES,
  classifyPhone,
  computeWarranty,
  findDuplicateReport,
  getWarrantyEndDate,
  findContactPerson,
  isCompletePerson,
  normalizeContactPersons,
  normalizeDraft,
  normalizePhone,
  validateDeliveryDate,
  validateDraft,
  validateErrorCode,
  validatePhone,
  validateProfile,
  validatePurchaseDate,
  validateRemark,
  validateSerialNumber,
} from '../js/validation.js';

/* ------------------------------------------------------------------ *
 * Fixtures
 * ------------------------------------------------------------------ */

const TODAY = '2026-12-22';

const PROFILE = {
  shopName: 'Elektro Muster',
  firstName: 'Eva',
  lastName: 'Beispiel',
  street: 'Musterstraße',
  houseNumber: '1',
  postalCode: '10115',
  city: 'Berlin',
  phone: '030 123456',
  email: 'service@elektro-muster.example',
};

const CUSTOMER = {
  firstName: 'Max',
  lastName: 'Mustermann',
  street: 'Beispielweg',
  houseNumber: '12a',
  postalCode: '50667',
  city: 'Köln',
  phone: '+49 151 12345678',
  email: 'max@kunde.example',
  testEmailDelivered: false,
};

const image = (name, kind = ATTACHMENT_KINDS.PROBLEM_PHOTO) => ({
  id: `id-${name}`, kind, name, mimeType: 'image/jpeg', size: 812400,
});

const pdf = (name, kind = ATTACHMENT_KINDS.PROBLEM_PHOTO) => ({
  id: `id-${name}`, kind, name, mimeType: 'application/pdf', size: 48211,
});

const proofOfPurchase = () => pdf('rechnung.pdf', ATTACHMENT_KINDS.PROOF_OF_PURCHASE);
const problemPhotos = (count) => Array.from({ length: count }, (_, i) => image(`foto${i + 1}.jpg`));

const BASE_DEVICE = {
  type: 'WASHING_MACHINE',
  modelNumber: 'WM-1234',
  serialNumber: '304KRMX1234',
  errorCode: 'OE',
  purchaseDate: '2025-03-14',
  deliveryDate: null,
  isDisplayUnit: false,
  isBStock: false,
  installation: 'FREESTANDING',
};

/**
 * Base draft: customer, washing machine, purchase date inside warranty.
 * `device` and `warranty` overrides are merged, every other key is replaced.
 */
function buildDraft(overrides = {}) {
  const { device, warranty, ...rest } = overrides;
  return {
    deviceInShop: false,
    submittedBy: PROFILE,
    contact: { ...CUSTOMER },
    remark: 'Gerät pumpt nicht ab.',
    attachments: [proofOfPurchase(), ...problemPhotos(1)],
    ...rest,
    device: { ...BASE_DEVICE, ...(device ?? {}) },
    warranty: { externalDamage: false, paidRepairConsent: null, ...(warranty ?? {}) },
  };
}

/** Validates a raw draft the way the API does it. */
function check(draft, today = TODAY) {
  const normalized = normalizeDraft(draft, today);
  return { normalized, errors: validateDraft(normalized, today) };
}

const codesFor = (errors, field) => errors.filter((item) => item.field === field).map((item) => item.code);
const hasCode = (errors, field, code) => codesFor(errors, field).includes(code);

/* ------------------------------------------------------------------ *
 * Serial number
 * ------------------------------------------------------------------ */

test('serial number with 6 characters is rejected', () => {
  assert.equal(validateSerialNumber('304KRM'), 'serialNumberInvalid');
});

test('serial number with 7 characters is accepted', () => {
  assert.equal(validateSerialNumber('304KRMX'), null);
});

test('serial number with 12 characters is accepted', () => {
  assert.equal(validateSerialNumber('304KRMX12345'), null);
});

test('serial number with 13 characters is rejected', () => {
  assert.equal(validateSerialNumber('304KRMX123456'), 'serialNumberInvalid');
});

test('serial number with a letter among the first three characters is rejected', () => {
  assert.equal(validateSerialNumber('30AKRMX1234'), 'serialNumberInvalid');
});

test('lowercase serial number is accepted and stored in upper case', () => {
  assert.equal(validateSerialNumber('304krmx1234'), null);
  const { normalized } = check(buildDraft({ device: { serialNumber: '304krmx1234' } }));
  assert.equal(normalized.device.serialNumber, '304KRMX1234');
});

test('empty serial number is reported as missing', () => {
  assert.equal(validateSerialNumber('   '), 'serialNumberRequired');
});

/* ------------------------------------------------------------------ *
 * Warranty by purchase date
 * ------------------------------------------------------------------ */

test('exactly two years after the purchase date is still in warranty', () => {
  const result = computeWarranty({ purchaseDate: '2024-12-22', today: '2026-12-22' });
  assert.equal(result.statusByDate, 'IW');
  assert.equal(result.status, 'IW');
});

test('two years and one day after the purchase date is out of warranty', () => {
  const result = computeWarranty({ purchaseDate: '2024-12-22', today: '2026-12-23' });
  assert.equal(result.statusByDate, 'OOW');
});

test('a purchase on 29 February ends the warranty on 28 February', () => {
  assert.equal(getWarrantyEndDate('2024-02-29'), '2026-02-28');
  assert.equal(computeWarranty({ purchaseDate: '2024-02-29', today: '2026-02-28' }).status, 'IW');
  assert.equal(computeWarranty({ purchaseDate: '2024-02-29', today: '2026-03-01' }).status, 'OOW');
});

test('a purchase date in the future is rejected', () => {
  assert.equal(validatePurchaseDate('2026-12-23', TODAY), 'purchaseDateFuture');
  assert.equal(validatePurchaseDate(TODAY, TODAY), null);
});

test('delivery date and stock flags do not change the warranty status', () => {
  const { normalized } = check(buildDraft({
    device: { purchaseDate: '2025-03-14', deliveryDate: '2025-04-01', isBStock: true, isDisplayUnit: true },
  }));
  assert.equal(normalized.warranty.status, 'IW');
});

/* ------------------------------------------------------------------ *
 * Delivery date
 * ------------------------------------------------------------------ */

test('delivery date before the purchase date is rejected', () => {
  assert.equal(validateDeliveryDate('2025-03-13', '2025-03-14', TODAY), 'deliveryDateBeforePurchase');
});

test('delivery date on the purchase date is accepted', () => {
  assert.equal(validateDeliveryDate('2025-03-14', '2025-03-14', TODAY), null);
});

test('empty delivery date is accepted', () => {
  assert.equal(validateDeliveryDate('', '2025-03-14', TODAY), null);
  const { normalized } = check(buildDraft());
  assert.equal(normalized.device.deliveryDate, null);
});

test('delivery date in the future is rejected', () => {
  assert.equal(validateDeliveryDate('2026-12-23', '2025-03-14', TODAY), 'deliveryDateFuture');
});

/* ------------------------------------------------------------------ *
 * Phone and test e-mail
 * ------------------------------------------------------------------ */

test('mobile number is accepted when the test e-mail was delivered', () => {
  assert.equal(validatePhone('+4915112345678', { isCustomer: true, testEmailDelivered: true }), null);
});

test('mobile number is accepted when the test e-mail was not delivered', () => {
  assert.equal(validatePhone('+4915112345678', { isCustomer: true, testEmailDelivered: false }), null);
});

test('landline number is accepted when the test e-mail was delivered', () => {
  assert.equal(validatePhone('030 123456', { isCustomer: true, testEmailDelivered: true }), null);
});

test('landline number is rejected when the test e-mail was not delivered', () => {
  assert.equal(
    validatePhone('030 123456', { isCustomer: true, testEmailDelivered: false }),
    'phoneLandlineNotAllowed',
  );
});

test('a shop landline number is always accepted', () => {
  assert.equal(validatePhone('030 123456', { isCustomer: false }), null);
  assert.deepEqual(validateProfile(PROFILE), []);
});

test('phone numbers in different notations normalize to the same value', () => {
  const expected = '+4915112345678';
  ['0151 12345678', '+49 151 12345678', '0049 151 12345678', '+49 (0)151 / 12345678', '0151-1234-5678']
    .forEach((input) => assert.equal(normalizePhone(input), expected, input));
  assert.equal(classifyPhone(expected), 'MOBILE');
  assert.equal(classifyPhone(normalizePhone('0049 (0)30 / 12 34 56')), 'LANDLINE');
});

test('a number that is not German is rejected', () => {
  assert.equal(validatePhone('+41 44 1234567', { isCustomer: true, testEmailDelivered: true }), 'phoneInvalid');
});

/* ------------------------------------------------------------------ *
 * Proof of purchase
 * ------------------------------------------------------------------ */

test('in warranty without a proof of purchase is rejected', () => {
  const { errors } = check(buildDraft({ attachments: problemPhotos(1) }));
  assert.ok(hasCode(errors, 'attachments.proofOfPurchase', 'proofOfPurchaseRequired'));
});

test('out of warranty without a proof of purchase is accepted', () => {
  const { normalized, errors } = check(buildDraft({
    device: { purchaseDate: '2020-01-02' },
    warranty: { paidRepairConsent: true },
    attachments: problemPhotos(1),
  }));
  assert.equal(normalized.warranty.status, 'OOW');
  assert.deepEqual(errors, []);
});

/* ------------------------------------------------------------------ *
 * Paid repair consent
 * ------------------------------------------------------------------ */

test('out of warranty without the paid repair consent is rejected', () => {
  const { errors } = check(buildDraft({
    device: { purchaseDate: '2020-01-02' },
    attachments: problemPhotos(1),
  }));
  assert.ok(hasCode(errors, 'warranty.paidRepairConsent', 'paidRepairConsentRequired'));
});

test('in warranty without the paid repair consent is accepted and the consent is dropped', () => {
  const { normalized, errors } = check(buildDraft());
  assert.equal(normalized.warranty.status, 'IW');
  assert.equal(normalized.warranty.paidRepairConsent, null);
  assert.deepEqual(errors, []);
});

/* ------------------------------------------------------------------ *
 * External damage
 * ------------------------------------------------------------------ */

test('external damage forces out of warranty although the date says in warranty', () => {
  const { normalized } = check(buildDraft({ warranty: { externalDamage: true, paidRepairConsent: true } }));
  assert.equal(normalized.warranty.statusByDate, 'IW');
  assert.equal(normalized.warranty.status, 'OOW');
  assert.ok(normalized.notices.includes(NOTICES.OOW_EXTERNAL_DAMAGE));
});

test('external damage without the paid repair consent is rejected', () => {
  const { errors } = check(buildDraft({ warranty: { externalDamage: true, paidRepairConsent: false } }));
  assert.ok(hasCode(errors, 'warranty.paidRepairConsent', 'paidRepairConsentRequired'));
});

test('external damage with consent is accepted without a proof of purchase', () => {
  const { errors } = check(buildDraft({
    warranty: { externalDamage: true, paidRepairConsent: true },
    attachments: problemPhotos(1),
  }));
  assert.deepEqual(errors, []);
});

test('unchecking external damage restores in warranty, requires the proof and drops the consent', () => {
  const { normalized, errors } = check(buildDraft({
    warranty: { externalDamage: false, paidRepairConsent: true },
    attachments: problemPhotos(1),
  }));
  assert.equal(normalized.warranty.status, 'IW');
  assert.equal(normalized.warranty.paidRepairConsent, null);
  assert.ok(hasCode(errors, 'attachments.proofOfPurchase', 'proofOfPurchaseRequired'));
});

/* ------------------------------------------------------------------ *
 * Problem photos
 * ------------------------------------------------------------------ */

test('no problem photo is rejected', () => {
  const { errors } = check(buildDraft({ attachments: [proofOfPurchase()] }));
  assert.ok(hasCode(errors, 'attachments.problemPhotos', 'problemPhotosRequired'));
});

test('one problem photo is accepted', () => {
  const { errors } = check(buildDraft({ attachments: [proofOfPurchase(), ...problemPhotos(1)] }));
  assert.deepEqual(errors, []);
});

test('five problem photos are accepted', () => {
  const { errors } = check(buildDraft({ attachments: [proofOfPurchase(), ...problemPhotos(5)] }));
  assert.deepEqual(errors, []);
});

test('six problem files are rejected', () => {
  const { errors } = check(buildDraft({ attachments: [proofOfPurchase(), ...problemPhotos(6)] }));
  assert.ok(hasCode(errors, 'attachments.problemPhotos', 'problemPhotosTooMany'));
});

test('one problem PDF is accepted', () => {
  const { errors } = check(buildDraft({ attachments: [proofOfPurchase(), pdf('problem.pdf')] }));
  assert.deepEqual(errors, []);
});

test('two problem PDFs are accepted', () => {
  const { errors } = check(buildDraft({
    attachments: [proofOfPurchase(), pdf('problem1.pdf'), pdf('problem2.pdf')],
  }));
  assert.deepEqual(errors, []);
});

test('PDFs and images may be mixed in the problem files', () => {
  const { errors } = check(buildDraft({
    attachments: [proofOfPurchase(), pdf('problem.pdf'), image('foto1.jpg')],
  }));
  assert.deepEqual(errors, []);
});

test('five mixed problem files are accepted, six are not', () => {
  const five = [pdf('problem.pdf'), ...problemPhotos(4)];
  assert.deepEqual(check(buildDraft({ attachments: [proofOfPurchase(), ...five] })).errors, []);

  const six = [pdf('problem.pdf'), ...problemPhotos(5)];
  const { errors } = check(buildDraft({ attachments: [proofOfPurchase(), ...six] }));
  assert.ok(hasCode(errors, 'attachments.problemPhotos', 'problemPhotosTooMany'));
});

/* ------------------------------------------------------------------ *
 * Error code
 * ------------------------------------------------------------------ */

test('empty error code is accepted', () => {
  assert.equal(validateErrorCode('', 'WASHING_MACHINE'), null);
  const { normalized, errors } = check(buildDraft({ device: { errorCode: '' } }));
  assert.equal(normalized.device.errorCode, null);
  assert.deepEqual(errors, []);
});

test('error codes OE and DE1 are accepted', () => {
  assert.equal(validateErrorCode('OE', 'WASHING_MACHINE'), null);
  assert.equal(validateErrorCode('DE1', 'REFRIGERATOR'), null);
});

test('an error code with four characters is rejected', () => {
  assert.equal(validateErrorCode('OE12', 'WASHING_MACHINE'), 'errorCodeInvalid');
  const { errors } = check(buildDraft({ device: { errorCode: 'OE12' } }));
  assert.ok(hasCode(errors, 'device.errorCode', 'errorCodeInvalid'));
});

test('a lowercase error code is stored in upper case', () => {
  const { normalized } = check(buildDraft({ device: { errorCode: 'oe' } }));
  assert.equal(normalized.device.errorCode, 'OE');
});

test('an error code is not kept for a TV', () => {
  const { normalized, errors } = check(buildDraft({
    device: { type: 'TV', errorCode: 'OE', installation: 'BUILT_IN' },
  }));
  assert.equal(normalized.device.errorCode, null);
  assert.deepEqual(errors, []);
});

/* ------------------------------------------------------------------ *
 * Rating plate photo
 * ------------------------------------------------------------------ */

test('no rating plate photo is accepted', () => {
  const { errors } = check(buildDraft());
  assert.deepEqual(errors, []);
});

test('one rating plate image is accepted', () => {
  const { errors } = check(buildDraft({
    attachments: [proofOfPurchase(), ...problemPhotos(1), image('typenschild.jpg', ATTACHMENT_KINDS.RATING_PLATE)],
  }));
  assert.deepEqual(errors, []);
});

test('two rating plate images are rejected', () => {
  const { errors } = check(buildDraft({
    attachments: [
      proofOfPurchase(),
      ...problemPhotos(1),
      image('typenschild1.jpg', ATTACHMENT_KINDS.RATING_PLATE),
      image('typenschild2.jpg', ATTACHMENT_KINDS.RATING_PLATE),
    ],
  }));
  assert.ok(hasCode(errors, 'attachments.ratingPlate', 'ratingPlateTooMany'));
});

test('a rating plate PDF is rejected', () => {
  const { errors } = check(buildDraft({
    attachments: [proofOfPurchase(), ...problemPhotos(1), pdf('typenschild.pdf', ATTACHMENT_KINDS.RATING_PLATE)],
  }));
  assert.ok(hasCode(errors, 'attachments.ratingPlate', 'ratingPlateType'));
});

test('a rating plate image does not count towards the five problem photos', () => {
  const { errors } = check(buildDraft({
    attachments: [
      proofOfPurchase(),
      ...problemPhotos(5),
      image('typenschild.jpg', ATTACHMENT_KINDS.RATING_PLATE),
    ],
  }));
  assert.deepEqual(errors, []);
});

/* ------------------------------------------------------------------ *
 * Duplicate serial numbers
 * ------------------------------------------------------------------ */

const earlierReport = (serialNumber, createdAt, reportId = 'RR-20261208-0001') => ({
  reportId,
  createdAt,
  device: { serialNumber },
});

test('an earlier report with the same serial number 14 days ago is reported', () => {
  const found = findDuplicateReport(
    '304KRMX1234',
    [earlierReport('304KRMX1234', '2026-12-08T09:00:00+01:00')],
    TODAY,
  );
  assert.equal(found.reportId, 'RR-20261208-0001');
  assert.equal(found.createdAt, '2026-12-08T09:00:00+01:00');
});

test('an earlier report with the same serial number 15 days ago is not reported', () => {
  const found = findDuplicateReport(
    '304KRMX1234',
    [earlierReport('304KRMX1234', '2026-12-07T09:00:00+01:00')],
    TODAY,
  );
  assert.equal(found, null);
});

test('an earlier report with a different serial number is not reported', () => {
  const found = findDuplicateReport(
    '304KRMX1234',
    [earlierReport('304KRMX9999', '2026-12-08T09:00:00+01:00')],
    TODAY,
  );
  assert.equal(found, null);
});

test('the most recent matching report is reported', () => {
  const found = findDuplicateReport('304krmx1234', [
    earlierReport('304KRMX1234', '2026-12-20T09:00:00+01:00', 'RR-20261220-0003'),
    earlierReport('304KRMX1234', '2026-12-08T09:00:00+01:00', 'RR-20261208-0001'),
  ], TODAY);
  assert.equal(found.reportId, 'RR-20261220-0003');
});

/* ------------------------------------------------------------------ *
 * Remark
 * ------------------------------------------------------------------ */

test('an empty remark is rejected', () => {
  assert.equal(validateRemark(''), 'remarkRequired');
});

test('a remark of only spaces counts as empty', () => {
  assert.equal(validateRemark('     '), 'remarkRequired');
  const { errors } = check(buildDraft({ remark: '   ' }));
  assert.ok(hasCode(errors, 'remark', 'remarkRequired'));
});

test('a remark with 500 characters is accepted', () => {
  assert.equal(validateRemark('a'.repeat(500)), null);
});

test('a remark with 501 characters is rejected', () => {
  assert.equal(validateRemark('a'.repeat(501)), 'remarkTooLong');
});

/* ------------------------------------------------------------------ *
 * Contact persons of the shop
 * ------------------------------------------------------------------ */

const PROFILE_WITH_TEAM = {
  ...PROFILE,
  firstName: undefined,
  lastName: undefined,
  contactPersons: [
    { id: 'p1', firstName: 'Eva', lastName: 'Beispiel' },
    { id: 'p2', firstName: 'Tom', lastName: 'Muster' },
  ],
};

test('the chosen contact person becomes the sender of the report', () => {
  const { normalized } = check(buildDraft({ submittedBy: PROFILE_WITH_TEAM, submittedByPersonId: 'p2' }));
  assert.equal(normalized.submittedBy.firstName, 'Tom');
  assert.equal(normalized.submittedBy.lastName, 'Muster');
  assert.equal(normalized.submittedBy.shopName, 'Elektro Muster');
});

test('an unknown person id is rejected instead of picking somebody else', () => {
  const { normalized, errors } = check(buildDraft({ submittedBy: PROFILE_WITH_TEAM, submittedByPersonId: 'gone' }));
  assert.equal(normalized.submittedBy.firstName, '');
  assert.ok(hasCode(errors, 'submittedByPerson', 'submittedByPersonRequired'));
});

test('without a choice a team of several people is ambiguous', () => {
  const { errors } = check(buildDraft({ submittedBy: PROFILE_WITH_TEAM }));
  assert.ok(hasCode(errors, 'submittedByPerson', 'submittedByPersonRequired'));
});

test('a shop with exactly one person needs no explicit choice', () => {
  const { normalized, errors } = check(buildDraft());
  assert.equal(normalized.submittedBy.firstName, 'Eva');
  assert.deepEqual(errors, []);
});

test('a profile from an earlier version keeps its single contact person', () => {
  const people = normalizeContactPersons(PROFILE);
  assert.equal(people.length, 1);
  assert.deepEqual(people[0], { id: 'person-1', firstName: 'Eva', lastName: 'Beispiel' });
});

test('a profile without any contact person is rejected', () => {
  const errors = validateProfile({ ...PROFILE, firstName: '', lastName: '', contactPersons: [] });
  assert.equal(errors.some((item) => item.code === 'contactPersonRequired'), true);
});

test('a contact person needs both names', () => {
  assert.equal(isCompletePerson({ firstName: 'Eva', lastName: '' }), false);
  const errors = validateProfile({
    ...PROFILE,
    contactPersons: [{ id: 'p1', firstName: 'Eva', lastName: '' }],
  });
  assert.equal(errors.some((item) => item.code === 'contactPersonIncomplete'), true);
});

test('a report without a complete contact person is rejected', () => {
  const { errors } = check(buildDraft({
    submittedBy: { ...PROFILE, firstName: '', lastName: '', contactPersons: [] },
  }));
  assert.ok(hasCode(errors, 'submittedByPerson', 'submittedByPersonRequired'));
});

test('findContactPerson only decides on its own when the list has one person', () => {
  assert.equal(findContactPerson(PROFILE_WITH_TEAM), null);
  assert.equal(findContactPerson(PROFILE_WITH_TEAM, 'p2')?.lastName, 'Muster');
  assert.equal(findContactPerson(PROFILE)?.firstName, 'Eva');
  assert.equal(findContactPerson({ contactPersons: [] }), null);
});

/* ------------------------------------------------------------------ *
 * Device in the shop
 * ------------------------------------------------------------------ */

test('the shop contact follows the chosen contact person', () => {
  const { normalized } = check(buildDraft({
    deviceInShop: true,
    contact: {},
    submittedBy: PROFILE_WITH_TEAM,
    submittedByPersonId: 'p2',
  }));
  assert.equal(normalized.contact.firstName, 'Tom');
  assert.equal(normalized.contact.lastName, 'Muster');
});

test('a report passes without customer data when the device is in the shop', () => {
  const { normalized, errors } = check(buildDraft({ deviceInShop: true, contact: {} }));
  assert.deepEqual(errors, []);
  assert.equal(normalized.contact.type, 'SHOP');
  assert.equal(normalized.contact.firstName, 'Eva');
  assert.equal(normalized.contact.phone, '+4930123456');
  assert.equal(normalized.contact.phoneType, 'LANDLINE');
  assert.equal(normalized.contact.testEmailDelivered, null);
  assert.equal(normalized.deviceInShop, true);
});

test('customer data entered before switching to the shop never reaches the report', () => {
  const { normalized } = check(buildDraft({ deviceInShop: true }));
  const serialized = JSON.stringify(normalized);
  assert.equal(serialized.includes('Mustermann'), false);
  assert.equal(serialized.includes('max@kunde.example'), false);
  assert.equal(serialized.includes('+4915112345678'), false);
});

test('a shop report carries no test e-mail notice', () => {
  const { normalized } = check(buildDraft({ deviceInShop: true }));
  assert.deepEqual(normalized.notices, []);
});

test('a customer report without a delivered test e-mail carries the notice', () => {
  const { normalized } = check(buildDraft());
  assert.deepEqual(normalized.notices, [NOTICES.TEST_EMAIL_NOT_VERIFIED]);
});

test('a missing device location is reported', () => {
  const { errors } = check(buildDraft({ deviceInShop: null }));
  assert.ok(hasCode(errors, 'deviceLocation', 'deviceLocationRequired'));
});

test('without a purchase date the consent is neither required nor stored', () => {
  const { normalized, errors } = check(buildDraft({ device: { purchaseDate: '' } }));
  assert.equal(normalized.warranty.paidRepairConsent, null);
  assert.deepEqual(codesFor(errors, 'warranty.paidRepairConsent'), []);
  assert.ok(hasCode(errors, 'device.purchaseDate', 'purchaseDateRequired'));
});

test('external damage decides the status even without a purchase date', () => {
  const warranty = computeWarranty({ purchaseDate: '', externalDamage: true, today: TODAY });
  assert.equal(warranty.status, 'OOW');
  assert.equal(warranty.isDetermined, true);
  const { errors } = check(buildDraft({
    device: { purchaseDate: '' },
    warranty: { externalDamage: true, paidRepairConsent: false },
  }));
  assert.ok(hasCode(errors, 'warranty.paidRepairConsent', 'paidRepairConsentRequired'));
});

test('an empty form reports every missing field, not only the device location', () => {
  const { errors } = check({ deviceInShop: null, submittedBy: PROFILE });
  assert.ok(hasCode(errors, 'deviceLocation', 'deviceLocationRequired'));
  assert.ok(hasCode(errors, 'device.type', 'deviceTypeRequired'));
  assert.ok(hasCode(errors, 'device.modelNumber', 'modelNumberRequired'));
  assert.ok(hasCode(errors, 'device.installation', 'installationRequired'));
  assert.ok(hasCode(errors, 'remark', 'remarkRequired'));
  assert.ok(hasCode(errors, 'attachments.problemPhotos', 'problemPhotosRequired'));
  // Customer fields stay unchecked while the location is unknown.
  assert.deepEqual(codesFor(errors, 'contact.firstName'), []);
  // So does the consent box, which is hidden until the status is decided.
  assert.deepEqual(codesFor(errors, 'warranty.paidRepairConsent'), []);
});
