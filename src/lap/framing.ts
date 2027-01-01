/* How a shot, composed for a wide screen, sits on any screen: the words take one side (or, on a tall screen,
   the foot), so the picture's middle moves the other way, and a tall screen looks wider so the set still
   fits across it. */

/** The shape the shots are composed for. */
const COMPOSED = 1.6;
/** The golden ratio. */
export const PHI = (1 + Math.sqrt(5)) / 2;
/** How far aside the picture moves, in half-frames, when the words stand at one side of a wide screen. They
    have the smaller golden share of its width (38.2%), and the picture's middle stands in the middle of the
    larger (at 69.1%): 1/φ² of a half-frame from the frame's. */
export const ASIDE = 1 / PHI ** 2;
/** And the same upwards, on a tall one: the words along the foot. */
export const UP = 1 / PHI ** 2;

const rad = (d: number) => (d * Math.PI) / 180;

/** 0 on a tall screen, whose words stand at its foot, to 1 on one wide enough for them at its side. */
const sideways = (aspect: number) => Math.min(1, Math.max(0, (aspect - 0.9) / 0.4));

/** The vertical field of view a shot of `fov` takes on a screen of `aspect`: as composed on wide ones. A tall
    one opens it up to keep about three fifths of the shot's width; one between (4:3, say) opens it further,
    to keep all of that width and more, since the words take a larger share of it. `whole`: how far the whole car is what is
    seen, 0–1: a tall screen leaves some room at both ends of it. */
export function frameFov(fov: number, aspect: number, whole = 0): number {
  if (aspect >= COMPOSED) return fov;
  const tight = COMPOSED / aspect;
  const wide = sideways(aspect);
  const open = Math.max(1, tight * 0.62) * (1 + 0.1 * whole) * (1 - wide) + tight ** 1.6 * wide;
  return Math.min(100, (2 * Math.atan(Math.tan(rad(fov) / 2) * open) * 180) / Math.PI);
}

/** Where the picture's middle goes, in half-frames right and up, for a pose's `shift` (1: words at the left).
    `centre`: how much of a tall screen's move up is taken back, 0–1, while no words stand at its foot. */
export function frameShift(shift: number, aspect: number, centre = 0): [number, number] {
  // Between a tall screen and a wide one, a little of both.
  const wide = sideways(aspect);
  const further = 1 + 0.7 * Math.max(0, 1 - aspect / COMPOSED);
  return [shift * ASIDE * further * wide, UP * (1 - wide) * (1 - centre)];
}

/** Whether the whole car is what is seen, 0–1, from `far` metres off it. */
export const wholeAt = (far: number): number => ((k) => k * k * (3 - 2 * k))(Math.min(1, Math.max(0, (far - 7.5) / 3.5)));
