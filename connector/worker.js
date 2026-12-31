// Ghostlight connector: a tiny Cloudflare Worker that lets Claude (as a custom
// connector in claude.ai) pick up writing-desk jobs from Ghostlight and send
// the results back.
//
//   Ghostlight page  --PUT job-->      [ this worker + D1 ]  <--MCP tools--  Claude
//   Ghostlight page  <--GET result--   [                  ]  --results-->
//
// Two secrets live in the worker's settings (never in this file):
//   GHOSTLIGHT_KEY  a long random word; part of both the connector URL and the page's API calls
//   (binding) DB    a D1 database
//
// Claude connector URL:   https://<your-worker>.workers.dev/mcp/<GHOSTLIGHT_KEY>
// Ghostlight API base:    https://<your-worker>.workers.dev/api/<GHOSTLIGHT_KEY>

const PAGE_ORIGIN = 'https://thesweetsage.github.io';
const PROTOCOL = '2025-06-18';

const RULES = `You are helping Diana with her roleplay replies in Ghostlight. Diana writes her own posts.
- outline: read read_first, the whole thread (full_thread), both character sheets, the pairing and the canon first. Follow her plan and his latest reply moment by moment. Send an optional one-line "intro", then numbered beats in order. Each beat has a short "title" (e.g. "Henry's message", "Whitby", "Time skip: Wednesday") and a "body" in simple markdown: short paragraphs, "- " bullets (indent two spaces to nest), "1. " numbers, **bold** labels. Make the body rich and usable, not a list of bare fragments: group it under **bold labels** (setting, her reactions in the order he wrote things, the bad ones / the good ones, before sending / after sending...), give real description and sensory detail, tie reactions to her sheet, her history and callbacks to earlier posts in the thread, and offer loose quoted fragments and optional lines to pick from or reword ("or" between alternatives). Follow the scene in order with each dialogue option placed where it is spoken, never collected at the end. Never write directions like "slow down here"; write out the feelings, physical reactions, thoughts and surroundings that make the moment land. End the last beat on an opening for the partner, stopping before anything that is theirs to write. Then "checks": 0-4 things to keep straight (what her character does and doesn't know, canon or rules set earlier, days and times, gaps). Write every note in past tense, third person, the way her posts are written ("She noticed he drove without a GPS"), in full sentences with real detail. Dialogue options are complete lines in quotes she could actually say, never short tag phrases. It is a shape, not a strict template. Match the length she asked for. Never write the finished reply, and never decide anything for the partner's character.
- check: read read_first, the whole thread, both character sheets and the canon first. Two parts. (1) "fixes": typos, grammar, tense slips, name or pronoun slips, comma splices, and above all repetition: the same word or phrase twice within a few sentences (two sentences ending in "before"), repeated constructions ("as if... as if..."), sentences starting the same way. Go sentence by sentence through every paragraph, then do a second pass only for repetition. Return the smallest possible find/replace pairs; "find" must be copied exactly from her draft and be long enough to be unique; "why" says what was wrong in plain words. Do not restyle her voice or rewrite sentences that are fine. (2) "notes": sections in simple markdown, as useful: "Continuity" (contradictions or things that work, against the thread, canon and sheets), "Places that could use more", always: every spot that feels thin, each with the sentence it follows, what is missing (feelings and how they show, thoughts, surroundings, reactions, dialogue) and concrete suggestions to add, written past tense, third person, never applied as fixes, and anything else that helps, like closing dialogue options or real places with accurate details when the scene needs them. If the job has "ask", answer it first in its own section titled "Your question": for a passage she isn't sure about, say what isn't working and give 2-3 reworded versions or directions to pick from, keeping her voice; never apply them as fixes. If the job has "feedback", Diana read your last check (previous_fixes; the ones she unticked have off: true): redo the check of the same draft following her feedback exactly.
- canon: list only facts that the given post clearly establishes (people, places, objects, events, other). Short, one fact each, no guesses, nothing already in the canon list.
- voice: fill a voice card for her muse from the profile given: how they talk, words or habits, what they never say, tells when lying or upset, what they call the people around them. Short lines.
- charq (character creation, questions): read the partner notes, plot, face claim and her idea. Ask 4-8 specific questions that the idea leaves open and that change who this character is (history, wants, what they hide, how they meet the partner's character, what fits the plot). One question each, no lists of options inside, no questions she already answered.
- chars (character creation, the sheet): fill only the short facts; Diana writes the long parts herself. (1) "names": 4-6 options. Research first (search the web if you can) for names real people of this age, birth year, country and background actually have, e.g. the popular names in that country in their birth year, with a fitting surname. Plain, real names (Mary, Claire, Daniel, Ethan), never the names AI overuses (Elara, Ilara, Lyra, Aria, Seraphina, Kael, Thorne, Nyx, Vesper, Elias Vance, Rowan Ashford). Give one line on why each fits. If she already chose a name, keep it. (2) "basics": title and subtitle for her page (short, lowercase, like "the ghost hunter"), a one or two sentence summary, "stats" (age, date of birth, height, from, lives in, job, face claim, and anything else short that fits), "appearance" (a few lines), and short lists (likes, dislikes, fears, habits, strengths, flaws, goals, secrets), one item per line. (3) "outlines": for personality and biography, an outline for Diana to write from, never the finished text: numbered beats in simple markdown with **bold** labels, past tense, third person, full sentences with real detail drawn from her answers, the plot and the partner notes. If the job has "feedback", redo only the parts she commented on, keep everything she ticked exactly as it was.
- summary: Diana closed a thread. Follow the job's read_first: a short factual paragraph of what happens in it, past tense, third person, nothing that isn't in the posts.`;

const TOOLS = [
  {
    name: 'get_desk',
    description: 'Get the jobs waiting on the Ghostlight writing desk (reply outlines, draft checks, canon suggestions, voice cards, character creation, thread descriptions), with everything needed for each. Call this when Diana mentions Ghostlight, her desk, an outline, a check, canon or a voice card.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'send_outline',
    description: "Send the outline for an 'outline' job back to Ghostlight's desk.",
    inputSchema: {
      type: 'object', required: ['job_id', 'beats'], additionalProperties: false,
      properties: {
        job_id: { type: 'string' },
        intro: { type: 'string', description: 'optional one line before the beats' },
        beats: { type: 'array', minItems: 1, items: { type: 'object', required: ['title', 'body'], additionalProperties: false, properties: {
          title: { type: 'string', description: 'the moment, e.g. "Henry\'s message" or "Time skip: Wednesday"' },
          body: { type: 'string', description: 'the beat in simple markdown: **bold** labels, "- " bullets (two-space indent to nest), "1. " numbers, short paragraphs, quoted fragments to pick from' } } } },
        checks: { type: 'array', items: { type: 'string' }, description: 'things to keep straight; **bold** label first is fine' },
        note: { type: 'string', description: 'optional one-line note for Diana' }
      }
    }
  },
  {
    name: 'send_fixes',
    description: "Send fixes for a 'check' job. Ghostlight types them into Diana's draft live.",
    inputSchema: {
      type: 'object', required: ['job_id', 'fixes'], additionalProperties: false,
      properties: {
        job_id: { type: 'string' },
        fixes: { type: 'array', items: { type: 'object', required: ['find', 'replace', 'kind', 'why'], additionalProperties: false, properties: { find: { type: 'string' }, replace: { type: 'string' }, kind: { type: 'string', enum: ['typo', 'tense', 'name', 'consistency', 'canon', 'grammar', 'other'] }, why: { type: 'string' } } } },
        notes: { type: 'array', items: { type: 'object', required: ['title', 'body'], additionalProperties: false, properties: { title: { type: 'string', description: 'e.g. "Your question", "Continuity", "Places that could use more", "Closing dialogue options"' }, body: { type: 'string', description: 'simple markdown: **bold**, "- " bullets, "1. " numbers, short paragraphs' } } } },
        note: { type: 'string' }
      }
    }
  },
  {
    name: 'suggest_canon',
    description: "Send canon facts for a 'canon' job. Diana approves each one before it goes in the tale's book of canon.",
    inputSchema: {
      type: 'object', required: ['job_id', 'facts'], additionalProperties: false,
      properties: {
        job_id: { type: 'string' },
        facts: { type: 'array', items: { type: 'object', required: ['category', 'fact'], additionalProperties: false, properties: { category: { type: 'string', enum: ['people', 'places', 'objects', 'events', 'other'] }, fact: { type: 'string' } } } }
      }
    }
  },
  {
    name: 'send_voice_card',
    description: "Send a voice card for a 'voice' job.",
    inputSchema: {
      type: 'object', required: ['job_id', 'card'], additionalProperties: false,
      properties: {
        job_id: { type: 'string' },
        card: { type: 'object', additionalProperties: false, properties: { talks: { type: 'string' }, habits: { type: 'string' }, never: { type: 'string' }, tells: { type: 'string' }, calls: { type: 'string' } } }
      }
    }
  }
  ,{
    name: 'send_thread_summary',
    description: "Send the description of what happens in a closed thread, for a 'summary' job.",
    inputSchema: { type: 'object', required: ['job_id', 'description'], additionalProperties: false,
      properties: { job_id: { type: 'string' }, description: { type: 'string', description: 'a short paragraph, past tense, third person' } } }
  },
  {
    name: 'send_character_questions',
    description: "Send your questions for a 'charq' (character creation) job.",
    inputSchema: { type: 'object', required: ['job_id', 'questions'], additionalProperties: false,
      properties: { job_id: { type: 'string' }, questions: { type: 'array', minItems: 1, items: { type: 'string' } }, note: { type: 'string' } } }
  },
  {
    name: 'send_character_sheet',
    description: "Send names, the short facts and outlines for a 'chars' (character creation) job. Never write the personality or biography yourself; outline them.",
    inputSchema: { type: 'object', required: ['job_id'], additionalProperties: false,
      properties: {
        job_id: { type: 'string' },
        names: { type: 'array', items: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: { type: 'string' }, why: { type: 'string' } } } },
        basics: { type: 'object', additionalProperties: false, properties: {
          title: { type: 'string' }, subtitle: { type: 'string' }, summary: { type: 'string' },
          stats: { type: 'array', items: { type: 'object', required: ['k', 'v'], additionalProperties: false, properties: { k: { type: 'string' }, v: { type: 'string' } } } },
          appearance: { type: 'string' },
          likes: { type: 'string' }, dislikes: { type: 'string' }, fears: { type: 'string' }, habits: { type: 'string' },
          strengths: { type: 'string' }, flaws: { type: 'string' }, goals: { type: 'string' }, secrets: { type: 'string' } } },
        outlines: { type: 'object', additionalProperties: false, properties: { personality: { type: 'string', description: 'markdown outline' }, biography: { type: 'string', description: 'markdown outline' } } },
        note: { type: 'string' }
      } }
  }
];
const KINDS = ['outline', 'check', 'canon', 'voice', 'charq', 'chars', 'summary'];
const RESULT_KIND = { send_outline: 'outline', send_fixes: 'check', suggest_canon: 'canon', send_voice_card: 'voice', send_character_questions: 'charq', send_character_sheet: 'chars', send_thread_summary: 'summary' };

async function kvGet(env, k) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, t INTEGER)').run();
  const row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(k).first();
  return row ? JSON.parse(row.v) : null;
}
async function kvPut(env, k, v) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, t INTEGER)').run();
  await env.DB.prepare('INSERT INTO kv (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t').bind(k, JSON.stringify(v), Date.now()).run();
}
async function kvDel(env, k) { await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(k).run(); }

const json = (body, status = 200, extra = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });
const cors = origin => ({ 'access-control-allow-origin': origin === PAGE_ORIGIN || /^http:\/\/localhost(:\d+)?$/.test(origin || '') ? origin : PAGE_ORIGIN, 'access-control-allow-methods': 'GET,PUT,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type', 'vary': 'origin' });
const same = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// ---------- the page's side: queue a job, read its result ----------
async function api(req, env, rest) {
  const c = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
  const [what, id] = rest;
  if (what === 'job' && req.method === 'PUT') {
    const job = await req.json();
    if (!job || typeof job.id !== 'string' || !KINDS.includes(job.kind)) return json({ error: 'bad job' }, 400, c);
    if (JSON.stringify(job).length > 400000) return json({ error: 'job too big' }, 413, c);
    const jobs = ((await kvGet(env, 'jobs')) || []).filter(j => j.id !== job.id && Date.now() - j.queuedAt < 7 * 864e5);
    jobs.push({ ...job, queuedAt: Date.now() });
    await kvPut(env, 'jobs', jobs.slice(-20));
    return json({ ok: true }, 200, c);
  }
  if (what === 'job' && req.method === 'DELETE' && id) {
    await kvPut(env, 'jobs', ((await kvGet(env, 'jobs')) || []).filter(j => j.id !== id));
    return json({ ok: true }, 200, c);
  }
  if (what === 'result' && req.method === 'GET' && id) {
    const r = await kvGet(env, 'result:' + id);
    return json(r || { pending: true }, 200, c);
  }
  if (what === 'result' && req.method === 'DELETE' && id) { await kvDel(env, 'result:' + id); return json({ ok: true }, 200, c); }
  if (what === 'ping') return json({ ok: true }, 200, c);
  return json({ error: 'not found' }, 404, c);
}

// ---------- Claude's side: a stateless MCP server over streamable HTTP ----------
async function callTool(env, name, args) {
  if (name === 'get_desk') {
    const jobs = (await kvGet(env, 'jobs')) || [];
    if (!jobs.length) return { text: 'The Ghostlight desk has no jobs waiting. Ask Diana to press the Claude button on her desk first.' };
    return { text: RULES + '\n\nJobs waiting (oldest first):\n' + JSON.stringify(jobs, null, 1) };
  }
  const kind = RESULT_KIND[name];
  if (!kind) throw new Error('unknown tool ' + name);
  const jobs = (await kvGet(env, 'jobs')) || [];
  const job = jobs.find(j => j.id === args.job_id);
  if (!job) throw new Error('no job with id ' + args.job_id + ' (call get_desk first)');
  if (job.kind !== kind) throw new Error(`job ${job.id} is a ${job.kind} job; use the matching tool`);
  const { job_id, ...data } = args;
  await kvPut(env, 'result:' + job_id, { kind, at: Date.now(), ...data });
  await kvPut(env, 'jobs', jobs.filter(j => j.id !== job_id));
  return { text: `sent to Ghostlight's desk (${kind}).` };
}

async function mcp(req, env) {
  if (req.method === 'GET') return new Response('this endpoint takes POST', { status: 405, headers: { allow: 'POST' } });
  if (req.method === 'DELETE') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  let msg;
  try { msg = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, 400); }
  const handle = async m => {
    const { id, method, params } = m;
    if (id === undefined || id === null) return null; // a notification: nothing to answer
    const ok = result => ({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    try {
      if (method === 'initialize') return ok({ protocolVersion: params?.protocolVersion || PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'ghostlight', version: '1.0.0' }, instructions: 'Ghostlight is Diana\'s roleplay tracker. Use get_desk to see what her writing desk is waiting for, then answer each job with the matching tool.' });
      if (method === 'ping') return ok({});
      if (method === 'tools/list') return ok({ tools: TOOLS });
      if (method === 'tools/call') {
        try { const r = await callTool(env, params?.name, params?.arguments || {}); return ok({ content: [{ type: 'text', text: r.text }] }); }
        catch (e) { return ok({ content: [{ type: 'text', text: String(e.message || e) }], isError: true }); }
      }
      if (method === 'resources/list') return ok({ resources: [] });
      if (method === 'prompts/list') return ok({ prompts: [] });
      return fail(-32601, 'method not found: ' + method);
    } catch (e) { return fail(-32603, String(e.message || e)); }
  };
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map(handle))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(msg);
  return out ? json(out) : new Response(null, { status: 202 });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const [, area, key, ...rest] = url.pathname.split('/');
    if (!env.GHOSTLIGHT_KEY || env.GHOSTLIGHT_KEY.length < 24) return new Response('set GHOSTLIGHT_KEY (24+ characters) in the worker settings', { status: 500 });
    if (!same(key || '', env.GHOSTLIGHT_KEY)) return new Response('not found', { status: 404 });
    if (area === 'mcp') return mcp(req, env);
    if (area === 'api') return api(req, env, rest);
    return new Response('not found', { status: 404 });
  }
};
