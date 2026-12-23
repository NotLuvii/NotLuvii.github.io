# New projects, real interfaces, and a car that drives between sections

Luvneet's notes (23 December 2026): not a fan of the projects shown: make new ones or pick others, fix weak
interfaces and record them in use; the transitions need work: "I like the lines zooming past on each section,
perhaps we could move the car (and those lines) to each section". Models and sounds are on offer. They
approved the line-up and transition below ("Build it"). Nothing goes on GitHub before they have seen it.

## Line-up

| Stop | Project | Work | Car part |
| --- | --- | --- | --- |
| Sector 1 | F1 Driver Performance Indicator | Leads. Tidy interface, record a race replay | Whole car, then its cockpit |
| Sector 2 | Lap Delta (new) | Two drivers' qualifying laps, corner by corner, and why | Front wheel |
| Sector 3 | Vehicle counter | A report page: video, live counts, a log of each vehicle | Whole car, boxed |
| Pit lane | Scam detector (keeps the live checker) | Record again | Front wing |
| Pit lane | Resume Analyzer | Better interface, record again | Nose |
| Pit lane | StockPredict | New interface, record | Rear wing |

Immensa's app, the dashboards and the sensor system go to the full-experience sheet; the charting app and the
stem separator stay on the basic page only. All facts come from the repos. Each tool keeps its known
limitation. Working copies: `Documents/Portfolio projects/`, a branch `portfolio-2026` in each.

## Lap Delta

React + TypeScript + Vite, static, no server. Data: OpenF1, saved by a script for the 2026 qualifying
sessions, so it works offline and never hits a rate limit. Method, shown in the interface:
1. Each lap's positions are projected on one line round the circuit, giving time against distance.
2. Each car's clock is lined up on the official sector lines, then the lap is fitted to the official sector
   times exactly. What had to be corrected is shown as the margin of error.
3. The lap is cut at its corners (official numbers); each piece has a gain or loss and its reasons: braking
   point, slowest speed, back to full throttle, top speed. A difference smaller than the data can resolve is
   not given as a reason.

## The drive

Between two sections the car drives there. With the scroll, both ways:
1. The part clicks home; the car pulls away and the wheels turn.
2. The camera drops behind and beside it; the light lines that lie on each set's floor stretch and stream
   past at track level, with lamps and posts going by, blurred by speed.
3. A gantry passes over: behind it everything is the next section's colour.
4. The nose dips under braking and the car stops on its marks; the next part comes off.
The radial burst goes. The speed readout follows the car. Reduced motion, the tiers and every budget as now.
