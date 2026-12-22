/* How a shot, composed for a wide screen, sits on any screen: the words take one side (or, on a tall screen,
   the foot), so the picture's middle moves the other way, and a tall screen looks wider so the set still
   fits across it. */

/** The shape the shots are composed for. */
const COMPOSED = 1.6;
/** How far aside the picture moves, in half-frames, when the words stand at one side of a wide screen. */
export const ASIDE = 0.4;
/** And how far up, on a tall one. */
export const UP = 0.3;

const rad = (d: number) => (d * Math.PI) / 180;

/** The vertical field of view a shot of `fov` takes on a screen of `aspect`: as composed on wide ones; on
    narrower ones, opened up to keep about three fifths of the shot's width. */
export function frameFov(fov: number, aspect: number): number {
  if (aspect >= COMPOSED) return fov;
  const open = Math.max(1, (COMPOSED / aspect) * 0.62);
  return Math.min(100, (2 * Math.atan(Math.tan(rad(fov) / 2) * open) * 180) / Math.PI);
}

/** Where the picture's middle goes, in half-frames right and up, for a pose's `shift` (1: words at the left). */
export function frameShift(shift: number, aspect: number): [number, number] {
  // Between a tall screen and a wide one, a little of both.
  const wide = Math.min(1, Math.max(0, (aspect - 0.9) / 0.4));
  return [shift * ASIDE * wide, UP * (1 - wide)];
}
