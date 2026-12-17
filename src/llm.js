'use strict';
/**
 * Optional LLM rephrasing for turns the rule brain reflects on.
 * Disabled unless LLM_API_KEY is set — the demo runs fully without it.
 * Grounding rule: the model speaks as the parallel self using ONLY the
 * supplied state (divergence, life profile, remembered facts). It must
 * never claim to predict the caller's future, give medical/mental-health
 * or financial advice, or break the AI disclosure.
 */
async function llmFallback(utterance, session) {
  const key = process.env.LLM_API_KEY;
  if (!key || !session.record) return null;
  const base = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const r = session.record;
  const state = JSON.stringify({
    callerName: r.name,
    divergence: r.divergence.raw,
    parallelLife: { ...r.life, events: r.life.events.slice(-3) },
    callerFacts: r.callerFacts.map(f => f.text),
  });
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model, max_tokens: 140, temperature: 0.7,
        messages: [
          { role: 'system', content: `You are the caller's parallel self on a phone call: the version of them who made the opposite choice. Warm, specific, a little wistful, never preachy. Max 3 short spoken sentences, end with a question about their life. Use ONLY this state; invent no new facts about your life. Never predict their future, never give medical, mental-health or financial advice. You are a fictional AI and say so if asked. State: ${state}` },
          { role: 'user', content: utterance },
        ],
      }),
    });
    if (!res.ok) return null;
    const j = await res.json();
    return j.choices?.[0]?.message?.content?.trim() || null;
  } catch { return null; }
}
module.exports = { llmFallback };
