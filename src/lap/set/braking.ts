/* What Lap Delta's own recording compares, as it stands on the front wheel: the best qualifying laps of Lewis Hamilton
   and George Russell in Austin, on the way into turn 1. From the project's data (public/data/11392.json there, from
   OpenF1, CC BY-NC-SA 4.0): the speed in km/h and the time in milliseconds at every 10 m of the lap. */

/** Metres into the lap of the first of them, and from one to the next. */
export const FIRST = 440;
export const STEP = 10;

/** `color`: as in the recording, in linear light. */
export const LAPS = [
  {
    driver: "Lewis Hamilton",
    color: [0.88, 0.063, 0.115],
    speed: [294, 291, 288, 284, 280, 278, 275, 272, 269, 264, 255, 229, 201, 183, 162, 142, 123, 113, 101, 94, 88, 87, 95, 106, 117, 129, 141, 156, 168],
    time: [5503, 5627, 5753, 5880, 6009, 6139, 6271, 6405, 6540, 6677, 6818, 6968, 7141, 7333, 7548, 7793, 8076, 8390, 8741, 9124, 9534, 9963, 10371, 10737, 11067, 11365, 11636, 11883, 12108],
  },
  {
    driver: "George Russell",
    color: [0, 0.68, 0.467],
    speed: [303, 301, 299, 296, 294, 290, 287, 284, 269, 252, 234, 214, 195, 169, 152, 133, 118, 109, 100, 93, 87, 90, 98, 110, 119, 133, 145, 157, 169],
    time: [5465, 5585, 5707, 5830, 5955, 6081, 6208, 6337, 6470, 6613, 6765, 6932, 7115, 7321, 7557, 7825, 8131, 8471, 8840, 9236, 9653, 10074, 10468, 10818, 11133, 11419, 11676, 11913, 12133],
  },
] as const;

/** Where a lap is, as a place in its list (with a fraction), `ms` into it. */
export function placeAt(times: readonly number[], ms: number): number {
  const i = times.findIndex((t) => t > ms);
  if (i < 0) return times.length - 1;
  return i === 0 ? 0 : i - 1 + (ms - times[i - 1]) / (times[i] - times[i - 1]);
}
/** The speed at a place in the list. */
export function speedAt(speeds: readonly number[], place: number): number {
  const i = Math.min(speeds.length - 2, Math.floor(place));
  return speeds[i] + (speeds[i + 1] - speeds[i]) * (place - i);
}

/** The telemetry's own rate, about four samples a second: what the tool really has to go by. */
export const SAMPLE = 250;
export const samples = (times: readonly number[]): number[] => {
  const out: number[] = [];
  for (let ms = Math.ceil(times[0] / SAMPLE) * SAMPLE; ms <= times[times.length - 1]; ms += SAMPLE) out.push(placeAt(times, ms));
  return out;
};
