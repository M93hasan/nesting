import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Document } from '../src/model';
import { createWorkerNestingEngine } from '../src/infrastructure/nesting/WorkerNestingEngine';

type AnyMessage = Record<string, unknown>;
class FakeWorker {
  static all: FakeWorker[] = [];
  static throwsAt = -1;
  onmessage: ((event: MessageEvent<AnyMessage>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  messages: AnyMessage[] = [];
  terminated = false;
  constructor(_url: URL, _options: WorkerOptions) {
    const ordinal = FakeWorker.all.length;
    if (ordinal === FakeWorker.throwsAt) throw Error('worker construction failed');
    FakeWorker.all.push(this);
  }
  postMessage(message: AnyMessage) { this.messages.push(message); }
  terminate() { this.terminated = true; }
  reply(data: AnyMessage) { this.onmessage?.({ data } as MessageEvent<AnyMessage>); }
}
const doc: Document = { name: 'run', parts: [], settings: { ...DEFAULT_SETTINGS, timeLimitSeconds: 30 } };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); FakeWorker.all = []; FakeWorker.throwsAt = -1; });

test('worker construction failure leaves engine in recoverable Error state with a message', () => {
  vi.stubGlobal('Worker', FakeWorker);
  FakeWorker.throwsAt = 1;
  const engine = createWorkerNestingEngine();
  engine.start(doc, 1);
  expect(engine.getSnapshot()).toMatchObject({ state: 'Error', error: 'worker construction failed' });
  expect(FakeWorker.all[0].terminated).toBe(true);
  FakeWorker.throwsAt = -1;
  engine.start(doc, 2);
  expect(engine.getSnapshot().state).toBe('Initializing');
  expect(FakeWorker.all).toHaveLength(4);
});

test('ended run intervals do not publish redundant snapshots', () => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  const engine = createWorkerNestingEngine();
  const deactivate = engine.activate();
  engine.start(doc, 1);
  const solver = FakeWorker.all[0];
  const runId = Number(solver.messages.at(-1)?.runId);
  solver.reply({ type: 'phase', runId, documentRevision: 1, phase: 'Exploration', workers: 1, initializationMs: 1 });
  engine.stop();
  const listener = vi.fn();
  const unsubscribe = engine.subscribe(listener);
  vi.advanceTimersByTime(2_000);
  expect(listener).not.toHaveBeenCalled();
  unsubscribe();
  deactivate();
});

test('logout and null-user AuthGate cleanup stop screen sharing resources', () => {
  const source = readFileSync(new URL('../src/AuthGate.tsx', import.meta.url), 'utf8');
  expect(source).toMatch(/if\(!user\)\{stopScreenSupport\(\);setSupport\(null\)/);
  expect(source).toMatch(/supportStream\.current\?\.getTracks\(\)\.forEach\(track=>track\.stop\(\)\)/);
  expect(source).toMatch(/supportTimeout\.current!==undefined\).*clearTimeout\(supportTimeout\.current\)/);
  expect(source).toMatch(/stopScreenSupport\(\);setUser\(null\)/);
});
