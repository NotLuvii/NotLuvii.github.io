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
  /** The lap's two halves, named large as the car falls into each, and over the strip along the foot. */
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
  details: "How it works",
  history: "Full experience",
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
