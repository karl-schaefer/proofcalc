// Minimal declarations for the Node built-ins used by the TypeScript tests and scripts.
declare module 'node:test' {
  export function test(name: string, fn: () => void | Promise<void>): void;
  export function test(name: string, options: { timeout?: number }, fn: () => void | Promise<void>): void;
}
declare module 'node:assert/strict' {
  interface Assert {
    (value: unknown, message?: string): asserts value;
    ok(value: unknown, message?: string): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string): void;
    notEqual(actual: unknown, expected: unknown, message?: string): void;
    deepEqual<T>(actual: unknown, expected: T, message?: string): void;
    match(value: string, re: RegExp, message?: string): void;
    throws(fn: () => unknown, check?: RegExp | ((e: unknown) => boolean), message?: string): void;
    fail(message?: string): never;
  }
  const assert: Assert;
  export default assert;
}
declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: 'utf8'): string;
  export function writeFileSync(path: string | URL, data: string): void;
  export function appendFileSync(path: string | URL, data: string): void;
  export function readdirSync(path: string | URL, options?: { recursive?: boolean }): string[];
  export function existsSync(path: string | URL): boolean;
  export function statSync(path: string | URL): { isDirectory(): boolean };
  export function copyFileSync(from: string, to: string): void;
}
declare module 'node:crypto' {
  export function createHash(algorithm: 'sha256'): {
    update(data: string): { digest(encoding: 'hex'): string };
  };
}
declare module 'node:http' {
  interface Answer { writeHead(status: number, headers?: Record<string, string>): Answer; end(body?: string): void }
  export function createServer(answer: (request: { url: string }, response: Answer) => void): {
    listen(port: number, host: string, ready: () => void): void;
  };
}
declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], options: { encoding: 'utf8' }): string;
}
interface ImportMeta { dirname: string; main: boolean }
declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(code: number): never };
