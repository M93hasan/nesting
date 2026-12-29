import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { initSync, run as wasmRun } from '../wasm/pkg/sparrow_web';
import { selectBestNestingResult } from '../src/application/nesting/selectBestNestingResult';
import { exportDXF } from '../src/export/dxf';
import { compactValidatedGaps } from '../src/geometry/gapCompaction';
import { packResultIntoSheets } from '../src/geometry/multiSheet';
import { bounds, normalizeDocument } from '../src/geometry/normalize';
import { sheetExtents } from '../src/geometry/sheetExtents';
import { collisionWorldRings, validate, worldParts } from '../src/geometry/validate';
import { importDXF } from '../src/import/dxf';
import { solverInput } from '../src/import/sparrow';
import { candidateResult } from '../src/infrastructure/nesting/candidateResult';
import { DEFAULT_SETTINGS, newPart, type Document, type Result } from '../src/model';
import type { Candidate } from '../src/workers/protocol';

initSync({ module: readFileSync(new URL('../wasm/pkg/sparrow_web_bg.wasm', import.meta.url)) });

function occupiedSpan(doc: Document, result: Result): { minX: number; maxX: number; minY: number; maxY: number; widthMm: number; lengthMm: number } {
  const boxes = collisionWorldRings(doc, result).map(bounds);
  const minX = Math.min(...boxes.map(b => b[0]));
  const minY = Math.min(...boxes.map(b => b[1]));
  const maxX = Math.max(...boxes.map(b => b[2]));
  const maxY = Math.max(...boxes.map(b => b[3]));
  return { minX, maxX, minY, maxY, widthMm: maxX - minX, lengthMm: maxY - minY };
}

describe('2D corner-gravity nesting compaction for sparse / wide-material layouts', () => {
  it('compacts real WASM sparse placements on a 1400 mm roll tightly together at the start corner', () => {
    const originalPostMessage = globalThis.postMessage;
    globalThis.postMessage = () => {};
    try {
      const part = {
        ...newPart([[0, 0], [120, 0], [120, 200], [0, 200]], 'Parca'),
        id: 'p1',
        quantity: 5,
        rotations: { kind: 'discrete' as const, degrees: [0, 180] },
      };
      const doc: Document = normalizeDocument({
        name: '1400mm-az-parca',
        parts: [part],
        settings: { ...DEFAULT_SETTINGS, materialType: 'roll', materialWidthMm: 1400, clearanceMm: 2, solverPreset: 'fast', timeLimitSeconds: 10 },
      });
      const input = solverInput(doc);
      let bestRaw: Result | undefined;
      wasmRun(input, 5, '42', doc.settings.clearanceMm, 'fast', (json: string) => {
        const msg = JSON.parse(json) as Candidate;
        if (msg.type !== 'candidate') return;
        const raw = packResultIntoSheets(doc, candidateResult(doc, msg, '42'));
        const checked = validate(doc, raw);
        if (checked.status !== 'passed') return;
        if (!bestRaw || raw.usedLengthMm < bestRaw.usedLengthMm) {
          bestRaw = { ...raw, validation: { ...checked, source: 'local' } };
        }
      });

      expect(bestRaw).toBeDefined();
      const compacted = compactValidatedGaps(doc, bestRaw!);
      expect(compacted.validation.status).toBe('passed');
      expect(compacted.usedLengthMm).toBeLessThanOrEqual(bestRaw!.usedLengthMm + 1e-6);

      const after = occupiedSpan(doc, compacted);
      // 5 copies of 120 mm width with 2 mm clearance = 5 * 120 + 4 * 2 = 608 mm total width (not scattered across 1400 mm).
      expect(after.widthMm).toBeLessThan(610);
      expect(after.maxX).toBeCloseTo(1400, 2);
      expect(after.minY).toBeCloseTo(0, 2);
      expect(compacted.validation.minClearanceMm!).toBeGreaterThanOrEqual(1.99);
    } finally {
      globalThis.postMessage = originalPostMessage;
    }
  });

  it('pulls two separated touching pairs across a 1000 mm gap into one contiguous cluster', () => {
    const part = { ...newPart([[0, 0], [100, 0], [100, 150], [0, 150]], 'Kutu'), id: 'box', quantity: 4 };
    const doc: Document = {
      name: 'two-pairs',
      parts: [part],
      settings: { ...DEFAULT_SETTINGS, materialType: 'roll', materialWidthMm: 1400, clearanceMm: 0, startCorner: 'right-bottom' },
    };
    const scattered: Result = {
      documentRevision: 1,
      solverRevision: 'test',
      seed: '1',
      elapsedSeconds: 0.1,
      usedLengthMm: 150,
      placements: [
        { partId: 'box', copyIndex: 0, xMm: 0, yMm: 0, angleDeg: 0 },
        { partId: 'box', copyIndex: 1, xMm: 100, yMm: 0, angleDeg: 0 },
        { partId: 'box', copyIndex: 2, xMm: 1200, yMm: 0, angleDeg: 0 },
        { partId: 'box', copyIndex: 3, xMm: 1300, yMm: 0, angleDeg: 0 },
      ],
      validation: { status: 'pending', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [] },
    };
    scattered.validation = validate(doc, scattered);
    expect(scattered.validation.status).toBe('passed');

    const compacted = compactValidatedGaps(doc, scattered);
    expect(compacted.validation.status).toBe('passed');
    const span = occupiedSpan(doc, compacted);
    expect(span.widthMm).toBeLessThan(401);
    expect(span.minX).toBeGreaterThan(999);
    expect(span.maxX).toBeCloseTo(1400, 2);
  });

  it('stacks shorter parts into vertical space next to a taller part instead of widening across 1400 mm', () => {
    const tall = { ...newPart([[0, 0], [100, 0], [100, 400], [0, 400]], 'Uzun'), id: 'tall', quantity: 1 };
    const small = { ...newPart([[0, 0], [80, 0], [80, 90], [0, 90]], 'Kisa'), id: 'small', quantity: 3 };
    const doc: Document = {
      name: 'mixed-heights',
      parts: [tall, small],
      settings: { ...DEFAULT_SETTINGS, materialType: 'roll', materialWidthMm: 1400, clearanceMm: 2, startCorner: 'right-bottom' },
    };
    const scattered: Result = {
      documentRevision: 1,
      solverRevision: 'test',
      seed: '1',
      elapsedSeconds: 0.1,
      usedLengthMm: 400,
      placements: [
        { partId: 'tall', copyIndex: 0, xMm: 1300, yMm: 0, angleDeg: 0 },
        { partId: 'small', copyIndex: 0, xMm: 100, yMm: 280, angleDeg: 0 },
        { partId: 'small', copyIndex: 1, xMm: 550, yMm: 40, angleDeg: 0 },
        { partId: 'small', copyIndex: 2, xMm: 950, yMm: 160, angleDeg: 0 },
      ],
      validation: { status: 'pending', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [] },
    };
    scattered.validation = validate(doc, scattered);
    expect(scattered.validation.status).toBe('passed');

    const compacted = compactValidatedGaps(doc, scattered);
    expect(compacted.validation.status).toBe('passed');
    const span = occupiedSpan(doc, compacted);
    // 100 mm tall part + 2 mm clearance + one 80 mm column of 3 stacked small parts = ~182 mm width!
    expect(span.widthMm).toBeLessThan(185);
    expect(span.lengthMm).toBeLessThanOrEqual(400.01);
  });

  it.each(['right-bottom', 'right-top'] as const)('compacts fixed-sheet (Plaka) sparse layouts toward %s corner', startCorner => {
    const part = { ...newPart([[0, 0], [110, 0], [110, 160], [0, 160]], 'PlakaParca'), id: 'sp', quantity: 3 };
    const doc: Document = {
      name: 'sheet-sparse',
      parts: [part],
      settings: { ...DEFAULT_SETTINGS, materialType: 'sheet', materialWidthMm: 1400, materialLengthMm: 1000, clearanceMm: 5, startCorner },
    };
    const y0 = startCorner === 'right-top' ? 840 : 0;
    const raw: Result = {
      documentRevision: 1,
      solverRevision: 'test',
      seed: '1',
      elapsedSeconds: 0.1,
      usedLengthMm: 1000,
      sheetCount: 1,
      placements: [
        { partId: 'sp', copyIndex: 0, xMm: 30, yMm: y0, angleDeg: 0, sheetIndex: 0 },
        { partId: 'sp', copyIndex: 1, xMm: 640, yMm: y0, angleDeg: 0, sheetIndex: 0 },
        { partId: 'sp', copyIndex: 2, xMm: 1290, yMm: y0, angleDeg: 0, sheetIndex: 0 },
      ],
      validation: { status: 'pending', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [] },
    };
    raw.validation = validate(doc, raw);
    expect(raw.validation.status).toBe('passed');

    const compacted = compactValidatedGaps(doc, raw);
    expect(compacted.validation.status).toBe('passed');
    const extents = sheetExtents(doc, compacted);
    expect(extents).toHaveLength(1);
    // 3 * 110 + 2 * 5 = 340 mm occupied width
    expect(extents[0].widthMm).toBeLessThan(341);
    expect(extents[0].lengthMm).toBeCloseTo(160, 1);
    const span = occupiedSpan(doc, compacted);
    expect(span.maxX).toBeCloseTo(1400, 2);
    if (startCorner === 'right-top') expect(span.maxY).toBeCloseTo(1000, 2);
    else expect(span.minY).toBeCloseTo(0, 2);
  });

  it('slides smaller DXF parts deep into concave C-shaped pockets while preserving holes, manual angles, and DXF export', () => {
    const cShape = {
      ...newPart([[0, 0], [200, 0], [200, 200], [0, 200], [0, 160], [150, 160], [150, 40], [0, 40]], 'C-Govde'),
      id: 'c',
      holes: [[[165, 80], [185, 80], [185, 120], [165, 120]] as [number, number][]],
      quantity: 1,
    };
    const insert = {
      ...newPart([[0, 0], [90, 0], [90, 80], [0, 80]], 'IcParca'),
      id: 'ins',
      quantity: 1,
    };
    const doc: Document = {
      name: 'concave-pocket',
      parts: [cShape, insert],
      placements: [
        { partId: 'c', copyIndex: 0, xMm: 1200, yMm: 0, angleDeg: 0, orientationLocked: true },
        { partId: 'ins', copyIndex: 0, xMm: 200, yMm: 60, angleDeg: 0, orientationLocked: true },
      ],
      settings: { ...DEFAULT_SETTINGS, materialType: 'roll', materialWidthMm: 1400, clearanceMm: 2, startCorner: 'right-bottom' },
    };
    const raw: Result = {
      documentRevision: 1,
      solverRevision: 'test',
      seed: '1',
      elapsedSeconds: 0.1,
      usedLengthMm: 200,
      placements: doc.placements!.map(p => ({ ...p })),
      validation: { status: 'pending', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [] },
    };
    raw.validation = validate(doc, raw);
    expect(raw.validation.status).toBe('passed');

    const compacted = compactValidatedGaps(doc, raw);
    expect(compacted.validation.status).toBe('passed');
    const span = occupiedSpan(doc, compacted);
    // Insert slides right inside C-shape's 150 mm deep pocket, so overall width stays 200 mm!
    expect(span.widthMm).toBeCloseTo(200, 1);
    expect(compacted.validation.minClearanceMm!).toBeGreaterThanOrEqual(1.99);

    const dxf = exportDXF(doc, worldParts(doc, compacted), compacted.placements, true);
    const reimported = importDXF(dxf, 'compacted.dxf', { scale: 1, tolerance: 0.01, enclosed: 'holes' });
    expect(reimported.issues ?? []).toEqual([]);
    expect(reimported.document.parts).toHaveLength(2);
  });

  it('prefers narrower occupiedWidthMm when roll usedLengthMm is tied', () => {
    const wide: Result = {
      documentRevision: 1, solverRevision: 'test', seed: '1', elapsedSeconds: 0.1, usedLengthMm: 200,
      placements: [],
      validation: { status: 'passed', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [], occupiedWidthMm: 980 },
    };
    const compact: Result = {
      ...wide,
      validation: { ...wide.validation, occupiedWidthMm: 360 },
    };
    const chosen = selectBestNestingResult({ materialType: 'roll', best: wide, candidate: compact, candidateSolverLength: 200 });
    expect(chosen.accepted).toBe(true);
    expect(chosen.best).toBe(compact);
  });

  it('compacts high-vertex curved shoe-upper DXF contours (1003.dxf) tightly into concave flanks without timing out', () => {
    const originalPostMessage = globalThis.postMessage;
    globalThis.postMessage = () => {};
    try {
      const rawDxf = readFileSync(new URL('../public/examples/test klasoru dxf/1003.dxf', import.meta.url), 'utf8');
      const review = importDXF(rawDxf, '1003.dxf', { scale: 1, tolerance: 0.01, enclosed: 'holes' });
      const part = { ...review.document.parts[0], quantity: 4, rotations: { kind: 'discrete' as const, degrees: [0, 180] } };
      const doc = normalizeDocument({
        name: '1003-sparse-1400',
        parts: [part],
        settings: { ...DEFAULT_SETTINGS, materialType: 'roll', materialWidthMm: 1400, clearanceMm: 0, solverPreset: 'fast', timeLimitSeconds: 10 },
      });
      let bestRaw: Result | undefined;
      wasmRun(solverInput(doc), 5, '42', 0, 'fast', (json: string) => {
        const msg = JSON.parse(json) as Candidate;
        if (msg.type !== 'candidate') return;
        const packed = packResultIntoSheets(doc, candidateResult(doc, msg, '42'));
        const checked = validate(doc, packed);
        if (checked.status === 'passed' && (!bestRaw || packed.usedLengthMm < bestRaw.usedLengthMm)) {
          bestRaw = { ...packed, validation: { ...checked, source: 'local' } };
        }
      });
      expect(bestRaw).toBeDefined();
      const before = occupiedSpan(doc, bestRaw!);
      const compacted = compactValidatedGaps(doc, bestRaw!);
      expect(compacted.validation.status).toBe('passed');
      const after = occupiedSpan(doc, compacted);
      // 4 copies of ~211.7 mm wide curved shoe upper must interlock well below 4 * 211.7 = 846.8 mm.
      expect(after.widthMm).toBeLessThan(before.widthMm - 100);
      expect(after.widthMm).toBeLessThan(760);
      expect(after.maxX).toBeCloseTo(1400, 1);
    } finally {
      globalThis.postMessage = originalPostMessage;
    }
  });

  it.each(['right-bottom', 'right-top'] as const)(
    'interlocks curved shoe-upper parts using allowed 0°/180° rotations in Plaka (sheet) mode (%s)',
    startCorner => {
      const originalPostMessage = globalThis.postMessage;
      globalThis.postMessage = () => {};
      try {
        const rawDxf = readFileSync(new URL('../public/examples/test klasoru dxf/1003.dxf', import.meta.url), 'utf8');
        const review = importDXF(rawDxf, '1003.dxf', { scale: 1, tolerance: 0.01, enclosed: 'holes' });
        const part = { ...review.document.parts[0], quantity: 4, rotations: { kind: 'discrete' as const, degrees: [0, 180] } };
        const doc = normalizeDocument({
          name: `1003-plaka-${startCorner}`,
          parts: [part],
          settings: {
            ...DEFAULT_SETTINGS,
            materialType: 'sheet',
            materialWidthMm: 1400,
            materialLengthMm: 1000,
            startCorner,
            clearanceMm: 0,
            solverPreset: 'fast',
            timeLimitSeconds: 10,
          },
        });
        let bestRaw: Result | undefined;
        wasmRun(solverInput(doc), 5, '42', 0, 'fast', (json: string) => {
          const msg = JSON.parse(json) as Candidate;
          if (msg.type !== 'candidate') return;
          const packed = packResultIntoSheets(doc, candidateResult(doc, msg, '42'));
          const checked = validate(doc, packed);
          if (checked.status === 'passed' && (!bestRaw || (checked.lastSheetRemnantLengthMm ?? 0) > (bestRaw.validation.lastSheetRemnantLengthMm ?? 0))) {
            bestRaw = { ...packed, validation: { ...checked, source: 'local' } };
          }
        });
        expect(bestRaw).toBeDefined();
        const compacted = compactValidatedGaps(doc, bestRaw!);
        expect(compacted.validation.status).toBe('passed');
        const extents = sheetExtents(doc, compacted);
        expect(extents).toHaveLength(1);
        expect(extents[0].widthMm).toBeLessThan(740);
        const span = occupiedSpan(doc, compacted);
        expect(span.maxX).toBeCloseTo(1400, 1);
        if (startCorner === 'right-top') expect(span.maxY).toBeCloseTo(1000, 1);
        else expect(span.minY).toBeCloseTo(0, 1);
      } finally {
        globalThis.postMessage = originalPostMessage;
      }
    },
  );

  it('never rotates orientationLocked placements during Plaka compaction', () => {
    const rawDxf = readFileSync(new URL('../public/examples/test klasoru dxf/1003.dxf', import.meta.url), 'utf8');
    const review = importDXF(rawDxf, '1003.dxf', { scale: 1, tolerance: 0.01, enclosed: 'holes' });
    const part = { ...review.document.parts[0], id: 'locked-part', quantity: 2, rotations: { kind: 'discrete' as const, degrees: [0, 180] } };
    const doc = normalizeDocument({
      name: 'locked-plaka',
      parts: [part],
      placements: [
        { partId: 'locked-part', copyIndex: 0, xMm: 200, yMm: 0, angleDeg: 0, orientationLocked: true, sheetIndex: 0 },
        { partId: 'locked-part', copyIndex: 1, xMm: 1180, yMm: 0, angleDeg: 0, orientationLocked: true, sheetIndex: 0 },
      ],
      settings: { ...DEFAULT_SETTINGS, materialType: 'sheet', materialWidthMm: 1400, materialLengthMm: 1000, clearanceMm: 0, startCorner: 'right-bottom' },
    });
    const raw: Result = {
      documentRevision: 1, solverRevision: 'test', seed: '1', elapsedSeconds: 0.1, usedLengthMm: 1000, sheetCount: 1,
      placements: doc.placements!.map(p => ({ ...p })),
      validation: { status: 'pending', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [] },
    };
    raw.validation = validate(doc, raw);
    expect(raw.validation.status).toBe('passed');

    const compacted = compactValidatedGaps(doc, raw);
    expect(compacted.validation.status).toBe('passed');
    expect(compacted.placements.every(p => p.angleDeg === 0 && p.orientationLocked === true)).toBe(true);
    expect(sheetExtents(doc, compacted)[0].widthMm).toBeLessThan(430);
  });

  it('prefers narrower occupiedWidthMm in Plaka (sheet) mode when sheet count and remnant are tied', () => {
    const wide: Result = {
      documentRevision: 1, solverRevision: 'test', seed: '1', elapsedSeconds: 0.1, usedLengthMm: 1000, sheetCount: 1,
      placements: [],
      validation: { status: 'passed', overlapAreaMm2: 0, maxBoundaryViolationMm: 0, minClearanceMm: null, errors: [], lastSheetRemnantLengthMm: 794.5, occupiedWidthMm: 822 },
    };
    const compact: Result = {
      ...wide,
      validation: { ...wide.validation, occupiedWidthMm: 719 },
    };
    const chosen = selectBestNestingResult({
      materialType: 'sheet',
      best: wide,
      bestSheetSolverLength: 205.5,
      candidate: compact,
      candidateSolverLength: 205.6,
    });
    expect(chosen.accepted).toBe(true);
    expect(chosen.best).toBe(compact);
  });
});
