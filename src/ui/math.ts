/** Formulas as they are shown: numerals are lowered. */
import { h } from './vdom.ts';
import type { Element } from './vdom.ts';

export const typeset = (text: string): string => text.replace(
  /([A-Za-z])(\d+)/g,
  (_, letter: string, digits: string) => letter + digits.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]),
);

/** A formula or name within a sentence. */
export const math = (text: string): Element => h('span', { class: 'math' }, typeset(text));

const NAMES = 'wvutsr';
/** The names w, v, u, … of worlds in trees and models. */
export const worldName = (w: number): string =>
  NAMES[w % NAMES.length] + (w < NAMES.length ? '' : String(Math.floor(w / NAMES.length)));
