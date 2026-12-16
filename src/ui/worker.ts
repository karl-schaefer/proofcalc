import { handle } from '../features/protocol.ts';
import type { Command, Reply } from '../features/protocol.ts';

const scope = globalThis as unknown as {
  onmessage: ((event: { data: Command }) => void) | null;
  postMessage(reply: Reply): void;
};
scope.onmessage = ({ data }) => handle(data, (reply) => scope.postMessage(reply));
