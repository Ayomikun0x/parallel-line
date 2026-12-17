# The Parallel Line

**Phone the version of you who made the opposite choice.**

Everyone has a door they didn't walk through — the city they almost moved
to, the job they turned down, the person they didn't choose. The Parallel
Line is a phone number that answers as the you who *did*.

First call, you name the divergence: *"In 2021 I almost moved to London,
but I stayed."* From that moment, that other life exists. It has a home, a
job, friends, a love life — and it keeps living between your calls. Time
runs faster over there (by default, one real week is roughly ten parallel
weeks), so when you call again, months have passed for them: promotions,
breakups, moves, quiet ordinary weeks. They remember everything you told
them about your life, ask how it's going, and sometimes — honestly — they
envy you.

It's not therapy, not advice, and not a prediction. It's a relationship
with the road not taken.

Built for the **Twilio Voice AI Hackathon, Track 1: Voice AI Agent**
(deadline 26 Jan 2027).

## How it works

```
Caller ──► Twilio number ──► POST /voice
                               ├─ MODE=gather  TwiML <Gather> speech loop (trial-friendly)
                               └─ MODE=relay   <Connect><ConversationRelay> websocket
                                                     │
                              src/brain.js  conversation state machine
                              src/life.js   parallel-life engine (seeded, stateful)
                              src/store.js  per-caller persistence (hashed numbers)
                              src/llm.js    optional LLM rephrasing (off by default)
```

- **Zero dependencies**, Node ≥ 18. `npm start`, done.
- **Rule-based core**: onboarding, divergence parsing, the life engine,
  memory, safety — all work with no paid keys. An optional LLM layer
  (`LLM_API_KEY`) only rephrases open-ended turns, grounded in the stored
  state; it may never invent facts about the parallel life.
- **The life engine** (`src/life.js`): a seeded simulator. Events are
  drawn from weighted templates (~40% wins / 35% ordinary / 25% setbacks),
  mutate the profile (partner, friend, home, mood, savings), and are
  logged so the other you can refer back to them. A parallel life that's
  all wins reads as fantasy; all losses reads as a lecture. The mix is
  the point.
- **Memory**: facts you share ("I got a job", "my mum passed away",
  "remember that…") are captured and recalled on later calls.
- **Demo affordance**: say **"fast forward"** and a parallel season passes
  inside one call — judges don't have to wait a week to see the mechanic.

## Safety & privacy

- **AI disclosure** in the first breath of the first call, repeated on
  return calls: *"I am an AI, a fictional version of you — not a
  prediction, and not the real you."*
- **Not therapy/advice/prediction**: "should I…?" gets reflection, not a
  decision. "Will I…?" gets an honest refusal. Distress gets a gentle
  exit toward real people; self-harm language ends the fiction and points
  to trusted people / local emergency services.
- **Privacy**: callers are keyed by a SHA-256 hash of their number
  (`HASH_SALT`); raw numbers are never stored. No recordings. Say
  **"export my data"** to hear everything stored, **"delete my data"**
  (with confirmation) to erase the whole parallel life.

## Run it

```bash
npm test                 # 15 tests: onboarding, time-skip, memory, safety, HTTP flow
npm run simulate         # talk to your other self in the terminal
npm start                # server on :8080
```

Simulator tricks:

```bash
printf 'Alex\nIn 2021 I almost moved to London\nfast forward\ngoodbye\n' | npm run simulate
CALLER=+15551234567 npm run simulate     # persistent caller
DAYS_LATER=7 CALLER=+15551234567 npm run simulate   # a week has passed…
```

## Twilio setup

1. Deploy anywhere with HTTPS + websockets (Render/Fly/Railway free tiers
   work; note free tiers sleep — wake before judging). Set `PUBLIC_URL`
   to the public base URL and `HASH_SALT` to something private.
2. Buy a voice number in Twilio Console (promo credit covers it) and set
   its voice webhook to `POST https://<your-host>/voice`.
3. Trial accounts: keep `MODE=gather` — the `<Gather>` speech loop works
   today. After redeeming hackathon credit / upgrading, set `MODE=relay`
   for Conversation Relay (barge-in, streaming TTS). Verify Relay field
   names/voice id against current Twilio docs on first live call —
   `TODO(live-verify)` markers in `src/server.js` / `src/twiml.js`.
4. Point `DATA_FILE` at a persistent volume so parallel lives survive
   redeploys.

## Configuration

See `.env.example`. The interesting knob is `TIME_FACTOR` — parallel days
lived per real day (default 10).

## License

MIT — see `LICENSE`.
