/**
 * Everything the story says, in one place. Every fact comes from Luvneet's resume (the previous site's
 * content files) or from the app repos; nothing here is invented. The page's HTML is generated from this
 * at build time (src/render.ts), so it is all readable without JavaScript.
 */

const GH = "https://github.com/NotLuvii";
/** The branch each project's present version is on, and the recordings are of. */
const BRANCH = "portfolio-2026";

export const site = {
  name: "Luvneet Bamrah",
  role: "Software engineer",
  city: "Fredericton",
  region: "New Brunswick",
  regionShort: "NB",
  email: "luvneetbamrah@gmail.com",
  github: `${GH}`,
  linkedin: "https://www.linkedin.com/in/luvneet-bamrah-157281214",
  resume: "Luvneet_Bamrah_Resume.pdf",
  url: "https://notluvii.github.io",
  title: "Software that shows its work.",
  lede: "I build software that shows its work. Here are six projects, each with how it works and where it falls short.",
  description:
    "Luvneet Bamrah, a software engineer in Fredericton, New Brunswick. Six projects, each with how it works and where it falls short, from an F1 race simulator to a scam detector.",
  /** What the image in a link's preview shows. */
  shareAlt: "A white racing car on the grid under five red start lights. Luvneet Bamrah: Software that shows its work.",
  availability: "Open to software engineering roles building web apps and data tools.",
};

export type Moment = { title: string; text: string; still: string; alt: string };

export type Chapter = {
  id: string;
  sequence: string;
  name: string;
  /** What it is, in a few words. */
  kind: string;
  year: string;
  headline: string;
  lede: string;
  /** What it does, and its limit, each in about fifteen words, for the lap: the whole of both is in its sheet. */
  short: string;
  shortLimit: string;
  moments: [Moment, Moment, Moment];
  recorded: string;
  links: { label: string; href: string }[];
  limitation: string;
  credit?: string;
};

export const chapters: Chapter[] = [
  {
    id: "f1-simulator",
    sequence: "f1",
    name: "F1 Driver Performance Indicator",
    kind: "F1 race simulator",
    year: "2026",
    headline: "It runs the race a thousand times.",
    lede: "Puts any Formula 1 driver in any F1 car on any circuit and simulates the race thousands of times, with ratings learned from 1,155 Grands Prix (1950 to Singapore 2026).",
    short: "Any driver, any car, any circuit. Rated from 1,155 Grands Prix.",
    shortLimit: "To the ratings, a win by a lap looks the same as a win by a second.",
    moments: [
      {
        title: "The odds",
        text: "Four champions and their cars at Silverstone, a thousand times. Senna’s 1988 McLaren finishes ahead of the other three in 43% of the races.",
        still: "f1-1",
        alt: "The simulator’s results: Ayrton Senna on top with 43 percent, then Max Verstappen, Lewis Hamilton and Michael Schumacher, with how each driver’s races end and how they do against each other.",
      },
      {
        title: "The race",
        text: "One race from lights to flag on the track map, with the pit stops, safety cars and retirements it had.",
        still: "f1-2",
        alt: "The replay at the chequered flag: a map of Silverstone beside the finishing order.",
      },
      {
        title: "On board",
        text: "The same race in 3D, from behind any of the cars.",
        still: "f1-3",
        alt: "The replay’s chase camera behind Ayrton Senna’s car on the track, with its speed, its gear and the gaps to the cars around it.",
      },
    ],
    recorded: `Recorded from the project’s ${BRANCH} branch, December 2026. An unofficial project, not associated with Formula 1.`,
    links: [
      { label: "Code on GitHub", href: `${GH}/F1-Driver-Performance-Indicator/tree/${BRANCH}` },
      { label: "Live site", href: "https://notluvii.github.io/F1-Driver-Performance-Indicator/" },
    ],
    limitation:
      "Finishing orders can’t tell a win by a lap from a win by a second, so cars that crushed their rivals, like the 1988 McLaren, are rated closer to the next best than they really were.",
  },
  {
    id: "lap-delta",
    sequence: "delta",
    name: "Lap Delta",
    kind: "Qualifying lap comparison",
    year: "2026",
    headline: "It finds where the time went.",
    lede: "Pick two drivers from a 2026 qualifying session. It lines up their best laps and shows where one gains time on the other, corner by corner, and why.",
    short: "Lines up two qualifying laps and shows who gains, corner by corner, and why.",
    shortLimit: "About four samples a second, so the smallest gains are marked too close to call.",
    moments: [
      {
        title: "Two laps",
        text: "Hamilton against Russell in Austin. After a whole lap, 0.006 s apart.",
        still: "delta-1",
        alt: "Lap Delta comparing Lewis Hamilton and George Russell in Austin: Russell is 0.006 seconds faster. The circuit is coloured by who gains in each part.",
      },
      {
        title: "The gap",
        text: "Both laps run side by side, and the gap between them opens and closes.",
        still: "delta-2",
        alt: "Both cars part of the way round the circuit, over their speed traces and the gap between them.",
      },
      {
        title: "The reasons",
        text: "Russell gains 0.12 s in turns 1 to 4 by arriving and leaving faster. Hamilton takes it back later in the lap.",
        still: "delta-3",
        alt: "The list of corners, each with who gains there, by how much and why.",
      },
    ],
    recorded: "Recorded from the project, December 2026. Data from OpenF1 (CC BY-NC-SA 4.0), with corner numbers from MultiViewer. An unofficial project, not associated with Formula 1.",
    links: [{ label: "Code on GitHub", href: `${GH}/Lap-Delta` }],
    limitation:
      "The telemetry has about four samples a second, one every 20 m at 300 km/h, so a gain smaller than the laps’ own error is marked too close to call. Tyres, rain and track temperature aren’t accounted for.",
  },
  {
    id: "vehicle-counter",
    sequence: "traffic",
    name: "Vehicle counter",
    kind: "Counts traffic in video",
    year: "2025",
    headline: "It shows what it counted.",
    lede: "YOLOv8 finds the cars, buses and trucks in traffic video, DeepSORT follows each one from frame to frame, and a log lists every vehicle it counted, with a picture.",
    short: "Finds each car, bus and truck, follows it, and logs it with a picture.",
    shortLimit: "A vehicle whose tracking ID switches can be counted twice.",
    moments: [
      {
        title: "Found",
        text: "Each car, bus and truck the model finds gets a box, a number and a line in the log.",
        still: "traffic-1",
        alt: "The vehicle counter’s page: video of a Montreal intersection with a numbered box on each vehicle, the totals so far, and a log with a picture of each one.",
      },
      {
        title: "Followed",
        text: "The tracker follows each vehicle from frame to frame under one ID, and it’s the IDs that are counted. Pick one in the log to see it.",
        still: "traffic-2",
        alt: "One car picked in the log, its box bright as it crosses the intersection and the other boxes dimmed.",
      },
      {
        title: "Counted",
        text: "The log says where the count may be wrong: 77 of these 143 are worth checking, most seen too briefly or perhaps counted twice.",
        still: "traffic-3",
        alt: "The end of the clip: the totals of cars, buses and trucks, and the log showing only the ones worth checking, each with its reason.",
      },
    ],
    recorded: "Recorded from the project, December 2026.",
    credit:
      "Video: “Intersection Pie-IX-Sherbrooke” by Thomas1313, CC BY-SA 4.0, via Wikimedia Commons. This recording of it is shared under the same licence.",
    links: [{ label: "Code on GitHub", href: `${GH}/Traffic-Detection/tree/${BRANCH}` }],
    limitation:
      "It counts each confirmed track once, so a vehicle whose tracking ID switches can be counted twice, and one the model mislabels is counted under the wrong type.",
  },
];

/** The thread between chapters: the same signal, new evidence. */

/**
 * The opening's greeting: the name turns, through random characters, into each phrase in turn and back.
 * Each phrase is from the resume or the site. Screen readers get the label, which doesn't change.
 */
export const greeting = {
  lead: "Hi, I am",
  phrases: ["Luvneet.", "a front end developer.", "a problem solver.", "a software engineer."],
  label: "Hi, I am Luvneet Bamrah: a front end developer, a problem solver and a software engineer.",
};

export const thread = {
  drivers: ["Senna", "Verstappen", "Hamilton", "Schumacher"],
  corners: ["Turns 1 to 4", "Turn 12", "Turns 13 to 14", "Turns 15 to 16"],
  toDelta: "From simulated races to real laps.",
  toTraffic: "Same idea, everyday cars: a junction in Montreal.",
};

export type Project = { title: string; year?: string; kind: string; summary: string; note?: string; links?: { label: string; href: string }[] };

/** A project in the pit lane: its recording is one of the three moments of the "pit" sequence, in this order. */
export type PitProject = Project & {
  id: string;
  /** What it does, in about fifteen words, for the lap. */
  short: string;
  /** What its part of the recording shows, and that in words for its still. */
  shows: string;
  alt: string;
  limitation: string;
  /** It runs on the page itself. */
  tryIt?: boolean;
};

export const pit: PitProject[] = [
  {
    id: "scam-detection",
    title: "Scam detector",
    year: "2026",
    kind: "Personal project",
    summary: "Paste a suspicious email, text message, listing or link. Every warning sign it finds adds points, up to 100, and it lists each one behind the score.",
    short: "Paste a suspicious message. It adds up the warning signs and lists every one.",
    shows: "The sample phishing email: five warning signs, 100 out of 100, high risk.",
    alt: "The scam detector with a sample phishing email, its suspicious phrases underlined, stamped High risk beside a score of 100 and the five warning signs with their points.",
    limitation:
      "Rule-based only: keyword and pattern lists, with no machine learning or live threat data. New wording can slip through, and a safe message that uses an urgent phrase can be flagged.",
    links: [{ label: "Code on GitHub", href: `${GH}/Fraud-Detection-Tool/tree/${BRANCH}` }],
    tryIt: true,
  },
  {
    id: "resume-analyzer",
    title: "Resume Analyzer",
    year: "2024",
    kind: "Personal project",
    summary: "Compares a resume with a job posting. It marks each skill the posting names as found or missing, and quotes the line of the resume that shows it.",
    short: "Marks each skill a job posting names as found or missing, and quotes the proof.",
    shows: "My own resume against a sample posting written for the demo: 67% of the skills it asks for, weighted by how often it names each one.",
    alt: "Resume Analyzer showing 67 percent: Python, SQL, Power BI, REST, React and AWS highlighted as found, each with a quote from the resume, and Docker and Kubernetes marked as missing.",
    limitation: "It looks for names on a fixed list, so it misses a skill written another way, like Postgres for PostgreSQL, and any skill that isn’t on it.",
    links: [{ label: "Code on GitHub", href: `${GH}/Resume-Analyze/tree/${BRANCH}` }],
  },
  {
    id: "stock-predict",
    title: "StockPredict",
    year: "2024",
    kind: "Personal project",
    summary: "Guesses a stock’s next close, then shows how good its last 60 guesses were. It also tracks a portfolio, with its volatility and Sharpe ratio.",
    short: "Guesses a stock’s next close, then shows how good its last 60 guesses were.",
    shows: "Apple, looked up on December 23, 2026: the guess was no better than “same as today”, and the page says so.",
    alt: "StockPredict showing a year of Apple’s closing price with a guess for the next close, a note that it does no better than “same as today”, and a small portfolio beside it.",
    limitation: "It uses nothing but past prices: no news, no earnings. On most stocks it does no better than assuming tomorrow’s price will be today’s. It isn’t advice.",
    links: [{ label: "Code on GitHub", href: `${GH}/StockPredictor/tree/${BRANCH}` }],
  },
];
/** How the pit lane's projects were recorded. */
export const pitRecorded = `Recorded from each project’s ${BRANCH} branch, running locally, December 2026.`;

/** A project in full, for whoever opens it. Every fact is from its repository: its README, its code or its tests. */
export type Detail = {
  /** What it is for, and what it gives you. */
  about: string[];
  /** How it works, in the order it happens. */
  steps: { title: string; text: string }[];
  /** How it is known to work. */
  checked?: string;
  /** What else it can't do, after its main limitation. */
  limits: string[];
  built: string[];
};

export const details: Record<string, Detail> = {
  "f1-simulator": {
    about: [
      "A result only tells you how a driver did in the car they had. This separates the two, so any driver can be put in a car they never raced.",
      "Pick the drivers, their cars, a circuit and the weather. It gives the odds that each one wins, reaches the podium or retires, and replays one of the races on a map or from inside a car. It all runs in the browser, with no server.",
    ],
    steps: [
      { title: "Separate the driver from the car", text: "Over 40,000 race and qualifying results become scores for where each driver finished in that field. A regression with more than 4,400 terms splits every score between the driver, the car, the team, age and experience. Teammates share a car, so comparing them is what tells the two apart." },
      { title: "Rate them for rain, and for each era", text: "83 wet races give drivers a rating in the rain. They also get one for how well they suited each of 15 generations of F1 car. For a generation they never raced in, it’s estimated from the most similar ones they did." },
      { title: "Measure the circuits", text: "Each of the 39 circuits has its own lap time, pit lane loss, tyre wear and chance of rain, and a measure of how hard it is to overtake there." },
      { title: "Run the race, lap by lap", text: "Qualifying, the start, fuel, tyres, traffic, pit stops, safety cars, rain, crashes and breakdowns. Then it runs the whole race again, a thousand times unless you choose otherwise, and counts how often each result came up." },
    ],
    checked: "I compared it with eight real pairs of teammates, in the cars they shared. How often one finished ahead of the other came within 4.7 percentage points of the real season, on average. Its tests also give it made-up seasons with known answers and check that it finds them.",
    limits: [
      "Ratings from the 1950s are the least certain, because the data names a car’s maker and not the team that entered it.",
      "How the 15 generations of car differ is a judgment call, written down in the code so it can be argued with.",
    ],
    built: ["Python", "NumPy", "pandas", "SciPy", "Streamlit", "JavaScript", "Web Workers", "three.js", "Blender"],
  },
  "lap-delta": {
    about: [
      "Two qualifying laps can end thousandths of a second apart and still be driven differently. This shows where each driver was faster, and what they did to be.",
      "It covers 21 circuits of the 2026 season. The laps are saved as small files, so the comparison runs in the browser, with no server.",
    ],
    steps: [
      { title: "Put both laps on one line", text: "A car’s position arrives only a few times a second. Every lap is placed on one line round the circuit, so 300 m into the lap is the same spot for both drivers." },
      { title: "Set the clocks", text: "Each car’s telemetry clock is slightly out. Every car crosses the timing lines at the same places, so the clocks are moved until they agree with the official times. A lap that is still more than 0.12 s out is left out." },
      { title: "Cut the lap at its corners", text: "It’s cut at its fastest points, so each piece holds a corner, its braking and its exit. What’s left is a subtraction: who gained there, and how much." },
      { title: "Find the reason", text: "It looks for later braking, more speed at the slowest point, full throttle sooner, and more speed in or out. A difference under 15 m or 3 km/h is never given as a reason, because the data can’t tell it apart." },
    ],
    checked: "Its tests run the alignment and the comparison on made-up laps with known answers. Each real lap is also fitted to its three official sector times, so the gap is exact at the end of every sector.",
    limits: ["It compares each driver’s best lap only. Two rounds of 2026 are left out, because their corner positions aren’t published."],
    built: ["React", "TypeScript", "Vite", "Vitest", "Python"],
  },
  "vehicle-counter": {
    about: [
      "Give it a traffic video and it counts the cars, buses and trucks. Counting this way makes mistakes, so it also gives you a report to check the count with.",
      "The report plays the video with a box on each vehicle, shows the totals as they grow, and keeps a log with a picture of every vehicle it counted.",
    ],
    steps: [
      { title: "Find them", text: "YOLOv8 looks at each frame of the video and marks every car, bus and truck it sees." },
      { title: "Follow them", text: "DeepSORT links those marks from one frame to the next, so each vehicle keeps one ID as it moves. It holds on to a vehicle it has lost sight of for up to 30 frames." },
      { title: "Count them once", text: "Each confirmed ID is counted once, under the type it was first confirmed as. There’s no line to cross: every vehicle tracked anywhere in the picture counts." },
      { title: "Say where it may be wrong", text: "The log flags a vehicle that may have been counted twice, one that mostly looked like another type, and one in view for under half a second. The totals stay as counted." },
    ],
    checked: "Its tests cover the log, each kind of flag, the boxes drawn on the video and how its frame rate is read. They run without the model.",
    limits: [],
    built: ["Python", "YOLOv8", "DeepSORT", "OpenCV", "JavaScript", "HTML", "CSS"],
  },
  "scam-detection": {
    about: [
      "Many scams use the same tricks: a rush, a greeting with no name, a link that isn’t what it seems. This looks for them and shows you each one it found, so you can judge for yourself.",
      "It checks emails, text messages, listings and links. The checks run in the browser, with no account.",
    ],
    steps: [
      { title: "Say what you have", text: "An email, a text message, a listing and a link each have rules of their own." },
      { title: "Look for the warning signs", text: "In an email: urgent wording, generic greetings, lookalike addresses, shortened links, and requests for passwords or card details. In a listing: wire transfers, paying in advance, and moving the conversation to another app." },
      { title: "Read a link without opening it", text: "It compares the address with a list of official shopping and payment sites. Then it looks for misspelled brands, a brand’s name placed in front of another site’s, unusual endings, and links without HTTPS." },
      { title: "Add up the points", text: "Each sign adds its points, up to 100, and the list shows how many each one added. For an email, 40 is medium risk and 70 is high." },
    ],
    limits: ["A link is judged by its address alone. A small optional server can fetch a listing’s page and check its words too, but some sites block that."],
    built: ["JavaScript", "HTML", "CSS", "Node.js", "Express", "Cheerio"],
  },
  "resume-analyzer": {
    about: [
      "Paste a job posting and add a resume, as a PDF or a Word file. It shows which of the skills the posting asks for are in the resume, and where.",
      "It runs as a web page, and there’s a desktop version with drag and drop and charts.",
    ],
    steps: [
      { title: "Read the resume", text: "It takes the text out of the PDF or Word file." },
      { title: "Find the skills", text: "It looks for 329 technical and soft skills by name. One that is also an everyday word, like Go, React or Express, only counts when it’s written as a name." },
      { title: "Weigh each one", text: "A skill the posting names three times counts three times as much as one it names once. The score is the share of that weight the resume covers." },
      { title: "Show the evidence", text: "Every skill is marked as found or missing, with its weight, and each one found comes with the line of the resume that shows it. It suggests interview questions for the posting too." },
    ],
    checked: "Its tests cover how skills are matched, how the score is worked out, the web page’s answer and the desktop version.",
    limits: ["A scanned resume is a picture, so there’s no text in it to read. An unusual layout can also be read badly."],
    built: ["Python", "Flask", "PyMuPDF", "python-docx", "Tkinter", "JavaScript", "HTML", "CSS"],
  },
  "stock-predict": {
    about: [
      "A price prediction means little without its record. This one shows the two together, so you can see whether the guess is worth anything.",
      "It also tracks a portfolio in the currency you choose: what it’s worth now, the gain on what was paid, how much it swings in a year, and its return for that risk.",
    ],
    steps: [
      { title: "Learn one stock", text: "Each stock gets a model of its own, a random forest trained on its last two years of daily prices when you open it." },
      { title: "Guess the next close", text: "It uses three things known when the market closes: the day’s move, how jumpy the week was, and how far the price is from its monthly average." },
      { title: "Replay the last 60 trading days", text: "For each one, it sees only the days before, makes its guess, and is marked against what happened. The range shown round the next guess is wide enough for eight in ten of those misses." },
      { title: "Compare it with no guess at all", text: "The same days are marked for the simplest guess there is: the same price as today. If the model doesn’t beat that by more than luck would, the page says so." },
    ],
    checked: "Its tests use made-up prices. They check that a past guess never uses the days after it, and that random prices don’t earn it any praise.",
    limits: [],
    built: ["Python", "Flask", "scikit-learn", "pandas", "NumPy", "yfinance", "JavaScript", "HTML", "CSS"],
  },
};

/** What each project found in its recording, drawn large on its page. Every figure is the recording's own
    (public/sequences/<name>/manifest.json; tests/project-pages.test.ts compares them). */
export type Found = { title: string; note: string } & (
  | { /** One bar each. */ kind: "bars"; rows: { name: string; detail?: string; value: number; said: string }[] }
  | { /** Who gains, to the left or to the right; `to`: which of `sides`, or null when it is too close to call. */ kind: "sides"; sides: [string, string]; rows: { name: string; gain: number; said: string; to: 0 | 1 | null }[] }
  | { /** A mark each, some of them filled. */ kind: "count"; of: number; marked: number; key: [string, string] }
  | { /** Points that add up, to a limit. */ kind: "sum"; rows: { name: string; points: number }[]; limit: number; total: string }
  | { /** Skills, each as wide as the posting makes it. */ kind: "skills"; rows: { name: string; times: 1 | 2; found: boolean }[]; key: [string, string] }
);
export const found: Record<string, Found> = {
  "f1-simulator": {
    kind: "bars",
    title: "Who finished ahead, over 1,000 races",
    note: "Four champions at Silverstone, each in a car they raced. How often each one beat the other three.",
    rows: [
      { name: "Ayrton Senna", detail: "McLaren 1988", value: 43, said: "43%" },
      { name: "Max Verstappen", detail: "Red Bull 2023", value: 22, said: "22%" },
      { name: "Lewis Hamilton", detail: "Mercedes 2020", value: 22, said: "22%" },
      { name: "Michael Schumacher", detail: "Ferrari 2004", value: 13, said: "13%" },
    ],
  },
  "lap-delta": {
    kind: "sides",
    title: "Who gained, corner by corner",
    note: "Hamilton against Russell in Austin. They trade time all the way round, and Russell ends the lap 0.006 s ahead.",
    sides: ["Hamilton gains", "Russell gains"],
    rows: [
      { name: "Turns 1 to 4", gain: 0.12, said: "0.12 s", to: 1 },
      { name: "Turns 5 to 9", gain: 0.04, said: "±0.04 s", to: null },
      { name: "Turn 11", gain: 0.05, said: "±0.05 s", to: null },
      { name: "Turn 12", gain: 0.07, said: "0.07 s", to: 0 },
      { name: "Turns 13 to 14", gain: 0.11, said: "0.11 s", to: 0 },
      { name: "Turns 15 to 16", gain: 0.11, said: "0.11 s", to: 0 },
      { name: "Turn 19", gain: 0.08, said: "0.08 s", to: 1 },
      { name: "Turn 20", gain: 0.02, said: "±0.02 s", to: null },
    ],
  },
  "vehicle-counter": {
    kind: "count",
    title: "143 counted, 77 to check",
    note: "One minute at a junction in Montreal. The log gives its reason beside each one that may be wrong, and the totals stay as counted.",
    of: 143,
    marked: 77,
    key: ["Worth checking", "Nothing to flag"],
  },
  "scam-detection": {
    kind: "sum",
    title: "How the sample email gets to 100",
    note: "Five warning signs, each with its points. They add up to 125, and the score stops at 100.",
    limit: 100,
    total: "The most a score can be",
    rows: [
      { name: "Urgent wording: “immediately”", points: 15 },
      { name: "Urgent wording: “click here to restore”", points: 15 },
      { name: "A greeting with no name: “Dear Customer”", points: 20 },
      { name: "A lookalike address: “paypal-secure”", points: 25 },
      { name: "Asks for sensitive details, or a click", points: 50 },
    ],
  },
  "resume-analyzer": {
    kind: "skills",
    title: "67% of what the posting asks for",
    note: "My own resume against a sample posting. A skill the posting names twice is twice as wide, and counts twice.",
    key: ["Found in the resume", "Not in the resume"],
    rows: [
      { name: "Python", times: 2, found: true },
      { name: "SQL", times: 2, found: true },
      { name: "Power BI", times: 1, found: true },
      { name: "REST", times: 1, found: true },
      { name: "React", times: 1, found: true },
      { name: "AWS", times: 1, found: true },
      { name: "Docker", times: 1, found: false },
      { name: "Kubernetes", times: 1, found: false },
      { name: "Communication", times: 1, found: false },
      { name: "Problem solving", times: 1, found: false },
    ],
  },
  "stock-predict": {
    kind: "bars",
    title: "Its guess missed by more than no guess",
    note: "Apple, looked up on December 23, 2026: the average miss over 60 trading days. It called the direction right on 24 of the last 60 trading days, so the page tells you not to trade on it.",
    rows: [
      { name: "Its own guess", value: 4.13, said: "$4.13" },
      { name: "“Same as today”", value: 3.77, said: "$3.77" },
    ],
  },
};

/** Smaller ones, on the basic page only. */
export const more: Project[] = [
  {
    title: "Music stem separator",
    year: "2025",
    kind: "Personal project",
    summary: "Splits songs into vocal, drum, bass and other stems with Demucs, with Spotify integration.",
    note: "Private repository",
  },
  {
    title: "Data charting app",
    year: "2024",
    kind: "Course project, CS3035",
    summary: "A JavaFX line-chart editor with summary statistics, built on MVC.",
    links: [
      { label: "Code on GitHub", href: `${GH}/CS3035-Individual-Graphing-Project` },
      { label: "Video demo on YouTube", href: "https://youtu.be/qHmMMeWLiNo" },
    ],
  },
];

/** What was built at work, told with the experience: none of it can be shown running. */
export const atWork: Project[] = [
  {
    title: "Immensa inquiry app",
    year: "2024",
    kind: "Professional app",
    summary:
      "An Android app for sales inquiries about 3D-printed industrial parts: one form for the part, material, files, criticality and testing, sent as one structured email.",
    links: [{ label: "Code on GitHub", href: `${GH}/Mobile-app` }],
  },
  {
    title: "Monitoring and reporting dashboards",
    kind: "Professional project",
    summary:
      "Reduced troubleshooting effort by 40% by improving monitoring views, interface clarity and system transparency, with root-cause fixes for data display issues.",
    note: "Code not public",
  },
  {
    title: "Sensor management system",
    kind: "Professional project",
    summary: "Sensor health in one place, automated fault detection, role-based access and real-time status views.",
    note: "Code not public",
  },
];

export type Role = { organization: string; about?: string; title: string; period: string; place: string; points: string[]; /** The point the lap shows (all of them are in its sheet). */ headline: number; /** That point's number, large, and what it is of. The number is in the point too. */ figure?: { value: string; of: string } };

export const roles: Role[] = [
  {
    organization: "AiKnod",
    about: "AI-powered education platform",
    title: "Developer",
    period: "Feb 2026 – Aug 2026",
    place: "Remote",
    points: [
      "Built tutoring, assessment and personalized-learning features in React and TypeScript, on asynchronous REST APIs for misconception detection, concept recommendations and AI feedback.",
      "Implemented multi-step assessment logic: answer validation, follow-up questions and correctness tracking.",
      "Diagnosed defects across the UI, API integrations and business logic, adding error handling and polling that improved stability.",
    ],
    headline: 0,
  },
  {
    organization: "SafeTrack",
    about: "University rideshare management, built by a team",
    title: "Front end developer",
    period: "Sep 2024 – Apr 2025",
    place: "Fredericton, NB",
    points: [
      "Built real-time tracking and monitoring workflows on AWS API Gateway WebSockets, streaming live driver and location updates.",
      "Increased route data accuracy by 75% through systematic data validation and alignment of system logic.",
      "Turned safety and stakeholder requirements into functional specifications and components.",
    ],
    headline: 1,
    figure: { value: "75%", of: "more accurate route data" },
  },
  {
    organization: "Immensa Tech",
    title: "Developer",
    period: "Jan 2024 – May 2024",
    place: "Remote",
    points: [
      "Replaced a manual email report with scheduled SQL notifications and Databricks outputs built into generated reports.",
      "Wrote SQL to check report figures against source systems and trace discrepancies to their root cause.",
      "Reduced delivery delays by 50% by optimizing front-end workflows and presenting data more clearly.",
    ],
    headline: 2,
    figure: { value: "50%", of: "shorter delivery delays" },
  },
];

export const education = {
  school: "University of New Brunswick",
  degree: "BSc, Software Engineering",
  date: "May 2025",
  place: "Fredericton, NB",
  coursework: "System analysis and project management, statistics, operating systems, cybersecurity, discrete mathematics.",
};

export const about = {
  interests:
    "Most of my work sits where software meets data: validating it, finding the defects that let it go wrong, and writing things down so a fix stays fixed. Outside work I build my own tools: an F1 race simulator, a tool that compares qualifying laps, a vehicle counter for traffic video, a stock tracker with charts and a price prediction, and a music stem separator.",
  approach: [
    { point: "Check figures against their source, and trace a discrepancy to its root cause.", short: "Check figures against their source.", from: "work on reports" },
    { point: "Show the reasons behind a score, so it can be checked rather than trusted.", short: "Show the reasons behind a score.", from: "the scam detector" },
    { point: "Make missing information visible instead of leaving a blank.", short: "Make missing information visible.", from: "the inquiry app" },
    { point: "Add tests when I come back to code.", short: "Add tests when I come back to code.", from: "Resume Analyzer" },
  ],
  skills: [
    { group: "Frontend", items: ["React", "TypeScript", "JavaScript", "HTML", "CSS"] },
    { group: "Data and automation", items: ["SQL", "MySQL", "Python", "Databricks", "Power BI", "Pandas", "NumPy"] },
    { group: "APIs and cloud", items: ["REST APIs", "Node.js", "Express", "Flask", "AWS API Gateway", "WebSockets"] },
    { group: "Engineering practices", items: ["Git", "testing and debugging", "root-cause analysis", "requirements gathering"] },
  ],
  alsoUsed: ["Java", "Kotlin (Android)", "C#", "C++", "C", "TensorFlow/Keras", "OpenCV"],
};

/** The words both pages put around the facts: headings, buttons, links and notes. No new facts. */
export const labels = {
  seeWork: "See the work",
  resume: "Resume",
  pdf: "(PDF)",
  resumePdf: "Resume (PDF)",
  scroll: "Scroll",
  newTab: "(opens in a new tab)",
  skipToWork: "Skip to the work",
  mainNav: "Main",
  work: "Work",
  alsoBuilt: "Also built",
  builtAtWork: "Built at work",
  experience: "Experience",
  about: "About",
  contact: "Contact",
  howIWork: "How I work",
  skills: "Skills",
  coursework: "Coursework:",
  alsoUsed: "Also:",
  from: "From",
  knownLimitation: "Known limitation",
  writeEmail: "Write an email",
  copyEmail: "Copy email address",
  copied: "Copied",
  copiedStatus: "Email address copied to your clipboard.",
  copyFailed: "Couldn’t copy automatically. Select the address above and copy it.",
  pauseMotion: "Pause motion",
  playMotion: "Play motion",
  backToTop: "Back to top",
  linkedin: "LinkedIn",
  github: "GitHub",
} as const;

/** The footer's line, from the facts above. */
export const footer = `${site.name}, ${site.role.toLowerCase()} in ${site.city}, ${site.region}.`;

/** The vehicle counter's classes, as its tally names them. */
export const counter = { car: "Cars", bus: "Buses", truck: "Trucks", final: "Counted by the end of the clip" } as const;

export type CheckKind = "phishing" | "sms" | "listing" | "link";
/** "Try it on your own text": the checker's words. The samples, levels and messages are the scam
    detector's own (its README's samples, its result screen's wording). */
export const checkerCopy = {
  title: "Try it on your own text",
  note: "The tool’s own rules, copied from its source and running in your browser. Nothing is sent anywhere.",
  kindsLabel: "What are you checking?",
  inputLabel: "Text to check",
  empty: "Paste something, or",
  sample: "try a sample",
  noScript: "The checker needs JavaScript. The picture above shows the tool itself.",
  kinds: {
    phishing: {
      tab: "Email",
      placeholder: "Paste an email to check",
      sample:
        "Dear Customer, Your account has been suspended due to unusual activity.\nVerify your identity immediately: https://paypal-secure.com/verify-now\nClick here to restore access. Do not ignore this message.",
    },
    sms: {
      tab: "Text",
      placeholder: "Paste a text message to check",
      sample: "URGENT: Your bank detected unusual activity. Confirm now: https://bit.ly/xy7z\nReply YES to secure your account.",
    },
    listing: {
      tab: "Listing",
      placeholder: "Paste a listing to check",
      sample: "iPhone 15 Pro - brand new, must sell today. Moving overseas.\nContact me on WhatsApp. Wire transfer or Western Union only. Price negotiable.",
    },
    link: { tab: "Link", placeholder: "Paste a link to check", sample: "https://www.amazon.com.secure-login.xyz/verify" },
  } satisfies Record<CheckKind, { tab: string; placeholder: string; sample: string }>,
  levels: {
    high: { name: "High risk", guidance: "Treat as suspicious and avoid clicking links or sharing info." },
    medium: { name: "Medium risk", guidance: "Review the flagged items before trusting this content." },
    low: { name: "Low risk", guidance: "Few or no obvious red flags, but stay cautious." },
  },
  invalidUrl: "This is not a valid URL.",
  noIssues: "No specific issues detected by this checker.",
  /** "5 warning signs" */
  warnings: "warning signs",
  noWarnings: "No warning signs",
} as const;

/** The words the 3D lap adds: where each stop sits on the lap, and its controls. No new facts. */
export const lap = {
  stops: [
    { id: "grid", label: "Grid" },
    { id: "f1-simulator", label: "Sector 1" },
    { id: "lap-delta", label: "Sector 2" },
    { id: "vehicle-counter", label: "Sector 3" },
    { id: "pit-lane", label: "Pit lane" },
    { id: "paddock", label: "Paddock" },
    { id: "contact", label: "Finish" },
  ],
  /** The lap's two halves, named large as the car falls into each, and beside the visitor's name while in it. */
  acts: [
    { at: "f1-simulator", label: "Projects", stops: 4 },
    { at: "paddock", label: "Experience", stops: 1 },
  ],
  /** Which of them all a project is: "Project 1 of 6". */
  project: "Project",
  of: "of",
  limits: "Track limits",
  intro: "Software engineer in Fredericton, New Brunswick.",
  again: "Another lap",
  basic: "Basic portfolio",
  emailMe: "Email me",
  skip: "Skip to the basic portfolio",
  map: "The lap",
  version3d: "3D version",
  kmh: "km/h",
  close: "Close",
  /** The sheets: how each tool works, the whole of the experience, and what else there is to say. */
  details: "About this project",
  /** The headings in it. */
  steps: "How it works",
  checked: "How I checked it",
  alsoLimits: "Known limitations",
  built: "Built with",
  history: "Full experience",
  /** A project's own page: the way back, its parts by name (the strip along its foot), and the way on. */
  page: {
    back: "Back to all projects",
    /** What of it a phone has room for: the words it starts with. */
    backShort: "Back",
    map: "On this page",
    parts: { name: "Start", what: "What it is", run: "Running", steps: "How it works", found: "What it found", limits: "Its limits", try: "Try it", next: "Next" },
    step: "Step",
    next: "Next project",
  },
  moreAbout: "More about me",
  /** The car's model, credited where it is seen (CC BY 4.0). */
  car: {
    label: "Car model:",
    title: "2004 Ferrari F2004",
    source: "https://sketchfab.com/3d-models/2004-ferrari-f2004-827e64acecba4f008759ae30a5bfeecc",
    by: "by Dave Love SketchFab,",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    changed: "repainted and cut into parts.",
    /** Why this part of the car stands in front of a tool: one line, with a line to it. */
    why: {
      "f1-simulator": { part: "cockpit", name: "Cockpit", text: "any driver from 1950 on can take the seat." },
      "lap-delta": { part: "wheel-front-right", name: "Front wheel", text: "into turn 1, Hamilton, in red, brakes later than Russell, in green." },
      "vehicle-counter": { part: "onboard-camera", name: "Onboard camera", text: "watches the road, as the tool does." },
    },
    /** The same for each project in the pit lane. */
    whyPit: {
      "scam-detection": { part: "front-wing", name: "Front wing", text: "meets everything first. Each light is a warning sign." },
      "resume-analyzer": { part: "nose", name: "Nose", text: "has to fit its template, as a resume its posting." },
      "stock-predict": { part: "rear-wing", name: "Rear wing", text: "the air can leave it many ways. A guess picks one." },
    },
    /** Every skill (about.skills), on the part that does its job; in the order they stand down the two sides of
        the open car, so that no two lines cross. */
    skills: [
      { part: "cover", name: "Engine cover", job: "the live link", items: ["AWS API Gateway", "WebSockets"] },
      { part: "rear-wing", name: "Rear wing", job: "keeps it steady", items: ["Git"] },
      { part: "engine", name: "Engine", job: "the power", items: ["Python", "Pandas", "NumPy"] },
      { part: "floor", name: "Floor", job: "holds it all up", items: ["SQL", "MySQL", "Databricks"] },
      { part: "pod-right", name: "Side pod", job: "in and out", items: ["REST APIs", "Node.js", "Express", "Flask"] },
      { part: "tub", name: "Cockpit", job: "the readouts", items: ["Power BI"] },
      { part: "suspension", name: "Suspension", job: "finds every bump", items: ["testing and debugging", "root-cause analysis"] },
      { part: "wheel-front-left", name: "Front wheel", job: "sets the direction", items: ["requirements gathering"] },
      { part: "nose", name: "Nose", job: "shape and paint", items: ["HTML", "CSS"] },
      { part: "front-wing", name: "Front wing", job: "what people meet", items: ["React", "TypeScript", "JavaScript"] },
    ],
  },
  /** The timing tower's rows: who gains in each part of the lap, or that the data can't tell. */
  tower: { close: "Too close to call" },
  /** Sound is off until the visitor chooses it at the grid; the header's toggle changes it later. */
  sound: { toggle: "Sound", on: "Enter with sound", off: "Enter without sound", group: "Sound for the lap" },
  /** The progress bar's name while the visitor's first chapter loads. */
  loading: "Loading the lap",
  /** Offered once a visit when even the lowest quality can't keep up. */
  slow: { note: "The 3D lap is running slowly on this device.", basic: "Open the basic portfolio", stay: "Stay on the lap" },
} as const;
