// case-studies.js — the reasoning behind each world.
//
// The guide's point about the old site was that it showed *what* was built
// and never *why*. A case study is the answer to "why does this one look
// different from the other nine?" — so every entry here is anchored to the
// one decision that made its world distinct, not to a list of features.
//
// Nothing here claims a real client, a real revenue figure or a real
// performance win. These are invented businesses, and the copy stays inside
// that fiction rather than inventing metrics to look impressive.

export const CASE_STUDIES = {
  'soluna-house': {
    brief: 'A coastal hotel whose entire identity is one moment a day — the light coming up over the water.',
    decision: 'The whole site is lit by a single control.',
    because: 'A hotel sells a feeling of time passing. Showing a static hero would waste the one thing that makes a sunrise worth looking at, so the time-of-day slider drives sky, photograph treatment, type accents and cloud position as one system. Nothing else on the site changes.',
    built: ['time-of-day slider driving one coordinated lighting system',
             'room cards that expand sideways, like pulling a drawer in a plan',
             'room numbers stamped and rotated in on selection',
             'coordinate metadata in a small mono, the way a map labels things'],
    lesson: 'One idea, carried all the way through, beats five ideas mentioned once.',
  },
  'moss-and-form': {
    brief: 'An architecture practice that starts every project with the planting, not the floor plan.',
    decision: 'The layout is drawn like a drawing.',
    because: 'The clients are architects and the work is about light moving through rooms. So the site behaves like a technical drawing: measured margins, hairline rules, annotations that sit in the margin the way notes sit on a real plan.',
    built: ['grid system that reads as a drawing sheet rather than a web page',
             'hairline rules and margin annotations as the primary device',
             'section order follows how a project is actually briefed',
             'planting and light named before style'],
    lesson: 'Match the visual language of the discipline, not the fashions of the medium.',
  },
  'neon-noodle-club': {
    brief: 'A ramen bar and listening bar that does not close until the sun does.',
    decision: 'It behaves like the room it is, at the hour it is.',
    because: 'The business only exists between 11pm and 3am. A site that looks identical at noon has thrown away the thing that makes the place what it is, so the visual temperature answers the actual time of day on the visitor\'s clock.',
    built: ['ambient state that answers the real local time',
             'warm signage glow that reads as light, not as a gradient',
             'a menu laid out like a ticket printer strip',
             'the listening half given equal weight to the food'],
    lesson: 'Let the real world drive the interface instead of decorating around it.',
  },
  'tide': {
    brief: 'A surf school that teaches people to read water before they board.',
    decision: 'Motion is swell, not bounce.',
    because: 'Everything in surfing has a rhythm that is slower than a UI animation and much more physical. The transitions are long and eased like water, and nothing snaps — because a snap reads as digital, and this place is trying not to.',
    built: ['long eased transitions modelled on swell timing',
             'forecast used as real content, not filler metrics',
             'water temperature given the prominence a surf school gives it',
             'lesson times presented as a tide table'],
    lesson: 'If the motion feels like the subject, it stops feeling like decoration.',
  },
  'paper-moon-press': {
    brief: 'A publisher making small runs of books by hand.',
    decision: 'Everything is set in type, because type is the product.',
    because: 'There is no software here and no interface to speak of. There is a page. So the site is typeset — measure, leading and hierarchy do the work that layout systems usually do, and the restraint is the brand.',
    built: ['typographic hierarchy carrying the whole composition',
             'catalogue treated as a colophon, not a grid of covers',
             'paper stock and run size given real prominence',
             'no imagery competing with the type'],
    lesson: 'When the craft is the text, get out of the text\'s way.',
  },
  'vanta-cycleworks': {
    brief: 'A bicycle workshop that builds frames to be repaired in ten years.',
    decision: 'Durability is shown by construction, not claimed.',
    because: 'The entire pitch is that this bike outlives its owner. A claim would be cheap. Instead the site shows how things are joined, what is serviceable, and what a repair costs — because that is the proof the claim can actually offer.',
    built: ['construction detail shown rather than lifestyle-shot',
             'serviceability and repair cost given real numbers',
             'materials named where a workshop would name them',
             'the honest tradeoffs stated outright'],
    lesson: 'A claim about longevity is only credible if you show the joints.',
  },
  'pomelo-studios': {
    brief: 'A ceramics studio making stoneware for tables people actually eat at.',
    decision: 'The shelf remembers.',
    because: 'Choosing things for your home is a slow, considered act, and a site that forgets your selections between pages is fighting how the customer actually shops. The studio shelf persists across navigation, so an object you set aside is still set aside when you come back.',
    built: ['a studio shelf that persists across pages and sessions',
             'throwing and firing described as process, not as mystique',
             'objects presented as things for a table, not as sculpture',
             'glaze and firing detail given honestly'],
    lesson: 'Respect the pace the customer is actually shopping at.',
  },
  'orbital-common': {
    brief: 'A research studio that builds tools for people who make things on screens.',
    decision: 'The interface is an instrument panel.',
    because: 'Their users are professionals looking at a signal closely all day. So the site uses the visual language of measurement — scales, ticks, readouts — because that is what their work looks like, and a soft illustrative site would be a costume.',
    built: ['measurement language as the primary visual system',
             'readouts and ticks instead of decorative flourish',
             'research framed as method, not as marketing',
             'each tool documented to the standard its users expect'],
    lesson: 'Speak the audience\'s language, even when it is not the prettiest one.',
  },
  'miel-market': {
    brief: 'A grocery that knows what you buy every week.',
    decision: 'Familiarity is the feature.',
    because: 'A shop\'s real advantage over a supermarket is being known. So the site foregrounds regulars\' actual baskets and the people behind the counter, because that accumulated familiarity is the thing an online store structurally cannot do.',
    built: ['regulars\' baskets used as the primary content',
             'staff and sourcing given the weight a shop gives them',
             'produce treated as the reason to walk in, not as inventory',
             'a tone that assumes you already know the place'],
    lesson: 'Sell the thing your competitor structurally cannot have.',
  },
  'aerie-radio': {
    brief: 'Independent internet radio — someone in a room choosing what plays next.',
    decision: 'You can see who is on air.',
    because: 'Radio is a room with someone in it. A station presented as a brand logo has thrown away the intimacy that separates it from a playlist generator, so the live presence is the interface — you are looking at the person, not at a title.',
    built: ['live presence as the primary view',
             'a real player, not a decorative waveform',
             'the person hosting, named',
             'archive presented as a record, not as a feed'],
    lesson: 'Show the human. It is the one thing a competitor cannot automate away.',
  },
};

export const caseStudyFor = (slug) => CASE_STUDIES[slug] ?? null;