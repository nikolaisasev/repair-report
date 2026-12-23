/**
 * Field index, touched state and error display.
 * Shared by the report form and the shop profile editor.
 */

import { t } from './i18n.js';
import { clear, setHidden } from './dom.js';

/** name -> { name, wrapper, error } for every element carrying `data-field`. */
const fields = new Map();

/** Fields the user has already left once; only those show their errors. */
let touched = [];

export function indexFields(root = document) {
  root.querySelectorAll('[data-field]').forEach((wrapper) => {
    fields.set(wrapper.dataset.field, {
      name: wrapper.dataset.field,
      wrapper,
      error: wrapper.querySelector('.field__error'),
    });
  });
}

export const getField = (name) => fields.get(name);
export const fieldNames = (matches) => [...fields.keys()].filter(matches);

/** Controls are looked up on demand, so dynamic rows are found too. */
const controlsOf = (field) => field.wrapper.querySelectorAll('input, select, textarea');
export const firstControlOf = (field) => field.wrapper.querySelector('input, select, textarea');

export function markTouched(names) {
  const unknown = names.filter((name) => !touched.includes(name));
  if (unknown.length > 0) touched = [...touched, ...unknown];
}

export const isTouched = (name) => touched.includes(name);

export function forgetTouched(names) {
  touched = touched.filter((name) => !names.includes(name));
}

/** Turns a list of `{ field, code, params }` into field -> messages. */
export function groupErrors(errors) {
  const grouped = new Map();
  errors.forEach(({ field, code, params }) => {
    const messages = grouped.get(field) ?? [];
    grouped.set(field, [...messages, t(`errors.${code}`, params ?? {})]);
  });
  return grouped;
}

function applyFieldState(field, messages) {
  const isInvalid = messages.length > 0;
  field.wrapper.classList.toggle('field--invalid', isInvalid);

  // A radio group has several controls, each one has to carry the state.
  controlsOf(field).forEach((control) => {
    if (isInvalid) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
  });

  if (!field.error) return;
  clear(field.error);
  messages.forEach((message, index) => {
    if (index > 0) field.error.append(document.createElement('br'));
    field.error.append(document.createTextNode(message));
  });
  setHidden(field.error, !isInvalid);
}

/** Shows errors for touched fields only and clears the rest. */
export function paintErrors(grouped, names) {
  names.forEach((name) => {
    const field = fields.get(name);
    if (!field) return;
    applyFieldState(field, isTouched(name) ? (grouped.get(name) ?? []) : []);
  });
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function shakeFields(names) {
  if (prefersReducedMotion()) return;
  names.forEach((name) => {
    const field = fields.get(name);
    if (!field) return;
    field.wrapper.classList.remove('shake');
    void field.wrapper.offsetWidth; // restart the animation
    field.wrapper.classList.add('shake');
    field.wrapper.addEventListener(
      'animationend',
      () => field.wrapper.classList.remove('shake'),
      { once: true },
    );
  });
}

export function focusFirstInvalid(grouped) {
  const first = [...document.querySelectorAll('[data-field]')]
    .map((wrapper) => fields.get(wrapper.dataset.field))
    .find((field) => field && grouped.has(field.name) && field.wrapper.offsetParent !== null);

  const control = first ? firstControlOf(first) : null;
  if (!control) return;
  control.focus();
  first.wrapper.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
