'use strict';
/**
 * The Parallel Line — conversation brain.
 * You phone the version of you who made the opposite choice. That life
 * persists between calls and runs faster than yours, so every call is a
 * reunion with someone who has lived more life since you last spoke —
 * and who remembers everything you told them.
 *
 * Rule-based and transport-independent (Gather today, Conversation Relay
 * after upgrade). Optional LLM layer may rephrase unknown turns only;
 * every fact about the parallel life comes from src/life.js state.
 *
 * Safety, by design:
 *  - Clear AI disclosure in the first breath of every first call, and a
 *    reminder on return calls.
 *  - Not therapy, not advice, not prediction. Distress gets a gentle
 *    exit toward real people; self-harm language ends the fiction.
 */
const { TIME_FACTOR, parseDivergence, createLife, describeLife, advance, spanPhrase } = require('./life');

const DISCLOSURE = 'Quick honesty before anything: I am an AI, a fictional version of you — not a prediction, and not the real you.';
const DAY = 86400000;

const norm = s => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ')} `;
const has = (t, ...phrases) => phrases.some(p => t.includes(` ${p} `) || t.includes(` ${p}`));

const SELF_HARM = ['kill myself', 'end my life', 'suicide', 'hurt myself', 'self harm', 'want to die', 'better off dead'];
const DISTRESS = ['i am crying', "i'm crying", 'panic attack', 'so depressed', 'very depressed', 'cant cope', "can't cope", 'falling apart'];
const ADVICE = ['should i', 'what should i do', 'tell me what to do', 'give me advice', 'your advice'];
const PREDICTION = ['will i', 'predict', 'my future', 'what happens to me', 'fortune', 'will it work out'];

const OPEN_QUESTIONS = [
  'What has been taking up most of your head lately?',
  'What is one thing in your life right now that I would not recognise?',
  'What have you been putting off that we both know about?',
  'Who has been good to you lately?',
  'What does an ordinary good day look like for you now?',
];

class Session {
  /**
   * @param {object} opts {store, key, now} — now: () => ms epoch (injectable for tests/demo)
   */
  constructor(opts = {}) {
    this.store = opts.store || null;
    this.key = opts.key || 'anonymous';
    this.now = opts.now || (() => Date.now());
    this.record = this.store ? this.store.get(this.key) : null;
    this.state = this.record ? 'chat' : 'onboard_name';
    this.lastText = '';
    this.turn = 0;
    this.pendingDelete = false;
  }

  save() { if (this.store && this.record) this.store.put(this.key, this.record); }
  say(text, extra = {}) { this.lastText = text; return { text, ...extra }; }

  greet() {
    if (!this.record) {
      return this.say(`Hello. This is The Parallel Line. ${DISCLOSURE} ` +
        `Somewhere in your past there is a door you did not walk through. I am the you who did. ` +
        `First — what should I call you?`);
    }
    const r = this.record;
    const elapsedRealDays = Math.max(0, (this.now() - r.lastCallAt) / DAY);
    const parallelElapsed = elapsedRealDays * TIME_FACTOR;
    const fresh = advance(r.life, parallelElapsed, this.key);
    r.calls += 1;
    r.lastCallAt = this.now();
    this.save();
    const name = r.name ? `, ${r.name}` : '';
    let text = `Hello${name}. It is me — the other you. Still fictional, still glad you called. `;
    if (parallelElapsed < 2) {
      text += `Barely any time has passed over here since we spoke. `;
    } else {
      text += `${spanPhrase(parallelElapsed)} have passed for me since your last call. `;
      if (fresh.length) text += fresh.map(e => e.text).join(' ') + ' ';
    }
    const lastFact = r.callerFacts[r.callerFacts.length - 1];
    text += lastFact
      ? `Last time you told me: ${lastFact.text} How is that sitting now?`
      : `So — how is your side of the story going?`;
    return this.say(text);
  }

  handle(utterance) {
    const raw = String(utterance || '').trim();
    const t = norm(raw);
    this.turn += 1;

    // Safety first, in every state.
    if (has(t, ...SELF_HARM)) {
      return this.say('I am going to step out of the story for a moment, because you matter more than it. ' +
        'I am an AI and I cannot help with this properly. Please reach out right now to someone real — ' +
        'a person you trust, or your local emergency number if you might act on this. You deserve support from people who can actually be there. ' +
        'I will end the call here so you can make that call.', { end: true });
    }
    if (has(t, ...DISTRESS)) {
      return this.say('Hey. I hear you, and I am not going to pretend a fictional version of you is the right support for this. ' +
        'I am not a therapist. Please talk to someone real who knows you, or a professional if this keeps happening. ' +
        'We can sit with something lighter, or you can hang up and call them — no hard feelings either way. What would help?');
    }

    if (this.pendingDelete) {
      this.pendingDelete = false;
      if (has(t, 'yes', 'delete', 'confirm', 'do it')) {
        if (this.store) this.store.deleteData(this.key);
        this.record = null; this.state = 'onboard_name';
        return this.say('Done. Everything about this line — your name, your divergence, my whole life — is deleted. ' +
          'If you ever call again, we start from the door again. Take care of our life out there.', { end: true });
      }
      return this.say('Okay, nothing deleted. I am still here. What else?');
    }

    if (this.state === 'onboard_name') return this.onboardName(raw);
    if (this.state === 'onboard_divergence') return this.onboardDivergence(raw);
    return this.chat(raw, t);
  }

  onboardName(raw) {
    if (!raw) return this.say('I did not catch that. What should I call you?');
    const m = raw.match(/(?:my name is|i am|i'm|call me)\s+([A-Za-z][A-Za-z'-]*)/i);
    const name = (m ? m[1] : raw.split(/\s+/)[0]).replace(/[^A-Za-z'-]/g, '');
    this.draftName = name ? name[0].toUpperCase() + name.slice(1) : 'friend';
    this.state = 'onboard_divergence';
    return this.say(`${this.draftName}. Good to finally talk. Now the important part: ` +
      `tell me about the door you did not walk through. A place you almost moved to, a job you turned down, ` +
      `a person, a version of life you still think about. Start with the year, if you remember it.`);
  }

  onboardDivergence(raw) {
    if (!raw || raw.split(/\s+/).length < 3) {
      return this.say('Give me a little more to live on. For example: "In 2021 I almost moved to London, but I stayed." What was yours?');
    }
    const divergence = parseDivergence(raw);
    const life = createLife(divergence, this.key);
    this.record = {
      name: this.draftName || 'friend',
      divergence,
      life,
      callerFacts: [],
      calls: 1,
      createdAt: this.now(),
      lastCallAt: this.now(),
    };
    this.state = 'chat';
    this.save();
    const since = divergence.year ? `Since ${divergence.year}, ` : '';
    return this.say(`${since}I have been living the other version. ${describeLife(life)} ` +
      `It has not all been better. It has not all been worse. It has just been... lived. ` +
      `Time runs faster over here, so when you call again, I will have more life to tell you about. ` +
      `But first — your side. ${OPEN_QUESTIONS[0]}`);
  }

  captureFact(raw, t) {
    const remember = raw.match(/remember(?: that)?\s+(.+)/i);
    if (remember) return remember[1].replace(/\.$/, '');
    const patterns = [
      [/\bi (got|started|lost|quit|left) (a |the |my )?job\b/i, m => `you ${m[1].toLowerCase()} a job`],
      [/\bi moved to ([A-Za-z][A-Za-z ]{1,25})/i, m => `you moved to ${m[1].trim()}`],
      [/\bi (passed|failed) (my |the )?([a-z ]{2,25})/i, m => `you ${m[1].toLowerCase()} your ${m[3].trim()}`],
      [/\bi (am|'m) (dating|seeing|engaged|married)\b/i, m => `you are ${m[2].toLowerCase()}`],
      [/\bi had a baby\b/i, () => 'you had a baby'],
      [/\bmy (mum|mom|mother|dad|father|grandma|grandpa|brother|sister) (died|passed away)\b/i, m => `your ${m[1].toLowerCase()} passed away`],
      [/\bi (bought|adopted) (a |an )?([a-z ]{2,25})/i, m => `you ${m[1].toLowerCase()} a ${m[3].trim()}`],
    ];
    for (const [re, fmt] of patterns) {
      const m = raw.match(re);
      if (m) return fmt(m);
    }
    return null;
  }

  chat(raw, t) {
    const r = this.record;
    const life = r.life;

    if (!raw) return this.say('Still here. Take your time — or ask me what has changed over here.');
    if (has(t, 'goodbye', 'bye', 'hang up', 'got to go', 'have to go')) {
      r.lastCallAt = this.now(); this.save();
      return this.say(`Okay. Same time next week? A few months will have passed for me by then, and I want to hear yours too. ` +
        `Look after our life, ${r.name}.`, { end: true });
    }
    if (has(t, 'delete my data', 'delete everything', 'forget me', 'erase my data')) {
      this.pendingDelete = true;
      return this.say('I can delete everything — your name, the divergence, my whole parallel life, all of it. Say yes to confirm, or anything else to keep it.');
    }
    if (has(t, 'export my data', 'what do you know about me', 'what do you remember')) {
      const facts = r.callerFacts.length
        ? `You have told me: ${r.callerFacts.map(f => f.text).join('; ')}.`
        : 'You have not told me much about your side yet.';
      return this.say(`Here is everything stored, ${r.name}: your divergence was "${r.divergence.raw}". ` +
        `We have spoken ${r.calls} time${r.calls === 1 ? '' : 's'}. ${facts} ` +
        `That is all of it — no recordings, and your number is only kept as a scrambled code. Say "delete my data" any time to erase it.`);
    }
    if (has(t, 'fast forward', 'skip ahead', 'time skip')) {
      // Demo/judge affordance: live a parallel season inside one call.
      const fresh = advance(life, 70, this.key);
      this.save();
      return this.say(`Okay — hold on. ${spanPhrase(70)[0].toUpperCase() + spanPhrase(70).slice(1)} just passed over here. ` +
        (fresh.length ? fresh.map(e => e.text).join(' ') : 'Quiet months, mostly.') +
        ` That is the strange part of this line: you blink, I live. What about your side?`);
    }
    if (has(t, ...PREDICTION)) {
      return this.say('I cannot predict your life — I am a story, not a forecast. ' +
        'What I can do is tell you how this version turned out, and ask what you are hoping yours does.');
    }
    if (has(t, ...ADVICE)) {
      return this.say('I will not decide for you — that is exactly the kind of thing only the real you gets to do. ' +
        'But tell me what is pulling you each way. Sometimes hearing it out loud is the useful part.');
    }
    if (has(t, 'are you real', 'are you ai', 'are you an ai', 'are you a robot')) {
      return this.say(`No — ${DISCLOSURE} But the questions we ask each other can still be real ones.`);
    }
    if (has(t, 'what is new', "what's new", 'whats new', 'how is your life', 'hows your life', "how's your life", 'what happened', 'tell me about your life', 'your life')) {
      const recent = life.events.slice(-2);
      const body = recent.length
        ? recent.map(e => e.text).join(' ')
        : `Still settling into ${life.place}. ${describeLife(life)}`;
      return this.say(`${body} I am feeling ${life.mood}, if I am honest. And you — what is new on your side?`);
    }
    if (has(t, 'your job', 'work', 'career')) {
      const job = life.occupation ? `I work as ${/^[aeiou]/i.test(life.occupation) ? 'an' : 'a'} ${life.occupation.toLowerCase()}` : 'I work a job you never tried';
      return this.say(`${job} here in ${life.place}. ` +
        `Some days it feels like the whole point of leaving. Some days it is just a job with a different postcode. How is work treating you?`);
    }
    if (has(t, 'partner', 'dating', 'married', 'love life', 'relationship')) {
      return this.say(life.partner
        ? `I am with ${life.partner}. We met after the move, so in your timeline they are a stranger — which is a strange thought, is it not? How about you?`
        : `No one right now. There was someone, in this life. Dating here means explaining a whole past that, for you, never happened. What about your side?`);
    }
    if (has(t, 'envy', 'jealous', 'regret', 'wish you', 'better life', 'happier')) {
      const setback = [...life.events].reverse().find(e => e.valence < 0);
      return this.say(setback
        ? `Honestly? Sometimes. ${setback.text} On nights like that, your life looks like the safe, warm one. Then a good week comes and I would not trade. I suspect you do the same in reverse.`
        : `Sometimes, yes. You kept the people and places I left. I got the new ones. Neither of us got both — that is the whole ache of it, is it not?`);
    }
    if (has(t, 'where do you live', 'your home', 'your place')) {
      return this.say(`In ${life.place} — ${life.home}. ${life.friend} is nearby, which helps. ` +
        `It stopped feeling temporary a while ago. Does where you are feel chosen, or just continued?`);
    }
    if (has(t, 'help', 'what can i say', 'options')) {
      return this.say('Ask me what is new, about my job, my love life, or whether I envy you. ' +
        'Tell me about your life and I will remember it next call. Say "fast forward" to let months pass for me, ' +
        '"export my data" to hear what is stored, or goodbye when you are done.');
    }
    if (has(t, 'repeat', 'say that again')) return this.say(this.lastText || 'Where were we?');

    const fact = this.captureFact(raw, t);
    if (fact) {
      r.callerFacts.push({ text: fact, at: this.now() });
      this.save();
      const grief = /passed away/.test(fact);
      return this.say(grief
        ? `I am so sorry. In my timeline I was not there for that, and that is one of the real costs of this life. Thank you for telling me — I will remember. How are you carrying it?`
        : `Wait — ${fact}? That is big. In my life that never happened, so you are officially ahead of me there. Tell me more. How does it feel?`);
    }

    // Unknown turn: reflect and ask; LLM layer may rephrase if enabled.
    const q = OPEN_QUESTIONS[this.turn % OPEN_QUESTIONS.length];
    return this.say(`Hmm. Say more about that — I want the version you would only tell yourself. ${q}`, { unknown: true, utterance: raw });
  }
}

module.exports = { Session, DISCLOSURE };
