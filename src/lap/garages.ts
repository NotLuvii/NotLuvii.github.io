/* The pit lane's garages, one per project in content order: where the camera stops at each, and which
   one it is at. Pure; path.ts places the keyframes with these, main.ts marks the list with them. */

/** How long the camera holds square on a garage, in the pit lane's local progress. */
export const HOLD = 0.045;

/** Where the camera arrives at garage i of n, in the pit lane's local progress. */
export const garageSlot = (i: number, n: number) => 0.3 + (i * 0.62) / n;

/** The garage the camera is at: i from halfway after the previous garage's hold to halfway before the
    next one's slot, −1 before the first or after the last (beyond half a gap). */
export function garageAt(local: number, n: number): number {
  if (n <= 0) return -1;
  const halfGap = (0.62 / n - HOLD) / 2;
  const first = garageSlot(0, n) - halfGap;
  const last = garageSlot(n - 1, n) + HOLD + halfGap;
  if (local < first || local >= last) return -1;
  for (let i = 0; i < n - 1; i++) if (local < garageSlot(i, n) + HOLD + halfGap) return i;
  return n - 1;
}
