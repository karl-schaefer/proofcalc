/** Formulas as set in print: letters italic, symbols upright, numerals lowered, thin spaces between parts. */
import { h } from './vdom.ts';
import type { Child, Element } from './vdom.ts';

export interface Run { text: string; italic: boolean }

const set = (text: string): string => text
  .replace(/([A-Za-z])(\d+)/g, (_, letter: string, digits: string) => letter + digits.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]))
  .replace(/([∀∃][a-z][₀-₉′']*)(?=[A-Za-z])/g, '$1\u2009')
  .replace(/,(?=\S)/g, ',\u2009');

export function runs(source: string): Run[] {
  return set(source).split(/([A-Za-z]+)/).filter((t) => t !== '').map((t) => ({ text: t, italic: /^[A-Za-z]/.test(t) }));
}

const pieces = (text: string, tag: string, attrs = {}): Child[] =>
  runs(text).map((r) => (r.italic ? h(tag, attrs, r.text) : r.text));

/** A formula or name within a sentence. */
export const math = (text: string): Element => h('span', { class: 'math' }, pieces(text, 'i'));

/** The contents of an SVG text element. */
export const svgMath = (text: string): Child[] => pieces(text, 'tspan', { 'font-style': 'italic' });

const NAMES = 'wvutsr';
/** The names w, v, u, … of worlds in trees and models. */
export const worldName = (w: number): string =>
  NAMES[w % NAMES.length] + (w < NAMES.length ? '' : String(Math.floor(w / NAMES.length)));
