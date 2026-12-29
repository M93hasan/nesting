import polygonClipping from 'polygon-clipping';
import type { Document, Placement, Point, Result, Ring } from '../model';
import { area, bounds, intersects } from './normalize';
import { orientToStartCorner } from './multiSheet';
import { collisionRing, pointSegmentDistance, transform, validate } from './validate';

// Conservative post-processing pass: only rigidly translate parts. Never modify
// DXF contours, holes, attached details, copy counts, rotations, mirroring,
// clearance, sheet counts, or accepted roll length. Every compacted candidate
// must pass the independent production validator before it can replace the
// original layout.
const DEFAULT_BUDGET_MS = 250;
const DEFAULT_MAX_COPIES_PER_SHEET = 120;
const SAFETY_EPS_MM = 1e-3;
const BOUNDARY_EPS_MM = 1e-4;
const MAX_OVERLAP_MM2 = 1e-4;
const MAX_ANCHOR_PROBES_PER_PART = 48;
const MAX_PASSES = 4;

type Rect = { left: number; bottom: number; right: number; top: number };

export type CompactionOptions = {
  budgetMs?: number;
  maxCopiesPerSheet?: number;
};

function rectOf(ring: Ring): Rect {
  const b = bounds(ring);
  return { left: b[0], bottom: b[1], right: b[2], top: b[3] };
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

function pointInRing(point: Point, ring: Ring): boolean {
  let inside = false;
  const [px, py] = point;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

/** Early-exit polygon edge distance check: returns true iff dist(a, b) >= minGap and no edges cross. */
function ringDistanceAtLeast(a: Ring, b: Ring, minGap: number): boolean {
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const r = b[j], s = b[(j + 1) % b.length];
      if (intersects(p, q, r, s)) return false;
      if (
        pointSegmentDistance(p, r, s) < minGap ||
        pointSegmentDistance(q, r, s) < minGap ||
        pointSegmentDistance(r, p, q) < minGap ||
        pointSegmentDistance(s, p, q) < minGap
      ) {
        return false;
      }
    }
  }
  return true;
}

function overlapArea(a: Ring, b: Ring): number {
  const clipped = polygonClipping.intersection([a], [b]);
  let total = 0;
  for (const poly of clipped) {
    total += Math.abs(area(poly[0]));
    for (let h = 1; h < poly.length; h++) total -= Math.abs(area(poly[h]));
  }
  return total;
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
  const deadline = performance.now() + budgetMs;
  const clearance = Math.max(0, doc.settings.clearanceMm);
  const sep = clearance + SAFETY_EPS_MM;
  const fromTop = doc.settings.startCorner === 'right-top';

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

  for (const globalIndices of sheetGroups.values()) {
    if (globalIndices.length < 2 || globalIndices.length > maxCopiesPerSheet) continue;
    if (performance.now() > deadline) break;

    const rings: Ring[] = [];
    const boxes: Rect[] = [];
    for (const gi of globalIndices) {
      const pl = nextPlacements[gi];
      const base = envelopes.get(pl.partId);
      if (!base || !parts.has(pl.partId)) return original;
      const world = transform(base, pl);
      rings.push(world);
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

    const canPlaceItem = (idx: number, dx: number, dy: number): { ring: Ring; box: Rect } | null => {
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

      const closeNeighbors: number[] = [];
      const minSafeBoxGap = clearance > 0 ? clearance + SAFETY_EPS_MM : SAFETY_EPS_MM;
      for (let j = 0; j < boxes.length; j++) {
        if (j === idx) continue;
        if (boxGap(movedBox, boxes[j]) < minSafeBoxGap) {
          closeNeighbors.push(j);
        }
      }

      const movedRing = shiftRing(rings[idx], dx, dy);
      for (const j of closeNeighbors) {
        const gap = boxGap(movedBox, boxes[j]);
        if (clearance > 0) {
          const reqGap = Math.max(1e-4, clearance - SAFETY_EPS_MM);
          if (!ringDistanceAtLeast(movedRing, rings[j], reqGap)) return null;
          if (gap === 0 && (pointInRing(movedRing[0], rings[j]) || pointInRing(rings[j][0], movedRing))) {
            return null;
          }
        } else {
          if (ringDistanceAtLeast(movedRing, rings[j], 1e-4)) {
            if (gap === 0 && (pointInRing(movedRing[0], rings[j]) || pointInRing(rings[j][0], movedRing))) {
              return null;
            }
          } else {
            try {
              if (overlapArea(movedRing, rings[j]) > MAX_OVERLAP_MM2) return null;
            } catch {
              return null;
            }
          }
        }
      }
      return { ring: movedRing, box: movedBox };
    };

    const applyMove = (idx: number, dx: number, dy: number, moved: { ring: Ring; box: Rect }) => {
      const gi = globalIndices[idx];
      nextPlacements[gi] = {
        ...nextPlacements[gi],
        xMm: nextPlacements[gi].xMm + dx,
        yMm: nextPlacements[gi].yMm + dy,
      };
      rings[idx] = moved.ring;
      boxes[idx] = moved.box;
      anyMoved = true;
    };

    const slideAlongVector = (idx: number, ux: number, uy: number, maxDist: number): boolean => {
      if (maxDist <= 0.02 || performance.now() > deadline) return false;
      const curEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
      const brackets: number[] = [];
      for (let step = 0.5; step < maxDist; step *= 2) brackets.push(step);
      brackets.push(maxDist);

      let bestDist = 0;
      let bestMoved: { ring: Ring; box: Rect } | null = null;
      let firstBlocked = maxDist;
      let foundBlocked = false;

      for (const dist of brackets) {
        if (performance.now() > deadline) break;
        const moved = canPlaceItem(idx, ux * dist, uy * dist);
        if (moved) {
          const saved = boxes[idx];
          boxes[idx] = moved.box;
          const nextEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
          boxes[idx] = saved;
          if (nextEnergy < curEnergy - 1e-3) {
            bestDist = dist;
            bestMoved = moved;
          }
        } else if (dist > bestDist && !foundBlocked) {
          firstBlocked = dist;
          foundBlocked = true;
        }
      }

      if (foundBlocked && firstBlocked - bestDist > 0.05) {
        let lo = bestDist, hi = firstBlocked;
        for (let iter = 0; iter < 8; iter++) {
          if (performance.now() > deadline || hi - lo <= 0.05) break;
          const mid = (lo + hi) * 0.5;
          const moved = canPlaceItem(idx, ux * mid, uy * mid);
          if (moved) {
            const saved = boxes[idx];
            boxes[idx] = moved.box;
            const nextEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
            boxes[idx] = saved;
            if (nextEnergy < curEnergy - 1e-3) {
              lo = mid;
              bestDist = mid;
              bestMoved = moved;
              continue;
            }
          }
          hi = mid;
        }
      }

      if (bestMoved && bestDist > 0.02) {
        applyMove(idx, ux * bestDist, uy * bestDist, bestMoved);
        return true;
      }
      return false;
    };

    let currentEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);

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
        const box = boxes[idx];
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
          rawDxs.push(
            b.left - sep - box.right,
            b.right - box.right,
            b.left - box.left,
            b.right + sep - box.left,
          );
          rawDys.push(
            b.top + sep - box.bottom,
            b.bottom - sep - box.top,
            b.bottom - box.bottom,
            b.top - box.top,
          );
        }

        const validDxs = dedupeNumbers(rawDxs).filter(
          dx => box.left + dx >= -origTol && box.right + dx <= width + origTol,
        );
        const validDys = dedupeNumbers(rawDys).filter(
          dy => box.bottom + dy >= allowedMinY - origTol && box.top + dy <= allowedMaxY + origTol,
        );

        // Retain 0, corner-ward extremes, and local neighbor adjustments.
        const pickDxs = dedupeNumbers([
          0,
          width - box.right,
          ...[...validDxs].sort((a, b) => b - a).slice(0, 18),
          ...[...validDxs].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 6),
        ]).filter(dx => box.left + dx >= -origTol && box.right + dx <= width + origTol);

        const yCornerDir = fromTop ? 1 : -1;
        const pickDys = dedupeNumbers([
          0,
          fromTop ? allowedMaxY - box.top : allowedMinY - box.bottom,
          ...[...validDys].sort((a, b) => (b - a) * yCornerDir).slice(0, 18),
          ...[...validDys].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 6),
        ]).filter(dy => box.bottom + dy >= allowedMinY - origTol && box.top + dy <= allowedMaxY + origTol);

        const n = boxes.length;
        const candidates: { dx: number; dy: number; energy: number; axisOnly: boolean }[] = [];
        for (const dx of pickDxs) {
          for (const dy of pickDys) {
            if (Math.abs(dx) <= 0.02 && Math.abs(dy) <= 0.02) continue;
            const left = box.left + dx, right = box.right + dx;
            const bottom = box.bottom + dy, top = box.top + dy;
            const spanX = Math.max(otherMaxX, right) - Math.min(otherMinX, left);
            const spanY = Math.max(otherMaxY, top) - Math.min(otherMinY, bottom);
            if (spanY > baselineSpanY + 1e-5) continue;
            const itemCorner = 2 * Math.max(0, fromTop ? boundaryLength - top : bottom) + Math.max(0, width - right);
            const energy = 100 * n * spanY + 4 * n * spanX + otherCornerSum + itemCorner;
            if (energy < currentEnergy - 1e-3) {
              candidates.push({ dx, dy, energy, axisOnly: Math.abs(dx) <= 1e-6 || Math.abs(dy) <= 1e-6 });
            }
          }
        }

        candidates.sort((a, b) => a.energy - b.energy);
        // Guarantee best 1D axis slides remain reachable even if many 2D pairs rank ahead.
        const top2d = candidates.slice(0, MAX_ANCHOR_PROBES_PER_PART - 8);
        const topAxis = candidates.filter(c => c.axisOnly).slice(0, 8);
        const probeSet = new Map<string, { dx: number; dy: number; energy: number }>();
        for (const c of [...top2d, ...topAxis].sort((a, b) => a.energy - b.energy)) {
          const key = `${Math.round(c.dx * 1000)}:${Math.round(c.dy * 1000)}`;
          if (!probeSet.has(key)) probeSet.set(key, c);
        }

        for (const cand of probeSet.values()) {
          if (performance.now() > deadline) break;
          const moved = canPlaceItem(idx, cand.dx, cand.dy);
          if (!moved) continue;
          applyMove(idx, cand.dx, cand.dy, moved);
          currentEnergy = cand.energy;
          passChanged = true;
          break;
        }

        // Continuous concave pocket refinement toward the right edge and active corner Y edge.
        const maxRight = Math.max(0, width - boxes[idx].right);
        if (slideAlongVector(idx, 1, 0, maxRight)) {
          currentEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
          passChanged = true;
        }
        const maxCornerY = fromTop
          ? Math.max(0, allowedMaxY - boxes[idx].top)
          : Math.max(0, boxes[idx].bottom - allowedMinY);
        if (slideAlongVector(idx, 0, yCornerDir, maxCornerY)) {
          currentEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
          passChanged = true;
        }
        const diagMax = Math.min(maxRight, maxCornerY) * Math.SQRT1_2;
        if (diagMax > 0.05 && slideAlongVector(idx, Math.SQRT1_2, yCornerDir * Math.SQRT1_2, diagMax)) {
          currentEnergy = sheetEnergy(boxes, width, boundaryLength, fromTop);
          passChanged = true;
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
