# The parked car, the swings and the two halves

Asked for by Luvneet on 2026-12-24, after trying the lap with six earlier notes built.

## What was asked

1. No beeps at the start, no downshifts anywhere, and the paddock's song more muffled.
2. Projects are hard to tell apart, and it is hard to tell what each is.
3. The car drops into sector 1 and stays there until the pit lane. The next scroll takes the camera quickly round it
   (no more than half a second) to the part that suits the project. For the next sector the colours change, the car
   stays, and the camera swings again. The car, or its part, fills most of the screen beside an explanation.
4. A clear break between projects and experience.
5. More text that slides, as at the end; and the car itself used as a transition (zooming into it, panning).

## Approaches

- **Swings driven by the scroll.** Simple, but they last as long as the visitor scrolls: they can't be promised to be
  quick. Not taken.
- **Snapping the page from shot to shot.** Quick, but takes the scroll away from the visitor. Not taken.
- **Timed swings at lines in the scroll (built).** The scroll stays native; crossing a line starts a swing of 0.46 s.

## As built

- Ways into a stop (`look/passage.ts`): drop (sector 1, paddock), stay (sectors 2 and 3), drive (pit lane, finish).
- A sector has three panels: the name over the whole car; what it does, beside its part; its track limits.
- `path.ts` marks the shots a swing goes to. Each stretch between two of those has its own path; `swings.ts` says which
  one the camera is in, and blends between them round the car, never through it.
- Parts: the cockpit from the driver's place, with the race ahead; the front wheel off its hub, then the hot brake; the
  onboard camera, with the junction beyond it.
- Between sectors the camera dives into the cockpit, then into a side pod, and the colour changes in the dark there.
- `acts.ts`: "Projects" and "Experience", across the screen during the two falls, then beside the wordmark.
- `glide.ts`: words that travel, shared by the finish, the swings and the two halves.

## What is held by tests

Half a second at most, not through the car, there and back, jumps without a swing (`lap-swings`); the whole car clear of
the name and the part clear of the words on five shapes of screen (`lap-clear`); one half named at a time (`lap-acts`).
