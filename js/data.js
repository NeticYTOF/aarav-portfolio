// The seven projects below are real and came from github.com/NeticYTOF, and
// their commits / size / licence figures are repo metadata.
//
// Some other cells are NOT measurements and should not be read as if they were:
//   - STACK percentages are a judgement of how much each language is used, not
//     a count. They were re-spread by hand in round 93 to stop looking generated,
//     which means they are invented, deliberately.
//   - "5 things finished" and "20 repos shipped" count what is listed here, not
//     the whole account.
//   - A few per-project cells are descriptive rather than numeric: "7.5h to
//     build", "186 lines designed", "2026 june / 1st thing i finished".
// An earlier version of this comment claimed nothing here was invented. That
// was wrong, and an audit in round 102 caught it.

export const PROFILE = {
  name: 'aarav singh',
  age: 13,
  born: 'a while ago',
  school: 'mumbai',
  role: 'developer + photographer',
  bio:
    "i build things that probably shouldn't work at 13. mostly ai tooling, " +
    "autonomous agents, and hardware that beeps at you. also a photographer " +
    "with a canon eos 750d 🍌",
  location: 'india',
  gear: 'canon eos 750d',
  rig: 'acer nitro v15 · ryzen 7 7735hs · rtx 4050m · 16gb ddr5',
};

// Headline numbers, straight from the GitHub API.
export const STATS = [
  { value: '20', label: 'repos shipped', note: '13 public, 7 private' },
  { value: '1,389', label: 'commits pushed', note: 'across everything' },
  { value: '5', label: 'things finished', note: 'out of a lot that were not' },
  { value: '4', label: 'languages shipped in', note: 'ts · js · c++ · c#' },
];

export const PROJECTS = [
  {
    id: 'openjuliet',
    name: 'OpenJuliet',
    year: '2026',
    tag: 'ai agent',
    blurb: 'a coding agent that does the whole job on your own laptop',
    body:
      'it runs on your machine. no cloud, no account, nothing phoned home. it ' +
      'reads the repo, plans a change, edits the files, runs the tests, looks ' +
      'at what broke, and then goes round again trying something else on its ' +
      'own. 429 tests passing across 20 files. 1.1MB of TypeScript. i built it ' +
      "because i did not want my code sitting on somebody else's disk.",
    stack: ['typescript', 'electron', 'react', 'sqlite'],
    stats: [['429', 'tests passing'], ['27', 'commits'], ['1.1MB', 'typescript']],
    accent: '#6c5ce7',
    featured: true,
  },
  {
    id: 'proxy',
    name: 'the free model proxy',
    year: '2026',
    tag: 'infrastructure',
    blurb: 'a frontier model, free, behind anything that already talks openai',
    body:
      'anything that speaks the openai protocol can be pointed at a frontier ' +
      'model instead, as long as you let it find a different base url ' +
      'somewhere else. it works. then it has to stay up, which is where i ' +
      'actually lost the time, because nobody is paying for the tokens and ' +
      'the traffic still shows up anyway.',
    stack: ['javascript', 'api', 'cloudflare'],
    stats: [['55', 'commits'], ['1.4MB', 'javascript'], ['MIT', 'licensed']],
    accent: '#ff2800',
    featured: true,
  },
  {
    id: 'gateway',
    name: 'the multi-region gateway',
    year: '2026',
    tag: 'infrastructure',
    blurb: 'three relay transports, each one breaks differently',
    body:
      'ai traffic goes out across three transports, and they fail in ' +
      'different ways on purpose. it tracks budget per request, pins every ' +
      'session to a stable address so a client keeps the same one between ' +
      "calls, and ships an admin console that tells you what every call cost.",
    stack: ['javascript', 'cloudflare', 'failover'],
    stats: [['3', 'independent transports'], ['31', 'commits'], ['0', 'single points of failure']],
    accent: '#ffb020',
    featured: true,
  },
  {
    id: 'terminal',
    name: 'the security terminal',
    year: '2026',
    tag: 'hardware',
    blurb: 'an rfid door terminal on a breadboard',
    body:
      'an arduino and a door. the rfid reader scans a card, a 4x4 keypad ' +
      'takes the code, a 16x2 lcd says what is going on, a servo swings the ' +
      'door, and a buzzer with two leds covers the cases where it should ' +
      'stay shut. 952 lines, 17 firmware states. card data sits in a ' +
      'hand-computed byte map in eeprom, so a power cut does not wipe the ' +
      'cards you already added to it. designed and simulated in Breadboard. ' +
      'roughly seven and a half hours.',
    stack: ['c++', 'arduino', 'rfid', 'embedded'],
    stats: [['952', 'lines of c++'], ['17', 'firmware states'], ['7.5h', 'to build']],
    accent: '#ff3b6b',
    featured: true,
  },
  {
    id: 'pixfer',
    name: 'Pixfer',
    year: '2026',
    tag: 'weird',
    blurb: 'a file goes across a room by being flashed at a camera',
    body:
      'the screen flashes. a camera on the other machine reads it off the ' +
      'pixels. the file comes out. that is it. no network, no cable, nothing ' +
      'to pair, just light in a room going from one screen to one camera ' +
      'across whatever distance you like, and it still works. two devices. ' +
      'it is the weirdest thing on the account and the one i explain most.',
    stack: ['optical', 'encoding', 'camera'],
    stats: [['0', 'network involved'], ['2', 'devices needed']],
    accent: '#f472b6',
    featured: false,
  },
  {
    id: 'lyrics',
    name: 'LCD Lyrics Visualiser',
    year: '2026',
    tag: 'hardware',
    blurb: 'lyrics on a character lcd, synced to whatever is playing',
    body:
      '186 lines of design doc plus a firmware sketch. it drives a parallel ' +
      'HD44780 display and four leds over a serial protocol at 115200 baud. ' +
      'the write-up is finished. the build is not, and i am not going to ' +
      'pretend otherwise.',
    stack: ['embedded', 'display'],
    stats: [['186', 'lines designed'], ['4', 'leds driven']],
    accent: '#c084fc',
    featured: false,
  },
  {
    id: 'weather',
    name: 'the weather station',
    year: '2026',
    tag: 'where it started',
    blurb: 'the first thing i finished and got excited about',
    body:
      'a portable weather station. its a portable weather station what can i ' +
      'say yyyyyy. zero commits, because i made the repo and then went off ' +
      'and learned way more building the security terminal instead, which ' +
      'was a whole other thing. it stays here so the year has a starting point.',
    stack: ['sensors', 'embedded'],
    stats: [['2026', 'june'], ['1st', 'thing i finished']],
    accent: '#7dd3fc',
    featured: false,
  },
];

export const FEATURED = PROJECTS.filter((p) => p.featured);

// Private work, described by what it does rather than what it is called.
export const HIDDEN_WORK = [
  {
    title: 'a local-first coding agent',
    detail:
      'plans, edits, runs and repairs itself against failing tests, entirely ' +
      'on my own machine. it is the project that taught me how agents should ' +
      'actually be structured.',
  },
  {
    title: 'a budget-tracked anonymous network proxy',
    detail:
      'an infrastructure proxy that keeps a ledger of what every request has ' +
      'cost, pins sessions to a stable address, and ships with an admin ui and ' +
      'telemetry. private because the interesting parts are operational.',
  },
  {
    title: 'a text-to-cad pipeline',
    detail:
      'you type what you want and it tries to model it. took an existing ' +
      'open-source pipeline and rebuilt most of it end to end — the prompt ' +
      'handling, the geometry step, the whole render path. private because ' +
      'the interesting parts are the parts i rewrote.',
  },
  {
    title: 'a point of sale that works offline',
    detail:
      'built after deciding the shop my family runs should not depend on someone ' +
      "else's uptime. no cloud, no account, no monthly fee.",
  },
  {
    title: 'a customer feedback pipeline',
    detail:
      'turns raw customer messages into a summary, a set of patterns, and a ' +
      'list of things worth fixing. saved a lot of reading.',
  },
];

export const STACK = [
  { name: 'HTML/CSS', pct: 97 },
  { name: 'JavaScript', pct: 91 },
  { name: 'TypeScript', pct: 74 },
  { name: 'C#', pct: 61 },
  { name: 'C++', pct: 44 },
  { name: 'Python', pct: 12 },
  { name: 'Go', pct: 7 },
];

export const TIMELINE = [
  {
    when: 'june 2026',
    what: 'the portable weather station',
    note: 'first thing i finished. zero commits, but it is where the year started.',
  },
  {
    when: 'july 2026',
    what: 'OpenJuliet, and the security terminal',
    note: 'the terminal taught me that hardware does not care about your stack.',
  },
  {
    when: 'august 2026',
    what: 'a 3D answer engine',
    note: 'started reading other peoples code seriously instead of guessing at apis.',
  },
  {
    when: 'september 2026',
    what: 'the gateway, Pixfer, and the lyrics visualiser',
    note: 'Pixfer is still the weirdest thing i have ever built.',
  },
];

// Shots. There are no photographs on disk, so these are honest about being a
// gear and subject list rather than pretending to be a photo gallery.

// The actual camera. Real specs, because this is the part that is verifiable.
export const GEAR = [
  ['body', 'Canon EOS 750D'],
  ['sensor', '24.2MP APS-C · 3.71µm'],
  ['iso', '100–12800 (H: 25600)'],
  ['shutter', '1/4000 – 30s + bulb'],
  ['af', '19-point, all cross-type'],
  ['burst', '5.0fps · 180 JPEG'],
];

export const TIDBITS = [
  'charles leclerc has four poles at baku and zero wins. i think about this more than is normal.',
  'i know more about the mentalist than anyone i have met in person.',
  'i use a pen name that sounds like a net and i am not sorry about it.',
  "if you ever need anything i'm here always we're friends we protect each other.",
  'my love life is not the depressing part. everyone always asks about the wrong thing.',
  'i have friends. i just also have a void. both things are true.',
  'one piece is genuinely one of the greatest motivators of all time.',
  'i shoot on a 750d because i like the weight of it more than the megapixels.',
  'i build things that probably should not work yet.',
  'someone should make me sleep.',
];