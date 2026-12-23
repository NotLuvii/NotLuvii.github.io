/**
 * Everything the story says, in one place. Every fact comes from Luvneet's resume (the previous site's
 * content files) or from the app repos; nothing here is invented. The page's HTML is generated from this
 * at build time (src/render.ts), so it is all readable without JavaScript.
 */

const GH = "https://github.com/NotLuvii";
const BRANCH = "redesign-2026";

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
  lede: "I build software that shows its work. Here are three tools that explain each answer they give.",
  description:
    "Luvneet Bamrah, a software engineer in Fredericton, New Brunswick. Three tools that explain each answer they give: a scam detector, a resume analyzer and a vehicle counter.",
  /** What the image in a link's preview shows. */
  shareAlt: "A white racing car on the grid under five red start lights. Luvneet Bamrah: Software that shows its work.",
  availability: "Open to software engineering roles building web apps and data tools.",
};

export type Moment = { title: string; text: string; still: string; alt: string };

export type Chapter = {
  id: string;
  sequence: string;
  name: string;
  year: string;
  headline: string;
  lede: string;
  device: "laptop" | "wide";
  moments: [Moment, Moment, Moment];
  recorded: string;
  links: { label: string; href: string }[];
  limitation: string;
  credit?: string;
};

export const chapters: Chapter[] = [
  {
    id: "scam-detection",
    sequence: "scam",
    name: "Scam detection",
    year: "2026",
    headline: "It tells you why.",
    lede: "Paste a suspicious email, text message, listing or link. Rule-based checks score it from 0 to 100 and list every warning sign behind the score.",
    device: "laptop",
    moments: [
      {
        title: "The message",
        text: "The sample phishing email from the tool’s README, pasted in.",
        still: "scam-1",
        alt: "The scam detection tool with the README’s sample phishing email pasted into the Email box.",
      },
      {
        title: "The verdict",
        text: "100 out of 100: high risk.",
        still: "scam-2",
        alt: "The result: 100 out of 100, High risk, and the guidance to treat it as suspicious, with a full red meter.",
      },
      {
        title: "The reasons",
        text: "Each rule that matched, in its own words: urgent wording, a generic greeting, a lookalike domain and a request to click or verify.",
        still: "scam-3",
        alt: "Five warning signs listed in the tool’s words: two urgency phrases, a generic greeting, the text paypal-secure, and a request to click or verify.",
      },
    ],
    recorded: `Recorded from the tool’s ${BRANCH} branch, October 2026.`,
    links: [
      { label: "Code on GitHub", href: `${GH}/Fraud-Detection-Tool/tree/${BRANCH}` },
      { label: "Try it below", href: "#try" },
    ],
    limitation:
      "Rule-based only: keyword and pattern lists, with no machine learning or live threat data. New wording can slip through, and a safe message that uses an urgent phrase can be flagged.",
  },
  {
    id: "resume-analyzer",
    sequence: "resume",
    name: "Resume Analyzer",
    year: "2024",
    headline: "It shows what’s missing.",
    lede: "Paste a job posting and add a resume. It scores the weighted share of the posting’s skills the resume mentions, and shows which it shares and which are missing.",
    device: "laptop",
    moments: [
      {
        title: "The posting and the resume",
        text: "A sample posting, and my own resume as a PDF.",
        still: "resume-1",
        alt: "Resume Analyzer with a sample software developer posting pasted in and a resume PDF chosen.",
      },
      {
        title: "The score",
        text: "60%: the share of the posting’s skills the resume mentions, weighted by how often the posting names each one.",
        still: "resume-2",
        alt: "A relevance score of 60 percent with its bar and a one-line explanation.",
      },
      {
        title: "What’s missing",
        text: "Each skill the posting names. The ones the resume shares are marked; AWS, Docker, Kubernetes and REST are missing.",
        still: "resume-3",
        alt: "The posting’s skills as chips: JavaScript, Python, React, SQL, communication and teamwork marked as in the resume; AWS, Docker, Kubernetes and REST shown as missing.",
      },
    ],
    recorded: `Recorded from the app’s ${BRANCH} branch, running locally, October 2026. The posting is a sample written for the demo.`,
    links: [{ label: "Code on GitHub", href: `${GH}/Resume-Analyze/tree/${BRANCH}` }],
    limitation:
      "Text is split into single words before matching, so skills with spaces or punctuation, like Power BI, C++ and scikit-learn, can’t match yet.",
  },
  {
    id: "vehicle-counter",
    sequence: "traffic",
    name: "Vehicle counter",
    year: "2025",
    headline: "It shows what it counted.",
    lede: "YOLOv8 finds the cars, buses and trucks in traffic video, DeepSORT follows each one from frame to frame, and every vehicle it counts carries a box and a label.",
    device: "wide",
    moments: [
      {
        title: "Found",
        text: "Each car, bus and truck the model finds gets a box.",
        still: "traffic-1",
        alt: "An intersection in Montreal with vehicles outlined by thin boxes, each labelled with its type.",
      },
      {
        title: "Followed",
        text: "The tracker follows each vehicle from frame to frame under one ID, and it’s the IDs that are counted.",
        still: "traffic-2",
        alt: "The same intersection later, the boxes following the vehicles across the frame.",
      },
      {
        title: "Counted",
        text: "The totals grow as new vehicles are confirmed.",
        still: "traffic-3",
        alt: "The end of the clip, with the totals of cars, buses and trucks counted.",
      },
    ],
    recorded: `Rendered from the app’s ${BRANCH} branch, October 2026.`,
    credit:
      "Video: “Intersection Pie-IX-Sherbrooke” by Thomas1313, CC BY-SA 4.0, via Wikimedia Commons. The annotated version is shared under the same licence.",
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
  phrases: ["Dear Customer", "immediately", "paypal-secure", "Click here to restore"],
  skills: ["JavaScript", "Python", "React", "SQL"],
  toResume: "Same idea, new input: a resume against a job posting.",
  toTraffic: "Same idea again, thirty frames a second.",
};

export type Project = { title: string; year?: string; kind: string; summary: string; note?: string; links?: { label: string; href: string }[] };

export const more: Project[] = [
  {
    title: "Immensa inquiry app",
    year: "2024",
    kind: "Professional app",
    summary:
      "An Android app for sales inquiries about 3D-printed industrial parts: one form for the part, material, files, criticality and testing, sent as one structured email.",
    links: [{ label: "Code on GitHub", href: `${GH}/Mobile-app` }],
  },
  {
    title: "StockPredict",
    year: "2024",
    kind: "Personal project",
    summary: "Portfolio tracker with price charts, volatility and Sharpe ratio, and a scikit-learn price prediction.",
    links: [{ label: "Code on GitHub", href: `${GH}/StockPredictor` }],
  },
  {
    title: "F1 Driver Performance Indicator",
    year: "2026",
    kind: "Personal project",
    summary:
      "Puts any Formula 1 driver in any F1 car on any circuit and simulates the race thousands of times, with ratings learned from 1,155 Grands Prix (1950 to Singapore 2026). The simulator also runs in the browser, with a race replay.",
    links: [
      { label: "Code on GitHub", href: `${GH}/F1-Driver-Performance-Indicator` },
      { label: "Live site", href: "https://notluvii.github.io/F1-Driver-Performance-Indicator/" },
    ],
  },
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

export type Role = { organization: string; about?: string; title: string; period: string; place: string; points: string[]; /** The point the lap shows (all of them are in its sheet). */ headline: number };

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
    "Most of my work sits where software meets data: validating it, finding the defects that let it go wrong, and writing things down so a fix stays fixed. Outside work I build my own tools: a vehicle counter for traffic video, an F1 race simulator, a stock tracker with charts and a price prediction, and a music stem separator.",
  approach: [
    { point: "Check figures against their source, and trace a discrepancy to its root cause.", from: "work on reports" },
    { point: "Show the reasons behind a score, so it can be checked rather than trusted.", from: "the scam detection tool" },
    { point: "Make missing information visible instead of leaving a blank.", from: "the inquiry app" },
    { point: "Add tests when I come back to code.", from: "Resume Analyzer" },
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
    detection tool's own (its README's samples, its result screen's wording). */
export const checkerCopy = {
  title: "Try it on your own text",
  note: "The tool’s own rules, copied from its source and running in your browser. Nothing is sent anywhere.",
  kindsLabel: "What are you checking?",
  inputLabel: "Text to check",
  empty: "Paste something, or",
  sample: "try a sample",
  noScript: "The checker needs JavaScript. The recording above shows the tool itself.",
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
    { id: "scam-detection", label: "Sector 1" },
    { id: "resume-analyzer", label: "Sector 2" },
    { id: "vehicle-counter", label: "Sector 3" },
    { id: "pit-lane", label: "Pit lane" },
    { id: "paddock", label: "Paddock" },
    { id: "contact", label: "Finish" },
  ],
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
      "scam-detection": { part: "front-wing", name: "Front wing", text: "meets everything first, so it’s checked first." },
      "resume-analyzer": { part: "wheel-front-left", name: "Front wheel", text: "you notice it most when it’s missing." },
      "vehicle-counter": { part: "cover", name: "The whole car", text: "found, boxed and followed." },
    },
    /** The same for each project in the pit lane after the first, whose subject is the car itself. */
    whyPit: {
      "Immensa inquiry app": { part: "nose", name: "Nose", text: "one part, made to order." },
      StockPredict: { part: "front-wing", name: "Front wing", text: "trimmed for what’s coming." },
      "Music stem separator": { part: "engine", name: "Bodywork", text: "split into layers, like a song." },
      "Data charting app": { part: "rear-wing", name: "Rear wing", text: "a small change shows in the numbers." },
      "Monitoring and reporting dashboards": { part: "cover", name: "Engine cover", text: "off, to find the cause." },
      "Sensor management system": { part: "wheel-rear-left", name: "Rear wheel", text: "hot, fast and worth watching." },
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
  /** The timing tower's rows: a skill the resume shares, or one it's missing. */
  tower: { shared: "Shared", missing: "Missing" },
  /** Sound is off until the visitor chooses it at the grid; the header's toggle changes it later. */
  sound: { toggle: "Sound", on: "Start with sound", off: "Start muted", group: "Sound for the lap" },
  /** The progress bar's name while the visitor's first chapter loads. */
  loading: "Loading the lap",
  /** Offered once a visit when even the lowest quality can't keep up. */
  slow: { note: "The 3D lap is running slowly on this device.", basic: "Open the basic portfolio", stay: "Stay on the lap" },
} as const;
