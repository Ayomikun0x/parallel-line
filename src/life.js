'use strict';
/**
 * The parallel life engine.
 * A seeded, stateful life simulator: given a caller's divergence ("In 2021
 * I almost moved to London") it builds the other life — place, work, people —
 * and advances it between calls. Time runs faster over there
 * (TIME_FACTOR parallel days per real day, default 10, so one real week is
 * roughly ten parallel weeks). Events are drawn from weighted templates,
 * mutate the profile, and are logged so the other you can refer back to
 * them. Fully rule-based: no paid keys needed. An optional LLM layer
 * (src/llm.js) can rephrase, never invent, these facts.
 */

const TIME_FACTOR = Number(process.env.TIME_FACTOR || 10); // parallel days / real day

/** Deterministic RNG so a life is reproducible and testable. */
function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedFrom(str) {
  let h = 2166136261;
  for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];

const FIRST_NAMES = ['Maya', 'Jonas', 'Priya', 'Tomas', 'Elena', 'Sam', 'Noor', 'Felix', 'Ada', 'Marco', 'Lena', 'Omar'];
const HOBBIES = ['running at dawn', 'learning the piano badly', 'a tiny balcony garden', 'cold-water swimming', 'film photography', 'a five-a-side team', 'baking sourdough', 'evening language classes'];
const NEIGHBOURHOODS = ['a quieter street two stops away', 'a smaller place near the park', 'a flat above a bakery', 'the other side of the river', 'a house-share with a garden'];

/** Pull structured hints out of a free-spoken divergence. */
function parseDivergence(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const year = (t.match(/\b(19|20)\d{2}\b/) || [])[0] || null;
  const placeM = t.match(/(?:moved?|moving|went|gone|relocated?|emigrated?)\s+to\s+([a-z][a-z' -]{1,30}?)(?:\s+(?:in|and|but|instead|for|to)\b|[.,]|$)/);
  const jobM = t.match(/(?:became|become|studied|studying|trained as|worked as|took (?:the|a) job as)\s+(?:an?\s+)?([a-z][a-z' -]{2,30}?)(?:\s+(?:in|and|but|instead)\b|[.,]|$)/);
  const partnerM = t.match(/(?:married|stayed with|moved in with|said yes to)\s+([a-z][a-z']{1,20})/);
  const clean = s => s ? s.trim().replace(/\s+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : null;
  return {
    raw: String(text || '').trim(),
    year: year ? Number(year) : null,
    place: clean(placeM && placeM[1]),
    occupation: clean(jobM && jobM[1]),
    partner: clean(partnerM && partnerM[1]),
  };
}

/** Create the parallel profile at the moment of divergence. */
function createLife(divergence, key) {
  const rand = rng(seedFrom(key + divergence.raw));
  return {
    place: divergence.place || 'a city you have never lived in',
    occupation: divergence.occupation || null,
    partner: divergence.partner || null,
    friend: pick(rand, FIRST_NAMES),
    hobby: pick(rand, HOBBIES),
    home: pick(rand, NEIGHBOURHOODS),
    mood: 'settling in',
    savings: 'thin',
    parallelDays: 0, // days lived on the other side since the divergence
    events: [],      // {parallelDay, text, valence}
  };
}

function describeLife(life) {
  const bits = [`I live in ${life.place}`];
  bits.push(life.occupation
    ? `I work as ${/^[aeiou]/i.test(life.occupation) ? 'an' : 'a'} ${life.occupation.toLowerCase()}`
    : 'I work a job you never tried');
  if (life.partner) bits.push(`I'm with ${life.partner}`);
  bits.push(`my closest friend here is ${life.friend}`, `and I've taken up ${life.hobby}`);
  return bits.join(', ') + '.';
}

/**
 * Event templates. Each may mutate the profile. valence: +1 win, 0 neutral,
 * -1 setback. The mix matters: a parallel life that is all wins reads as a
 * fantasy; all losses reads as a lecture. Roughly 40/35/25.
 */
const EVENTS = [
  { v: 1, w: 3, make: (l, r) => `Work went well — I got more responsibility, and for once the pay followed. I finally put something into savings.` , apply: l => { l.savings = 'growing'; l.mood = 'proud, a bit tired'; } },
  { v: 1, w: 2, make: (l, r) => `${l.friend} dragged me out to celebrate a small win I would have talked myself out of. I am glad they did.` },
  { v: 1, w: 2, make: l => `The ${l.hobby.split(' ').slice(-2).join(' ')} thing stuck. I am not good at it, but I show up, and that feels like mine.` },
  { v: 1, w: 2, when: l => !l.partner, make: (l, r) => { l.partner = pick(r, FIRST_NAMES.filter(n => n !== l.friend)); return `I met someone. ${l.partner}. It is early, and I am trying not to overthink it the way we do.`; } },
  { v: 1, w: 1, when: l => !!l.partner, make: l => `${l.partner} and I took a trip we kept postponing. No big photos, just rest. We needed it.` },
  { v: 0, w: 3, make: l => `Ordinary weeks, mostly. Work, groceries, the same walk. ${l.place} feels less like a decision now and more like just where I live.` },
  { v: 0, w: 2, make: l => `I moved within ${l.place} — ${l.home}. Quieter. I sleep better, which sounds small until you have not.` , apply: l => { l.mood = 'steadier'; } },
  { v: 0, w: 2, make: l => `I called home more. Some conversations were easy. Some reminded me why leaving felt necessary, and why it still costs something.` },
  { v: 0, w: 2, make: (l, r) => { l.hobby = pick(r, HOBBIES); return `I dropped an old routine and started ${l.hobby}. Starting over at something small keeps me honest.`; } },
  { v: -1, w: 2, make: l => `Work cut hours for a while. Money got tight and I did the maths at 2 a.m. more than once. It is passing, but it shook me.` , apply: l => { l.savings = 'thin'; l.mood = 'anxious, recovering'; } },
  { v: -1, w: 2, when: l => !!l.partner, make: l => { const p = l.partner; l.partner = null; return `${p} and I ended. Kindly, mostly, which somehow makes it harder to be angry about. I keep setting two plates.`; }, apply: l => { l.mood = 'grieving quietly'; } },
  { v: -1, w: 1, make: l => `I was ill for a stretch — nothing dramatic, just enough to feel how far from everyone I actually am here.` },
  { v: -1, w: 2, make: l => `${l.friend} moved away for work. We still talk, but the easy, drop-by friendship is gone. I miss being known without explaining myself.` , apply: (l, r) => { l.friend = pick(r, FIRST_NAMES); } },
  { v: -1, w: 1, make: l => `A plan I was counting on fell through. I sat with the version of us that never risked it, and I will be honest: that night, I envied you.` },
];

function weightedPick(rand, pool) {
  const total = pool.reduce((s, e) => s + e.w, 0);
  let x = rand() * total;
  for (const e of pool) { x -= e.w; if (x <= 0) return e; }
  return pool[pool.length - 1];
}

/**
 * Advance the parallel life by `parallelDays`. Returns the new events
 * (also appended to life.events). Roughly one notable event per parallel
 * month, capped so a long absence is a recap, not a monologue.
 */
function advance(life, parallelDays, key) {
  const days = Math.max(0, Math.round(parallelDays));
  life.parallelDays += days;
  const count = days < 10 ? 0 : Math.min(3, Math.max(1, Math.round(days / 30)));
  const fresh = [];
  for (let i = 0; i < count; i++) {
    const rand = rng(seedFrom(`${key}:${life.events.length}:${life.parallelDays}`));
    const pool = EVENTS.filter(e => !e.when || e.when(life));
    const ev = weightedPick(rand, pool);
    const text = ev.make(life, rand);
    if (ev.apply) ev.apply(life, rand);
    const entry = { parallelDay: life.parallelDays, text, valence: ev.v };
    life.events.push(entry);
    fresh.push(entry);
  }
  return fresh;
}

/** Human phrasing for elapsed parallel time. */
function spanPhrase(days) {
  if (days < 2) return 'barely a day';
  if (days < 14) return `about ${Math.round(days)} days`;
  if (days < 60) return `about ${Math.round(days / 7)} weeks`;
  if (days < 365) return `about ${Math.round(days / 30)} months`;
  const y = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `about ${y} year${y === '1' ? '' : 's'}`;
}

module.exports = { TIME_FACTOR, parseDivergence, createLife, describeLife, advance, spanPhrase, rng, seedFrom };
