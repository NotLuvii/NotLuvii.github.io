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

/** 0 on a tall screen, whose words stand at its foot, to 1 on one wide enough for them at its side. */
const sideways = (aspect: number) => Math.min(1, Math.max(0, (aspect - 0.9) / 0.4));

/** The vertical field of view a shot of `fov` takes on a screen of `aspect`: as composed on wide ones. A tall
    one opens it up to keep about three fifths of the shot's width; one between (4:3, say) opens it further,
    to keep all of that width and more, since the words take a larger share of it. */
export function frameFov(fov: number, aspect: number): number {
  if (aspect >= COMPOSED) return fov;
  const tight = COMPOSED / aspect;
  const wide = sideways(aspect);
  const open = Math.max(1, tight * 0.62) * (1 - wide) + tight ** 1.6 * wide;
  return Math.min(100, (2 * Math.atan(Math.tan(rad(fov) / 2) * open) * 180) / Math.PI);
}

/** Where the picture's middle goes, in half-frames right and up, for a pose's `shift` (1: words at the left). */
export function frameShift(shift: number, aspect: number): [number, number] {
  // Between a tall screen and a wide one, a little of both.
  const wide = sideways(aspect);
  const further = 1 + 0.7 * Math.max(0, 1 - aspect / COMPOSED);
  return [shift * ASIDE * further * wide, UP * (1 - wide)];
}
