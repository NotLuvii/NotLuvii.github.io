import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { about, atWork, chapters, lap, more, pit, pitRecorded, roles, site, thread } from "../src/content";

const manifest = (name: string) => JSON.parse(readFileSync(`public/sequences/${name}/manifest.json`, "utf8"));
const chapter = (id: string) => chapters.find((c) => c.id === id)!;

describe("the captions say what the recordings show", () => {
  const project = (id: string) => pit.find((p) => p.id === id)!;

  it("the F1 simulator: a thousand races, and how often its best driver came out ahead", () => {
    const m = manifest("f1").result;
    expect(m.title).toBe("British Grand Prix, 1,000 times");
    const [odds] = chapter("f1-simulator").moments;
    const best = m.outcomes.findIndex((o: string) => o === "Ayrton Senna");
    expect(m.outcomes[best - 1]).toBe("1");
    expect(m.outcomes[best + 1]).toBe("McLaren 1988");
    expect(odds.text).toContain(`Senna’s 1988 McLaren finishes ahead of the other three in ${m.outcomes[best + 2]} of the races.`);
  });

  it("Lap Delta: the gap, and the corners' reasons", () => {
    const m = manifest("delta").result;
    expect(m.drivers).toEqual(["Lewis Hamilton", "George Russell"]);
    expect(m.answer).toBe("Russell is 0.006 s faster.");
    const [two, , reasons] = chapter("lap-delta").moments;
    expect(two.text).toContain("0.006 s apart");
    expect(m.why.replaceAll("\u00a0", " ")).toContain("0.12 s, is at turns 1 to 4, where Russell arrives 4 km/h faster and leaves 3 km/h faster");
    expect(reasons.text).toBe("Russell gains 0.12 s in turns 1 to 4 by arriving and leaving faster. Hamilton takes it back later in the lap.");
    const rows = m.rows as { name: string; who: string | null }[];
    expect(rows.slice(1).find((r) => r.who)!.who).toBe("HAM");
  });

  it("the thread carries the simulated race's drivers to the real lap's corners", () => {
    for (const d of thread.drivers) expect(manifest("f1").result.outcomes.join(" ")).toContain(d);
    const rows = manifest("delta").result.rows as { name: string; who: string | null }[];
    for (const c of thread.corners) expect(rows.find((r) => r.name === c)?.who, c).toBeTruthy();
    expect(thread.corners).toHaveLength(thread.drivers.length);
  });

  it("the scam detector: 100 out of 100, high risk, five signs", () => {
    const m = manifest("pit").result.scam;
    expect([m.score, m.level, m.issues.length]).toEqual(["100", "High risk", 5]);
    expect(project("scam-detection").shows).toBe("The sample phishing email: five warning signs, 100 out of 100, high risk.");
  });

  it("Resume Analyzer and StockPredict: what their runs answered", () => {
    const m = manifest("pit").result;
    expect(JSON.stringify(m.resume)).toContain("67");
    expect(project("resume-analyzer").shows).toContain("67% of the skills");
    expect(JSON.stringify(m.stock)).toContain("same as today");
    expect(project("stock-predict").shows).toContain("no better than “same as today”");
  });

  it("the vehicle counter credits its clip and states how it counts", () => {
    const c = chapter("vehicle-counter");
    expect(c.credit).toContain("Thomas1313");
    expect(c.credit).toContain("CC BY-SA 4.0");
    expect(c.credit).toContain("same licence");
    expect(c.limitation).toContain("counted twice");
  });
});

describe("the content", () => {
  it("has three chapters, in story order, each with three moments and a limitation", () => {
    expect(chapters.map((c) => c.id)).toEqual(["f1-simulator", "lap-delta", "vehicle-counter"]);
    for (const c of chapters) {
      expect(c.moments).toHaveLength(3);
      expect(c.limitation.length).toBeGreaterThan(40);
      // From which branch of the project, or from the project itself when it has only one.
      expect(c.recorded).toMatch(/(portfolio|redesign)-2026 branch|from the project, /);
    }
  });

  it("opens by naming as many projects as there are, each with its limits stated", () => {
    const all = [...chapters, ...pit];
    const many = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"][all.length];
    expect(site.lede).toContain(`${many} projects`);
    expect(site.description.toLowerCase()).toContain(`${many} projects`);
    for (const p of all) expect(p.limitation.length, p.id).toBeGreaterThan(40);
  });

  it("has three projects in the pit lane, each with what it shows and a limitation", () => {
    expect(pit.map((p) => p.id)).toEqual(["scam-detection", "resume-analyzer", "stock-predict"]);
    for (const p of pit) {
      expect(p.limitation.length).toBeGreaterThan(40);
      expect(p.links![0].href).toMatch(/^https:\/\/github\.com\/NotLuvii\/[\w-]+\/tree\/portfolio-2026$/);
    }
    expect(pitRecorded).toContain("portfolio-2026");
  });

  it("keeps every other project somewhere: the small ones apart, and what was built at work", () => {
    expect(more.map((p) => p.title)).toEqual(["Music stem separator", "Data charting app"]);
    expect(atWork.map((p) => p.title)).toEqual(["Immensa inquiry app", "Monitoring and reporting dashboards", "Sensor management system"]);
  });

  it("only uses figures that come from the resume or the recordings", () => {
    const text = JSON.stringify({ chapters, pit, more, atWork, roles, site });
    const figures = new Set(text.match(/\b\d+(\.\d+)?%/g));
    // 75%, 50% and 40% are on the resume; 43% is the recorded race, 67% the recorded Resume Analyzer run.
    expect([...figures].sort()).toEqual(["40%", "43%", "50%", "67%", "75%"]);
  });

  it("keeps the resume file the links point to", () => {
    expect(existsSync(`public/${site.resume}`)).toBe(true);
  });

  it("keeps the old site's address for the resume, so links to it still work", () => {
    expect(site.resume).toBe("Luvneet_Bamrah_Resume.pdf");
  });
});

describe("the vehicle counter's numbers are the run's", () => {
  const m = JSON.parse(readFileSync("public/sequences/traffic/manifest.json", "utf8"));
  it("credits the clip as its manifest records it", () => {
    const c = chapters.find((c) => c.id === "vehicle-counter")!;
    expect(c.credit).toContain(m.source.author);
    expect(c.credit).toContain(m.source.licence);
    expect(c.credit).toContain(m.source.title);
  });
  it("only ever counts up, frame by frame", () => {
    const counts = m.desktop.counts as { car: number; bus: number; truck: number }[];
    for (let i = 1; i < counts.length; i++) for (const k of ["car", "bus", "truck"] as const) expect(counts[i][k]).toBeGreaterThanOrEqual(counts[i - 1][k]);
    expect(counts[0]).toEqual({ car: 0, bus: 0, truck: 0 });
  });
  it("says how many are worth checking, as the log does", () => {
    const { car, bus, truck } = m.result.final;
    const say = chapters.find((c) => c.id === "vehicle-counter")!.moments[2].text;
    expect(say).toContain(`${parseInt(m.result.check)} of these ${car + bus + truck} are worth checking`);
  });
  it("was counted the way the app counts", () => {
    expect(m.result.model).toBe("yolov8l.pt");
    expect(m.result.tracker).toBe("DeepSORT max_age=30");
    expect(m.result.counting).toBe("each confirmed track ID once");
  });
});

describe("the lap", () => {
  it("the lap's stops are the three chapters in order, between the grid and the finish", () => {
    expect(lap.stops.map((s) => s.id)).toEqual(["grid", ...chapters.map((c) => c.id), "pit-lane", "paddock", "contact"]);
  });

  it("the F1 project's claims are its README's, and it links the repo and the live site", () => {
    const f1 = chapters[0];
    expect(f1.lede).toBe(
      "Puts any Formula 1 driver in any F1 car on any circuit and simulates the race thousands of times, with ratings learned from 1,155 Grands Prix (1950 to Singapore 2026)."
    );
    expect(f1.links.map((l) => l.href)).toEqual(["https://github.com/NotLuvii/F1-Driver-Performance-Indicator/tree/portfolio-2026", "https://notluvii.github.io/F1-Driver-Performance-Indicator/"]);
    expect(about.interests).toContain("an F1 race simulator");
  });
});
