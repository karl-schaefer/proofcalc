/** Tables by world and line key, made for speed: the prover looks things up far more often than anything else. */
import type { Deps } from './types.ts';

/** Integers by world and key; 0 where nothing was set. */
class Cells {
  #rows: Int32Array[] = [];

  get(w: number, key: number): number {
    const row = this.#rows[w];
    return row !== undefined && key < row.length ? row[key] : 0;
  }

  set(w: number, key: number, value: number): void {
    let row = this.#rows[w];
    if (!row || key >= row.length) {
      const larger = new Int32Array(2 * key + 64);
      if (row) larger.set(row);
      this.#rows[w] = row = larger;
    }
    row[key] = value;
  }
}

/** What a line depends on, and its number in the trace. */
interface Line { w: number; key: number; dep: Deps; number: number }

/**
 * The lines of the current branch in the order in which they were written. Only one branch
 * is worked on at a time, so instead of copying them for every alternative they are taken back.
 */
export class Lines {
  #written: Line[] = [];
  #at = new Cells(); // the place of each line in the list, counted from 1

  get length(): number {
    return this.#written.length;
  }

  has(w: number, key: number): boolean {
    return this.#at.get(w, key) !== 0;
  }

  get(w: number, key: number): Line | undefined {
    return this.#written[this.#at.get(w, key) - 1];
  }

  add(line: Line): void {
    this.#at.set(line.w, line.key, this.#written.push(line));
  }

  /** Takes back all but the first lines. */
  shorten(length: number): void {
    while (this.#written.length > length) {
      const { w, key } = this.#written.pop()!;
      this.#at.set(w, key, 0);
    }
  }
}

/** Numbers from 0 to 7 by world and key, which can all be forgotten at once. */
export class Memo {
  #cells = new Cells();
  #age = 1;

  clear(): void {
    this.#age++;
  }

  get(w: number, key: number): number | undefined {
    const cell = this.#cells.get(w, key);
    return cell >> 3 === this.#age ? cell & 7 : undefined;
  }

  set(w: number, key: number, value: number): void {
    this.#cells.set(w, key, 8 * this.#age + value);
  }
}
