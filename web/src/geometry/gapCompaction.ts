import type { Document, Placement, Point, Result, Ring } from '../model';
import { bounds, intersects } from './normalize';
import { orientToStartCorner } from './multiSheet';
import { collisionRing, transform, validate } from './validate';

// Conservative post-processing pass: only rigidly translate parts. Never modify
// DXF contours, holes, attached details, copy counts, rotations, mirroring,
// clearance, sheet counts, or accepted roll length. Every compacted candidate
// must pass the independent production validator before it can replace the
// original layout.
const DEFAULT_BUDGET_MS = 400;
const DEFAULT_MAX_COPIES_PER_SHEET = 120;
const SAFETY_EPS_MM = 1e-3;
const BOUNDARY_EPS_MM = 1e-4;
const SLIDE_TOL_MM = 0.05;
const MAX_PASSES = 6;

type Rect = { left: number; bottom: number; right: number; top: number };

// Precomputed flat edge arrays for fast AABB-filtered collision/clearance checks.
type EdgeCache = {
  n: number;
  x1: Float64Array;
  y1: Float64Array;
  x2: Float64Array;
  y2: Float64Array;
  minX: Float64Array;
  minY: Float64Array;
  maxX: Float64Array;
  maxY: Float64Array;
};

export type CompactionOptions = {
  budgetMs?: number;
  maxCopiesPerSheet?: number;
};

function rectOf(ring: Ring): Rect {
  const b = bounds(ring);
  return { left: b[0], bottom: b[1], right: b[2], top: b[3] };
}

function buildEdgeCache(ring: Ring): EdgeCache {
  const n = ring.length;
  const x1 = new Float64Array(n);
  const y1 = new Float64Array(n);
  const x2 = new Float64Array(n);
  const y2 = new Float64Array(n);
  const minX = new Float64Array(n);
  const minY = new Float64Array(n);
  const maxX = new Float64Array(n);
  const maxY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const ax = a[0], ay = a[1], bx = b[0], by = b[1];
    x1[i] = ax; y1[i] = ay; x2[i] = bx; y2[i] = by;
    if (ax < bx) { minX[i] = ax; maxX[i] = bx; } else { minX[i] = bx; maxX[i] = ax; }
    if (ay < by) { minY[i] = ay; maxY[i] = by; } else { minY[i] = by; maxY[i] = ay; }
  }
  return { n, x1, y1, x2, y2, minX, minY, maxX, maxY };
}

function shiftRing(ring: Ring, dx: number, dy: number): Ring {
  return ring.map(([x, y]): Point => [x + dx, y + dy]);
}

function shiftRect(box: Rect, dx: number, dy: number): Rect {
  return {
    left: box.left + dx,
    bottom: box.bottom + dy,
    right: box.right + dx,
    top: box.top + dy,
  };
}

function boxGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, a.left - b.right, b.left - a.right);
  const dy = Math.max(0, a.bottom - b.top, b.bottom - a.top);
  return Math.hypot(dx, dy);
}

function pointInRingShifted(px: number, py: number, ring: Ring, dx: number, dy: number): boolean {
  let inside = false;
  const qx = px - dx, qy = py - dy;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    if (((yi > qy) !== (yj > qy)) && (qx < (xj - xi) * (qy - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function pointSegDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = px - (ax + t * dx);
  const ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

function segmentsCross(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  return intersects([ax, ay], [bx, by], [cx, cy], [dx, dy]);
}

/**
 * Fast AABB-filtered polygon separation check with zero allocations on the hot path.
 * Tests polygon A shifted by (dx, dy) against static polygon B.
 * Returns true iff A+(dx,dy) and B do not intersect, neither contains the other,
 * and their boundary distance is at least minGap.
 */
function polygonsSeparated(
  aRing: Ring, aEdges: EdgeCache, dx: number, dy: number, aBox: Rect,
  bRing: Ring, bEdges: EdgeCache, bBox: Rect,
  minGap: number,
): boolean {
  const pad = minGap;
  const minGapSq = minGap * minGap;
  const checkDist = minGap > 0;

  // Collect only edges of B whose AABB overlaps A's expanded AABB.
  const aMinX = aBox.left - pad, aMaxX = aBox.right + pad;
  const aMinY = aBox.bottom - pad, aMaxY = aBox.top + pad;
  const bMinX = bBox.left - pad, bMaxX = bBox.right + pad;
  const bMinY = bBox.bottom - pad, bMaxY = bBox.top + pad;

  const bActive: number[] = [];
  for (let j = 0; j < bEdges.n; j++) {
    if (bEdges.maxX[j] < aMinX || bEdges.minX[j] > aMaxX ||
        bEdges.maxY[j] < aMinY || bEdges.minY[j] > aMaxY) continue;
    bActive.push(j);
  }

  if (bActive.length > 0) {
    for (let i = 0; i < aEdges.n; i++) {
      const emaxX = aEdges.maxX[i] + dx;
      if (emaxX < bMinX) continue;
      const eminX = aEdges.minX[i] + dx;
      if (eminX > bMaxX) continue;
      const emaxY = aEdges.maxY[i] + dy;
      if (emaxY < bMinY) continue;
      const eminY = aEdges.minY[i] + dy;
      if (eminY > bMaxY) continue;

      const ax1 = aEdges.x1[i] + dx, ay1 = aEdges.y1[i] + dy;
      const ax2 = aEdges.x2[i] + dx, ay2 = aEdges.y2[i] + dy;
      const expMinX = eminX - pad, expMaxX = emaxX + pad;
      const expMinY = eminY - pad, expMaxY = emaxY + pad;

      for (let k = 0; k < bActive.length; k++) {
        const j = bActive[k];
        if (bEdges.maxX[j] < expMinX || bEdges.minX[j] > expMaxX ||
            bEdges.maxY[j] < expMinY || bEdges.minY[j] > expMaxY) continue;

        const bx1 = bEdges.x1[j], by1 = bEdges.y1[j];
        const bx2 = bEdges.x2[j], by2 = bEdges.y2[j];

        if (segmentsCross(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2)) return false;
        if (checkDist) {
          if (
            pointSegDistSq(ax1, ay1, bx1, by1, bx2, by2) < minGapSq ||
            pointSegDistSq(ax2, ay2, bx1, by1, bx2, by2) < minGapSq ||
            pointSegDistSq(bx1, by1, ax1, ay1, ax2, ay2) < minGapSq ||
            pointSegDistSq(bx2, by2, ax1, ay1, ax2, ay2) < minGapSq
          ) {
            return false;
          }
        }
      }
    }
  }

  // Containment check when bounding boxes overlap.
  if (aBox.left <= bBox.right && bBox.left <= aBox.right &&
      aBox.bottom <= bBox.top && bBox.bottom <= aBox.top) {
    if (pointInRingShifted(aRing[0][0] + dx, aRing[0][1] + dy, bRing, 0, 0) ||
        pointInRingShifted(bRing[0][0], bRing[0][1], aRing, dx, dy)) {
      return false;
    }
  }

  return true;
}

function sheetEnergy(
  boxes: Rect[],
  width: number,
  boundaryLength: number,
  fromTop: boolean,
): number {
  const n = boxes.length;
  if (!n) return 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let cornerSum = 0;
  for (const b of boxes) {
    if (b.left < minX) minX = b.left;
    if (b.right > maxX) maxX = b.right;
    if (b.bottom < minY) minY = b.bottom;
    if (b.top > maxY) maxY = b.top;
    const distX = Math.max(0, width - b.right);
    const distY = Math.max(0, fromTop ? boundaryLength - b.top : b.bottom);
    cornerSum += 2 * distY + distX;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  return 100 * n * spanY + 4 * n * spanX + cornerSum;
}

function dedupeNumbers(values: Iterable<number>): number[] {
  const map = new Map<number, number>();
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    const key = Math.round(v * 1000);
    if (!map.has(key)) map.set(key, v);
  }
  return [...map.values()];
}

function normalizeDeg(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

function alternativeAllowedAngles(part: Document['parts'][number], placement: Placement): number[] {
  if (placement.orientationLocked) return [];
  const current = normalizeDeg(placement.angleDeg);
  const pool = part.rotations.kind === 'continuous'
    ? [normalizeDeg(current + 180), normalizeDeg(current + 90), normalizeDeg(current + 270)]
    : [...new Set(part.rotations.degrees.map(normalizeDeg))];
  const others = pool.filter(a => {
    const diff = Math.abs(((a - current) % 360 + 540) % 360 - 180);
    return diff > 0.1;
  });
  // Prefer 180° flip first because concave/tapered shapes interlock best head-to-tail.
  others.sort((a, b) => {
    const da = Math.abs(Math.abs(((a - current) % 360 + 540) % 360 - 180) - 180);
    const db = Math.abs(Math.abs(((b - current) % 360 + 540) % 360 - 180) - 180);
    return da - db;
  });
  return others.slice(0, 3);
}

/**
 * Compact each sheet's placements tightly toward the active start corner
 * (`right-bottom` or `right-top`) across both material axes without lengthening
 * the roll or violating clearance/contour geometry.
 */
export function compactValidatedGaps(
  doc: Document,
  original: Result,
  options?: CompactionOptions,
): Result {
  if (original.validation.status !== 'passed' || original.placements.length < 2) {
    return original;
  }
  const width = doc.settings.materialWidthMm;
  const sheetMode = doc.settings.materialType === 'sheet';
  const boundaryLength = sheetMode
    ? (doc.settings.materialLengthMm ?? 0)
    : original.usedLengthMm;
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(boundaryLength) || boundaryLength <= 0) {
    return original;
  }

  const budgetMs = options?.budgetMs ?? DEFAULT_BUDGET_MS;
  const maxCopiesPerSheet = options?.maxCopiesPerSheet ?? DEFAULT_MAX_COPIES_PER_SHEET;
  const globalDeadline = performance.now() + budgetMs;
  const clearance = Math.max(0, doc.settings.clearanceMm);
  const sep = clearance + SAFETY_EPS_MM;
  const fromTop = doc.settings.startCorner === 'right-top';
  const yCornerDir = fromTop ? 1 : -1;

  const parts = new Map(doc.parts.map(p => [p.id, p] as const));
  const envelopes = new Map<string, Ring>();
  for (const part of doc.parts) {
    envelopes.set(part.id, collisionRing(part));
  }

  const sheetGroups = new Map<number, number[]>();
  for (let i = 0; i < original.placements.length; i++) {
    const sheet = sheetMode ? (original.placements[i].sheetIndex ?? 0) : 0;
    const list = sheetGroups.get(sheet);
    if (list) list.push(i);
    else sheetGroups.set(sheet, [i]);
  }

  const nextPlacements = original.placements.map(p => ({ ...p }));
  let anyMoved = false;

  // In multi-sheet (Plaka) mode, compact the last (often sparse) sheet first
  // and divide the remaining budget fairly so earlier plates cannot starve it.
  const orderedSheets = [...sheetGroups.entries()]
    .filter(([, list]) => list.length >= 2 && list.length <= maxCopiesPerSheet)
    .sort((a, b) => b[0] - a[0]);

  for (let sheetPos = 0; sheetPos < orderedSheets.length; sheetPos++) {
    const globalIndices = orderedSheets[sheetPos][1];
    const now = performance.now();
    if (now > globalDeadline) break;
    const sheetsLeft = orderedSheets.length - sheetPos;
    const deadline = Math.min(globalDeadline, now + (globalDeadline - now) / sheetsLeft);

    const rings: Ring[] = [];
    const edges: EdgeCache[] = [];
    const boxes: Rect[] = [];
    for (const gi of globalIndices) {
      const pl = nextPlacements[gi];
      const base = envelopes.get(pl.partId);
      if (!base || !parts.has(pl.partId)) return original;
      const world = transform(base, pl);
      rings.push(world);
      edges.push(buildEdgeCache(world));
      boxes.push(rectOf(world));
    }

    const baselineMinY = Math.min(...boxes.map(b => b.bottom));
    const baselineMaxY = Math.max(...boxes.map(b => b.top));
    const baselineSpanY = baselineMaxY - baselineMinY;
    const allowedMinY = fromTop
      ? Math.max(0, Math.min(baselineMinY, boundaryLength - baselineSpanY))
      : 0;
    const allowedMaxY = fromTop
      ? boundaryLength
      : Math.min(boundaryLength, Math.max(baselineMaxY, baselineSpanY));

    const withinBaselineSpanY = (idx: number, candidateBox: Rect): boolean => {
      let minY = candidateBox.bottom, maxY = candidateBox.top;
      for (let j = 0; j < boxes.length; j++) {
        if (j === idx) continue;
        if (boxes[j].bottom < minY) minY = boxes[j].bottom;
        if (boxes[j].top > maxY) maxY = boxes[j].top;
      }
      return maxY - minY <= baselineSpanY + 1e-5;
    };

    const isFeasibleShift = (idx: number, dx: number, dy: number): Rect | null => {
      const curBox = boxes[idx];
      const movedBox = shiftRect(curBox, dx, dy);
      const origTol = Math.max(
        BOUNDARY_EPS_MM,
        -curBox.left,
        -curBox.bottom,
        curBox.right - width,
        curBox.top - boundaryLength,
      );
      if (
        movedBox.left < -origTol ||
        movedBox.right > width + origTol ||
        movedBox.bottom < allowedMinY - origTol ||
        movedBox.top > allowedMaxY + origTol ||
        !withinBaselineSpanY(idx, movedBox)
      ) {
        return null;
      }

      const minGap = clearance > 0 ? clearance + SAFETY_EPS_MM : 0;
      const boxTrigger = minGap + 1e-4;
      for (let j = 0; j < boxes.length; j++) {
        if (j === idx) continue;
        if (boxGap(movedBox, boxes[j]) >= boxTrigger) continue;
        if (!polygonsSeparated(rings[idx], edges[idx], dx, dy, movedBox, rings[j], edges[j], boxes[j], minGap)) {
          return null;
        }
      }
      return movedBox;
    };

    const applyMove = (idx: number, dx: number, dy: number, movedBox: Rect) => {
      const gi = globalIndices[idx];
      nextPlacements[gi] = {
        ...nextPlacements[gi],
        xMm: nextPlacements[gi].xMm + dx,
        yMm: nextPlacements[gi].yMm + dy,
      };
      const nextRing = shiftRing(rings[idx], dx, dy);
      rings[idx] = nextRing;
      edges[idx] = buildEdgeCache(nextRing);
      boxes[idx] = movedBox;
      anyMoved = true;
    };

    /**
     * Slide item `idx` along unit vector `(ux, uy)` up to `maxDist`.
     * Uses exponential probe from `0.25 mm` to find the first collision (stopping
     * immediately on collision so it never jumps over an obstacle, unless `allowJump`
     * is true), then binary-searches to exact contour contact within `SLIDE_TOL_MM`.
     */
    const slideAlongVector = (idx: number, ux: number, uy: number, maxDist: number): boolean => {
      if (maxDist <= SLIDE_TOL_MM || performance.now() > deadline) return false;
      const curEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);

      // Quick check: can it move all the way to maxDist?
      let bestDist = 0;
      let bestBox: Rect | null = null;
      const fullBox = isFeasibleShift(idx, ux * maxDist, uy * maxDist);
      if (fullBox) {
        const saved = boxes[idx];
        boxes[idx] = fullBox;
        const nextEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
        boxes[idx] = saved;
        if (nextEnergy < curEnergy - 1e-3) {
          applyMove(idx, ux * maxDist, uy * maxDist, fullBox);
          return true;
        }
      }

      // Exponential sweep to bracket the first contact point.
      let lo = 0;
      let hi = maxDist;
      let step = Math.min(maxDist, Math.max(0.5, maxDist / 32));
      // Start small enough to detect immediate contact without jumping over thin obstacles.
      step = Math.min(step, 4);
      while (step < maxDist) {
        if (performance.now() > deadline) break;
        const moved = isFeasibleShift(idx, ux * step, uy * step);
        if (moved) {
          const saved = boxes[idx];
          boxes[idx] = moved;
          const nextEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
          boxes[idx] = saved;
          if (nextEnergy < curEnergy - 1e-3) {
            bestDist = step;
            bestBox = moved;
          }
          lo = step;
          step = Math.min(maxDist, step * 2);
        } else {
          hi = step;
          break;
        }
      }

      // Binary search between last known feasible `lo` and first blocked `hi`.
      for (let iter = 0; iter < 12; iter++) {
        if (performance.now() > deadline || hi - lo <= SLIDE_TOL_MM) break;
        const mid = (lo + hi) * 0.5;
        const moved = isFeasibleShift(idx, ux * mid, uy * mid);
        if (moved) {
          lo = mid;
          const saved = boxes[idx];
          boxes[idx] = moved;
          const nextEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
          boxes[idx] = saved;
          if (nextEnergy < curEnergy - 1e-3) {
            bestDist = mid;
            bestBox = moved;
          }
        } else {
          hi = mid;
        }
      }

      if (bestBox && bestDist > SLIDE_TOL_MM) {
        applyMove(idx, ux * bestDist, uy * bestDist, bestBox);
        return true;
      }
      return false;
    };

    const tryCornerJumps = (idx: number): boolean => {
      if (performance.now() > deadline) return false;
      const box = boxes[idx];
      const curEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
      const origTol = Math.max(
        BOUNDARY_EPS_MM,
        -box.left,
        -box.bottom,
        box.right - width,
        box.top - boundaryLength,
      );

      let otherMinX = Infinity, otherMaxX = -Infinity, otherMinY = Infinity, otherMaxY = -Infinity;
      let otherCornerSum = 0;
      for (let j = 0; j < boxes.length; j++) {
        if (j === idx) continue;
        const b = boxes[j];
        if (b.left < otherMinX) otherMinX = b.left;
        if (b.right > otherMaxX) otherMaxX = b.right;
        if (b.bottom < otherMinY) otherMinY = b.bottom;
        if (b.top > otherMaxY) otherMaxY = b.top;
        otherCornerSum += 2 * Math.max(0, fromTop ? boundaryLength - b.top : b.bottom) + Math.max(0, width - b.right);
      }

      const rawDxs: number[] = [0, width - box.right];
      const rawDys: number[] = [0, fromTop ? allowedMaxY - box.top : allowedMinY - box.bottom];
      for (let j = 0; j < boxes.length; j++) {
        if (j === idx) continue;
        const b = boxes[j];
        rawDxs.push(b.left - sep - box.right, b.right - box.right, b.left - box.left);
        rawDys.push(b.top + sep - box.bottom, b.bottom - sep - box.top, b.bottom - box.bottom, b.top - box.top);
      }

      const pickDxs = dedupeNumbers(rawDxs)
        .filter(dx => box.left + dx >= -origTol && box.right + dx <= width + origTol)
        .sort((a, b) => b - a)
        .slice(0, 12);
      const pickDys = dedupeNumbers(rawDys)
        .filter(dy => box.bottom + dy >= allowedMinY - origTol && box.top + dy <= allowedMaxY + origTol)
        .sort((a, b) => (b - a) * yCornerDir)
        .slice(0, 12);

      const n = boxes.length;
      const candidates: { dx: number; dy: number; energy: number }[] = [];
      for (const dx of pickDxs) {
        for (const dy of pickDys) {
          if (Math.abs(dx) <= SLIDE_TOL_MM && Math.abs(dy) <= SLIDE_TOL_MM) continue;
          const left = box.left + dx, right = box.right + dx;
          const bottom = box.bottom + dy, top = box.top + dy;
          const spanX = Math.max(otherMaxX, right) - Math.min(otherMinX, left);
          const spanY = Math.max(otherMaxY, top) - Math.min(otherMinY, bottom);
          if (spanY > baselineSpanY + 1e-5) continue;
          const itemCorner = 2 * Math.max(0, fromTop ? boundaryLength - top : bottom) + Math.max(0, width - right);
          const energy = 100 * n * spanY + 4 * n * spanX + otherCornerSum + itemCorner;
          if (energy < curEnergy - 1e-3) {
            candidates.push({ dx, dy, energy });
          }
        }
      }

      candidates.sort((a, b) => a.energy - b.energy);
      for (const cand of candidates.slice(0, 64)) {
        if (performance.now() > deadline) break;
        const moved = isFeasibleShift(idx, cand.dx, cand.dy);
        if (!moved) continue;
        applyMove(idx, cand.dx, cand.dy, moved);
        return true;
      }
      return false;
    };

    const tryAllowedRotationSlide = (idx: number): boolean => {
      if (performance.now() > deadline) return false;
      const gi = globalIndices[idx];
      const origPlacement = nextPlacements[gi];
      const part = parts.get(origPlacement.partId);
      const base = envelopes.get(origPlacement.partId);
      if (!part || !base) return false;
      const altAngles = alternativeAllowedAngles(part, origPlacement);
      if (!altAngles.length) return false;

      const origRing = rings[idx];
      const origEdges = edges[idx];
      const origBox = boxes[idx];
      const origEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);

      let bestEnergy = origEnergy - 1.0;
      let bestState: { placement: Placement; ring: Ring; edgeCache: EdgeCache; box: Rect } | null = null;

      for (const altAngle of altAngles) {
        if (performance.now() > deadline) break;
        const probePlacement: Placement = { ...origPlacement, angleDeg: altAngle };
        const probeRing = transform(base, probePlacement);
        const probeBox = rectOf(probeRing);
        const rotW = probeBox.right - probeBox.left;
        const rotH = probeBox.top - probeBox.bottom;
        if (rotW > width + BOUNDARY_EPS_MM || rotH > baselineSpanY + 1e-5) continue;

        let alignDx = (origBox.left + origBox.right - probeBox.left - probeBox.right) * 0.5;
        let alignDy = (origBox.bottom + origBox.top - probeBox.bottom - probeBox.top) * 0.5;
        if (probeBox.left + alignDx < 0) alignDx = -probeBox.left;
        if (probeBox.right + alignDx > width) alignDx = width - probeBox.right;
        if (probeBox.bottom + alignDy < allowedMinY) alignDy = allowedMinY - probeBox.bottom;
        if (probeBox.top + alignDy > allowedMaxY) alignDy = allowedMaxY - probeBox.top;

        const basePlacement: Placement = {
          ...origPlacement,
          angleDeg: altAngle,
          xMm: origPlacement.xMm + alignDx,
          yMm: origPlacement.yMm + alignDy,
        };
        const baseRing = transform(base, basePlacement);
        const baseEdges = buildEdgeCache(baseRing);
        const baseBox = rectOf(baseRing);

        rings[idx] = baseRing;
        edges[idx] = baseEdges;
        boxes[idx] = baseBox;

        // Find a collision-free starting position (in place, or nudged slightly left).
        let startDx = 0;
        let startBox = isFeasibleShift(idx, 0, 0);
        if (!startBox) {
          for (const pullback of [-15, -35, -60]) {
            if (baseBox.left + pullback < -BOUNDARY_EPS_MM) continue;
            const pulled = isFeasibleShift(idx, pullback, 0);
            if (pulled) {
              startDx = pullback;
              startBox = pulled;
              break;
            }
          }
        }
        if (!startBox) continue;

        let curPlacement = startDx !== 0
          ? { ...basePlacement, xMm: basePlacement.xMm + startDx }
          : basePlacement;
        let curRing = startDx !== 0 ? shiftRing(baseRing, startDx, 0) : baseRing;
        let curEdges = startDx !== 0 ? buildEdgeCache(curRing) : baseEdges;
        let curBox = startBox;
        rings[idx] = curRing;
        edges[idx] = curEdges;
        boxes[idx] = curBox;

        // Binary-search slide along +X and corner Y to exact contour contact.
        const slideRotated = (ux: number, uy: number, maxDist: number) => {
          if (maxDist <= SLIDE_TOL_MM || performance.now() > deadline) return;
          let lo = 0, hi = maxDist;
          let bestD = 0;
          let bestB: Rect | null = null;
          const full = isFeasibleShift(idx, ux * maxDist, uy * maxDist);
          if (full) {
            bestD = maxDist;
            bestB = full;
          } else {
            let step = Math.min(maxDist, Math.min(4, Math.max(0.5, maxDist / 32)));
            while (step < maxDist) {
              if (performance.now() > deadline) break;
              const moved = isFeasibleShift(idx, ux * step, uy * step);
              if (moved) {
                lo = step;
                bestD = step;
                bestB = moved;
                step = Math.min(maxDist, step * 2);
              } else {
                hi = step;
                break;
              }
            }
            for (let iter = 0; iter < 12; iter++) {
              if (performance.now() > deadline || hi - lo <= SLIDE_TOL_MM) break;
              const mid = (lo + hi) * 0.5;
              const moved = isFeasibleShift(idx, ux * mid, uy * mid);
              if (moved) {
                lo = mid;
                bestD = mid;
                bestB = moved;
              } else {
                hi = mid;
              }
            }
          }
          if (bestB && bestD > SLIDE_TOL_MM) {
            curPlacement = {
              ...curPlacement,
              xMm: curPlacement.xMm + ux * bestD,
              yMm: curPlacement.yMm + uy * bestD,
            };
            curRing = shiftRing(curRing, ux * bestD, uy * bestD);
            curEdges = buildEdgeCache(curRing);
            curBox = bestB;
            rings[idx] = curRing;
            edges[idx] = curEdges;
            boxes[idx] = curBox;
          }
        };

        slideRotated(1, 0, Math.max(0, width - curBox.right));
        const maxY = fromTop
          ? Math.max(0, allowedMaxY - curBox.top)
          : Math.max(0, curBox.bottom - allowedMinY);
        slideRotated(0, yCornerDir, maxY);
        slideRotated(1, 0, Math.max(0, width - curBox.right));

        const candEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
        if (candEnergy < bestEnergy) {
          bestEnergy = candEnergy;
          bestState = { placement: curPlacement, ring: curRing, edgeCache: curEdges, box: curBox };
        }
      }

      if (bestState) {
        nextPlacements[gi] = bestState.placement;
        rings[idx] = bestState.ring;
        edges[idx] = bestState.edgeCache;
        boxes[idx] = bestState.box;
        anyMoved = true;
        return true;
      }

      rings[idx] = origRing;
      edges[idx] = origEdges;
      boxes[idx] = origBox;
      return false;
    };

    for (let pass = 0; pass < MAX_PASSES; pass++) {
      if (performance.now() > deadline) break;
      let passChanged = false;

      // Process parts closest to the active start corner first so each part
      // settles tightly against the already-anchored corner cluster.
      const order = boxes
        .map((b, idx) => ({
          idx,
          dist: (width - b.right) + 2 * (fromTop ? boundaryLength - b.top : b.bottom),
        }))
        .sort((a, b) => a.dist - b.dist)
        .map(item => item.idx);

      for (const idx of order) {
        if (performance.now() > deadline) break;

        // 1. Direct corner-gravity slide along +X (interlocks concave shapes past bounding boxes).
        const maxRight = Math.max(0, width - boxes[idx].right);
        if (slideAlongVector(idx, 1, 0, maxRight)) passChanged = true;

        // 2. Direct corner-gravity slide along Y toward the active start corner.
        const maxCornerY = fromTop
          ? Math.max(0, allowedMaxY - boxes[idx].top)
          : Math.max(0, boxes[idx].bottom - allowedMinY);
        if (slideAlongVector(idx, 0, yCornerDir, maxCornerY)) passChanged = true;

        // 3. Diagonal corner-gravity slide (+X, cornerY) for slanted/curved flanks.
        const diagRight = Math.max(0, width - boxes[idx].right);
        const diagY = fromTop
          ? Math.max(0, allowedMaxY - boxes[idx].top)
          : Math.max(0, boxes[idx].bottom - allowedMinY);
        const diagMax = Math.min(diagRight, diagY) * Math.SQRT2;
        if (diagMax > SLIDE_TOL_MM && slideAlongVector(idx, Math.SQRT1_2, yCornerDir * Math.SQRT1_2, diagMax)) {
          passChanged = true;
        }

        // 4. Try allowed discrete/continuous flip rotations (e.g. 0° <-> 180°) to interlock concave shapes.
        if (pass < 2 && globalIndices.length <= 40 && tryAllowedRotationSlide(idx)) {
          passChanged = true;
        }

        // 5. Jump over intermediate parts into open corner pockets (e.g. stacking shorter parts).
        if (tryCornerJumps(idx)) {
          passChanged = true;
          // Follow up a successful jump with a tight slide to exact contour contact.
          const afterRight = Math.max(0, width - boxes[idx].right);
          if (slideAlongVector(idx, 1, 0, afterRight)) passChanged = true;
          const afterY = fromTop
            ? Math.max(0, allowedMaxY - boxes[idx].top)
            : Math.max(0, boxes[idx].bottom - allowedMinY);
          if (slideAlongVector(idx, 0, yCornerDir, afterY)) passChanged = true;
        }
      }

      if (!passChanged) break;
    }
  }

  if (!anyMoved) return original;

  const candidateRaw: Result = { ...original, placements: nextPlacements };
  const anchored = orientToStartCorner(doc, candidateRaw, envelopes);
  const checked = validate(doc, anchored);
  if (checked.status !== 'passed') return original;
  return { ...anchored, validation: { ...checked, source: original.validation.source ?? 'local' } };
}
