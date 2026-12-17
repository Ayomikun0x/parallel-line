'use strict';
/**
 * The Parallel Line server (zero dependencies, Node >= 18).
 * Routes:
 *   GET  /health          -> ok
 *   POST /voice           -> TwiML entry (mode from MODE env: relay|gather)
 *   POST /voice/gather    -> Gather speech loop (trial-friendly)
 *   WS   /relay           -> Conversation Relay websocket
 * Caller identity: Twilio `From` number -> SHA-256 hash (src/store.js).
 * The raw number is never stored. Sessions keyed by CallSid / websocket;
 * the parallel life itself persists in the store between calls.
 */
const http = require('http');
const { Session } = require('./brain');
const { Store, callerKey } = require('./store');
const { relayTwiml, gatherTwiml } = require('./twiml');
const { handleUpgrade } = require('./ws');
const { llmFallback } = require('./llm');

const PORT = process.env.PORT || 8080;
const MODE = process.env.MODE || 'gather'; // switch to 'relay' after upgrade
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const store = new Store();
const sessions = new Map();

async function respond(session, utterance) {
  let r = session.handle(utterance);
  if (r.unknown) {
    const llm = await llmFallback(r.utterance, session);
    if (llm) r = session.say(llm);
  }
  return r;
}

function readBody(req) {
  return new Promise(resolve => {
    let d = ''; req.on('data', c => d += c); req.on('end', () => resolve(new URLSearchParams(d)));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const xml = body => { res.writeHead(200, { 'content-type': 'text/xml' }); res.end(body); };

  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }

  if (url.pathname === '/voice' && req.method === 'POST') {
    const form = await readBody(req);
    const callSid = form.get('CallSid') || 'test';
    const key = callerKey(form.get('From') || 'anonymous');
    if (MODE === 'relay') {
      const wsUrl = PUBLIC_URL.replace(/^http/, 'ws') + '/relay';
      // Welcome greeting needs the caller's record (returning vs new), so
      // build it here; the relay session re-derives state from the store.
      const welcome = new Session({ store, key }).greet().text;
      return xml(relayTwiml({ wsUrl, welcome, voice: process.env.RELAY_VOICE }));
    }
    const s = new Session({ store, key });
    sessions.set(callSid, s);
    return xml(gatherTwiml({ say: s.greet().text, actionUrl: `${PUBLIC_URL}/voice/gather` }));
  }

  if (url.pathname === '/voice/gather' && req.method === 'POST') {
    const form = await readBody(req);
    const callSid = form.get('CallSid') || 'test';
    const key = callerKey(form.get('From') || 'anonymous');
    const s = sessions.get(callSid) || new Session({ store, key });
    sessions.set(callSid, s);
    const speech = url.searchParams.get('silence') ? '' : (form.get('SpeechResult') || '');
    const r = await respond(s, speech);
    if (r.end) sessions.delete(callSid);
    return xml(gatherTwiml({ say: r.text, actionUrl: `${PUBLIC_URL}/voice/gather`, end: r.end }));
  }

  res.writeHead(404); res.end('not found');
});

/**
 * Conversation Relay protocol (per Twilio docs):
 *  In : {type:'setup', callSid, from, to, ...}
 *       {type:'prompt', voicePrompt, lang, last}
 *       {type:'interrupt', utteranceUntilInterrupt}
 *       {type:'dtmf', digit}  {type:'error', description}
 *  Out: {type:'text', token, last:true}   (streamed TTS tokens)
 *       {type:'end', handoffData}         (end session)
 * TODO(live-verify): field names/voice ids once credit lands and a real
 * number can call in; adjust here only — brain is transport-independent.
 * Note: greet() already ran for the welcomeGreeting in /voice; the relay
 * session must not greet again (it would double-advance parallel time),
 * so it is created lazily from the setup message's `from` number.
 */
server.on('upgrade', (req, socket) => {
  if (!req.url.startsWith('/relay')) return socket.destroy();
  let session = null;
  const ensure = from => session || (session = new Session({ store, key: callerKey(from || 'anonymous') }));
  handleUpgrade(req, socket, async (msg, api) => {
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (m.type === 'setup') {
      ensure(m.from);
    } else if (m.type === 'prompt' && m.last !== false) {
      const r = await respond(ensure(m.from), m.voicePrompt || '');
      api.send(JSON.stringify({ type: 'text', token: r.text, last: true }));
      if (r.end) api.send(JSON.stringify({ type: 'end', handoffData: '{}' }));
    } else if (m.type === 'interrupt') {
      api.send(JSON.stringify({ type: 'text', token: '', last: true }));
    } else if (m.type === 'dtmf') {
      const map = { '1': "what's new", '2': 'do you envy me', '0': 'repeat', '#': 'goodbye' };
      if (map[m.digit]) {
        const r = await respond(ensure(m.from), map[m.digit]);
        api.send(JSON.stringify({ type: 'text', token: r.text, last: true }));
        if (r.end) api.send(JSON.stringify({ type: 'end', handoffData: '{}' }));
      }
    }
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`The Parallel Line on :${PORT} mode=${MODE} public=${PUBLIC_URL}`));
}
module.exports = { server, sessions, store };
