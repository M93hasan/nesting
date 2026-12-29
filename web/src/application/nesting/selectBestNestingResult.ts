import { POLICY, type Document, type Result } from '../../model';

/**
 * Rank validated candidates:
 * - Roll: strictly shorter used length.
 * - Sheet: fewer sheets, then a longer full-width remnant on the last sheet,
 *   then shorter native Sparrow strip length.
 * Returned state is explicit so a rejected candidate cannot mutate the run.
 */
export function selectBestNestingResult(input: {
  materialType: Document['settings']['materialType'];
  best?: Result;
  bestSheetSolverLength?: number;
  candidate: Result;
  candidateSolverLength: number;
}): { accepted: boolean; best?: Result; bestSheetSolverLength?: number } {
  const { materialType, best, bestSheetSolverLength, candidate, candidateSolverLength } = input;
  if (candidate.validation.status !== 'passed') {
    return { accepted: false, best, bestSheetSolverLength };
  }

  const candidateWidth = candidate.validation.occupiedWidthMm;
  const bestWidth = best?.validation.occupiedWidthMm;
  const narrower = candidateWidth !== undefined && bestWidth !== undefined
    && candidateWidth + POLICY.linearMm < bestWidth;

  if (materialType !== 'sheet') {
    const accepted = !best
      || candidate.usedLengthMm + POLICY.linearMm < best.usedLengthMm
      || (Math.abs(candidate.usedLengthMm - best.usedLengthMm) <= POLICY.linearMm
        && (narrower || (candidateWidth === undefined && candidate.usedLengthMm < best.usedLengthMm)));
    return {
      accepted,
      best: accepted ? candidate : best,
      bestSheetSolverLength,
    };
  }

  const sheets = candidate.sheetCount ?? 1;
  const bestSheets = best?.sheetCount ?? 1;
  const remnant = candidate.validation.lastSheetRemnantLengthMm;
  const bestRemnant = best?.validation.lastSheetRemnantLengthMm;
  const remnantDifference = remnant !== undefined && bestRemnant !== undefined
    ? remnant - bestRemnant
    : 0;
  const wider = candidateWidth !== undefined && bestWidth !== undefined
    && bestWidth + POLICY.linearMm < candidateWidth;
  const accepted = !best || sheets < bestSheets
    || (sheets === bestSheets
      && (remnantDifference > POLICY.linearMm
        || (Math.abs(remnantDifference) <= POLICY.linearMm
          && (narrower
            || (!wider && (bestSheetSolverLength === undefined
              || candidateSolverLength + POLICY.linearMm < bestSheetSolverLength
              || (candidateWidth === undefined && candidateSolverLength < bestSheetSolverLength)))))));
  return {
    accepted,
    best: accepted ? candidate : best,
    bestSheetSolverLength: accepted ? candidateSolverLength : bestSheetSolverLength,
  };
}
