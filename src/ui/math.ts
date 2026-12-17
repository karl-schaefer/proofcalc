/** Formulas as set in print: letters italic, symbols upright. */
import { h } from './vdom.ts';
import type { Child, Element } from './vdom.ts';

export interface Run { text: string; italic: boolean }

export function runs(text: string): Run[] {
  return text.split(/([A-Za-z]+)/).filter((t) => t !== '').map((t) => ({ text: t, italic: /^[A-Za-z]/.test(t) }));
}

const pieces = (text: string, tag: string, attrs = {}): Child[] =>
  runs(text).map((r) => (r.italic ? h(tag, attrs, r.text) : r.text));

/** A formula or name within a sentence. */
export const math = (text: string): Element => h('span', { class: 'math' }, pieces(text, 'i'));

/** The contents of an SVG text element. */
export const svgMath = (text: string): Child[] => pieces(text, 'tspan', { class: 'i' });

const NAMES = 'wvutsr';
/** The names w, v, u, … of worlds in trees and models. */
export const worldName = (w: number): string =>
  NAMES[w % NAMES.length] + (w < NAMES.length ? '' : String(Math.floor(w / NAMES.length)));
