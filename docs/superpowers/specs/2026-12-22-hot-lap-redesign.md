# Hot lap, rebuilt: the critique and the new design

Luvneet's brief (22 December 2026): the lap works but looks "AI made". The distant scenery is bland, there
is too much background and not enough foreground, and some sections are walls of text. Photography isn't
the focus: developer skills and a passion for motorsport are.

## What the study found

Sixty positions of ysuriadesign.co and sixty of ours, same size, same graphics card (22 December 2026;
40 of the reference's 60 are usable, the rest caught it before its canvas had started).

| Measured over the whole scroll | Reference | Ours |
| --- | --- | --- |
| Average brightness (0–1) | 0.20 | 0.08 |
| Nearly black pixels | 12% | 44% |
| Area that is lit | 53% | 16% |
| Area with strong colour | 57% | 11% |
| Change from one position to the next | 0.16 | 0.04 |
| Words on screen, median / most | 52 / 83 | 158 / 220 |

(The reference's word count includes its hidden-from-view page text where it is visible to the DOM; ours is
all on screen.)

### Where ours falls short

1. **Nothing to look at.** For most of the lap the only lit thing is a lime stripe. Props are grey boxes of
   13–50 KB, small and far away.
2. **The background is the subject.** Low-poly trees, a horizon and slabs sit where the reference has haze.
   Distance shows every shortcut; closeness hides them.
3. **One picture, seven times.** Every chapter is a dark road and a stripe. Neighbouring positions differ a
   quarter as much as the reference's.
4. **Text walls.** Three times the reference's words. The paddock is a résumé in a column.
5. **The commonest generated look of 2026:** near-black with one acid accent, small capitals above each
   heading, middle dots between facts, a bold system font.
6. **It says "racing game", not "engineer who loves racing".** No car; the F1 simulator, the best proof of
   both, is one line in a list.
7. **Chapter changes** only fade a tint. The place never changes, so nothing arrives.

### What other sites and articles say

- Landonorris.com (OFF+BRAND): one detailed object, the helmet, owns the frame; type is large and has a
  voice; colour floods whole screens.
- Lusion, Igloo: one material study, close, beautifully lit, very few words.
- Bruno Simon: the site itself is the proof of skill, and the car is what people remember.
- An Awwwards juror's three tests: the still frames look made on purpose; motion is directed; it is fast.
- Articles on generated design agree on the cause (defaults taken instead of choices made) and the fix:
  decide type, colour and layout from the subject.

## The new design

**One idea: a racing car, taken apart to show how it works.** Luvneet's line is "software that shows its
work". The car is the constant; each chapter is a close, lit set around it, and near the end it opens up and
the skills are pinned to its parts.

### Rules

- **No horizon and no scenery.** Behind every set: coloured haze. Anything not worth seeing close isn't there.
- **Something large and detailed fills at least a third of every frame.**
- **One bold hue per chapter, from the timing screen and the marshals' flags,** not from taste: red (start
  lights), yellow (caution), blue (the pit wall's screens), green (go), purple (fastest lap), white (the
  garage), and dawn at the finish.
- **At most about 60 words on screen,** the header included: a headline and a sentence. The rest is one
  click away in a sheet, or on something in the scene (a screen, a pit board, a timing board), and always
  in the page's HTML.
- **Light trails replace the painted stripe:** the long-exposure trails of tail lights, in the chapter's hue.
- **Chapters change inside light.** On the last and first moments of a chapter the camera runs down a tunnel
  of trails that floods the frame from one hue to the next; the set changes behind it, at any scroll speed.

### Type and colour

Archivo, one variable family with a width axis: expanded for headlines, as on car numbers and pit boards;
normal for text. Sentence case. No small capitals above headings, no middle dots. Text #f4f1ea on the scene;
the accent is the chapter's hue.

### Sets

| Stop | Set | Hue | Text on screen | Moved to a sheet or the scene |
| --- | --- | --- | --- | --- |
| Grid | The car, head-on and low, five start lights behind it, wet asphalt | red | Greeting, one line, two buttons | |
| Scam detector | A trackside LED wall behind a fence, warning panels flashing | yellow | Headline, one sentence, Try it; then its limit | The three moments, credits, code |
| Resume Analyzer | The pit wall: a bank of screens and the timing tower of skills | blue | The same shape | The same |
| Vehicle counter | A security camera close to the lens, watching cars with boxes round them | green | The same, with the totals | The same |
| Pit lane | The F1 simulator on a big screen beside the car, then a pit board per project | purple | One project at a time | Each project's sheet |
| Paddock | A timing board of roles; then the car opens, skills pinned to its parts | white | One role at a time; then how I work | Every point of every role |
| Finish | The car from behind, rain light on, into the dawn | orange | Availability, email, links | |

### The car

"2004 Ferrari F2004" by Dave Love SketchFab, CC BY 4.0. The licence covers the model, not the marks on it:
every sponsor, the prancing horse and the tobacco branding come off, and it is repainted in an original
livery (bone white over black, the chapter's colour as light, "Bamrah" on the wing). Credited in the README.

### What stays

The words and facts, content.ts as their one source, the basic page, the sheets, the scam checker, the
loader, the quality tiers, the watchdog, the fallbacks, the sound, and every budget.

## Build order

1. The car: strip, repaint, split into parts, compress.
2. The stage: haze, wet mirror floor, light rig, trails, dust, the tunnel between chapters.
3. The sets, one at a time, each compared with the reference beside it.
4. The page: type, panels, sheets, one project and one role at a time, pins.
5. Tests, budgets, frame rates, a fresh review, new screenshots.

Done when: words on screen are 60 or fewer at the median; the lit and coloured areas are at least three
times today's; no frame has a horizon; every earlier budget still holds.
