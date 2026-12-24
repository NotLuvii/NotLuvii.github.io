# The drop, and what the paddock gets right

Luvneet's notes (23 December 2026): the gates vanish instead of fading; "how about we drop the car for a
transition, instead of just driving it"; their own music, muffled, and their own V10 and effects; the paddock
"just feels right", so find out why and bring it to the other sections; compare with ysuriadesign.co again.
They approved the plan below ("Build it"). Nothing goes on GitHub before they have seen it.

## Approaches to the transition

1. **Drop every time.** Simple, and by the fourth it is a habit.
2. **Drop and drive (chosen).** Falls into Sectors 1, 2, 3 and the paddock; drives where a car drives: into the
   pit lane and out to the grid for the finish. No two neighbours feel the same for long.
3. **Cut in the dark.** Cheapest, and it throws away the continuous shot.

## The drop

Follows the scroll both ways, over the same 1.4 screens as the drive:
1. The floor opens under the car, which hangs a moment, wheels drooping, and falls.
2. The light lines stream upwards past it. The next section's colour rises from below; halfway it is dark.
3. The next floor comes up. The car lands on its tyres 0.3 screens past the line.
4. The landing runs in real time, as the launch does: the body sinks on its suspension and settles, a ring of
   light goes out over the floor and spray (dust in the white room) is thrown up.
5. Then the parts come off and the words show, when they do now.
The readout shows the real speed of a 60 m fall at most: 123 km/h. No gantry: nothing to drive under.

## Why the paddock feels right, measured

| | Paddock | Sectors 1–3 |
| --- | --- | --- |
| Camera's turn round the car while reading | 23° a screen | 4–11° a screen |
| Share of the reading that is nearly still | 1% | 13–63% |
| Light on the car | neutral, soft, from above | the section's hue, and lamps close enough to glare |
| Things to look at besides the words | the car | car, screen, label, trails, glare |
| Words and car | apart | often over each other |

So, in the three sectors (and the light in the pit lane):
- The camera walks round the car all through the reading, at 15° a screen or more.
- Neutral light shapes the car. The hue stays in the haze, the floor, the lines and the car's own line.
- One thing at a time: the project's recording plays beside its first words, then its screen goes up; the
  limitation is read with the car alone.
- The words' side of the frame stays clear of the car (tests/lap-clear.test.ts, extended).

## Depth

Close to the lens, soft: a pit wall's edge, a stack of tyres, a catch fence's post. One or two a section, in
the frame's edge away from the words, passed by as the camera walks. Not in the paddock, which is right as it
is. Not on the low tier, which has no blur.

## The paddock floats (asked for 2026-12-24)

Luvneet: "i want the car to "float" mid air in the paddock section". It brakes as it falls and stops 0.85 m off
the floor, level, its shadow under it; no bounce, spray or thud. It drifts slowly in its own time (5 cm, about 1.5
degrees) while it is read and taken apart, and touches down as it pulls away. The car keeps its place and the
floor stops short of it, so the camera, the words and the skills' lines stay as they were.

## Sound

`Documents/Portfolio sounds` holds the originals under fixed names; a script makes the site's copies. A
file that isn't there leaves the sound made here in its place. The song streams through the chapter's low-pass,
kept low enough to stay muffled the whole lap; the engine's loops follow the speed. Nothing is fetched before
"Start with sound". Every file's source and licence goes in the README.

## Unchanged

Words and facts, the basic page, sheets, tiers, watchdog, fallbacks and budgets (JS under 300 KB, 60 fps on
desktop, 30 on a mid-range phone).
