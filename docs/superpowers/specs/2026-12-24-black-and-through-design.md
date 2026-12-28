# Black backgrounds, the parts on the car, and through it

Luvneet's notes of 2026-12-24, on the parked car (`2026-12-24-parked-car-design.md`).

## Asked for

1. The car in the centre of the screen.
2. The "Track limits" view of the wheel did not look right.
3. Between sectors, go into the vent, through the car, out of the exhaust and circle back, not back out of the vent.
4. The pit lane's projects like the sectors': zooming into a part.
5. At the lights, the car faces them.
6. See how a part relates to its project, and leave the part on the car.
7. Fully black backgrounds; a chapter's colour only as an accent.

## Approaches to 6

- **A caption and a line to the part.** What there was. It says the link, but doesn't show it. Not enough alone.
- **A second model beside the part** (a gauge, a chart on a stand). Another thing in the frame, away from the car. Not taken.
- **The project's own evidence drawn in light on the part (built).** Lines and dots, in the project's data where it has some.

## As built

- A project's name stands at the foot, over the whole car in the middle. Its other words are in a column at the left, and
  the part is close up by the middle of the screen, on a wide one; on a tall one it is above the words.
- `set/evidence.ts`: Hamilton's and Russell's real speeds into turn 1 of Austin, over a glowing front brake (`braking.ts`);
  the onboard camera's view, out to the corners of its screen; five lamps on the front wing for the five warning signs of the
  recorded sample; frames closing on the nose; the air over the rear wing leaving five ways. The cockpit needs none: the
  visitor sits in it, with the race ahead.
- `set/through.ts`: a tunnel of light round the camera's own path. In at the cockpit and out of the nose; in at a side pod
  and out where the exhaust goes, over the rear wing.
- The pit lane has two panels a project: its name, then the rest beside its part.
- No haze. The floor is black and only reflects.

## What is held by tests

The car in the middle under a name, the part close up and clear of the words on five shapes of screen (`lap-clear`); each
drawing seen only with its part (`lap-evidence`); most of every chapter's picture black, its hue in the lights
(`e2e/look.spec.ts`); words at 4.5:1 over the moving scene (the same).

## The next notes, the same day

1. "The paddock is the only section where i want a white background": a white room (`set/room.ts`) that comes up from
   below as the car falls into it, dark words over it. Every other set stays on black.
2. The accent lines follow the flow of the car's body lines. They were loose bundles along the floor. Now four lines a side are
   traced off the model (`tools/bodylines.mjs`: the nose's crease and the cockpit's rim, the flank and the pod's shoulder, the
   waist, the ridge behind the airbox) and light runs along them and off the tail (`set/flow.ts`). They are the car's, so
   they fall, turn and launch with it. They go out where the car comes apart.
3. The car looked edited in. It was lit flat and white from the front, in a dark set. Now: long thin strips that run its
   way and are mirrored in the paint, little light on flat sides, the set's colour from behind on both edges, and a paint
   that is half pearl, so that it shows the lights it stands among.
