'use strict';
/** TwiML builders. Two modes:
 *  - relay: <Connect><ConversationRelay> (needs upgraded account / credit)
 *  - gather: <Gather input="speech"> loop (works on trial today)
 */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function relayTwiml({ wsUrl, welcome, voice }) {
  // TODO(live-verify): confirm ConversationRelay attributes against current
  // Twilio docs once credit lands (voice id, language, interruptible).
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${esc(wsUrl)}" welcomeGreeting="${esc(welcome)}" voice="${esc(voice || 'en-US-Journey-F')}" language="en-US" interruptible="true" />
  </Connect>
</Response>`;
}

function gatherTwiml({ say, actionUrl, voice, end }) {
  const v = esc(voice || 'Polly.Joanna');
  if (end) return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Say voice="${v}">${esc(say)}</Say><Hangup/></Response>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" speechTimeout="auto" action="${esc(actionUrl)}" method="POST" language="en-US">
    <Say voice="${v}">${esc(say)}</Say>
  </Gather>
  <Redirect method="POST">${esc(actionUrl)}?silence=1</Redirect>
</Response>`;
}
module.exports = { relayTwiml, gatherTwiml, esc };
