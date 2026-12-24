import { createClient } from 'jsr:@supabase/supabase-js@2';

// Saif Exam MCP server (Streamable HTTP, stateless). Auth: personal token, ?key= or Bearer.
const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
const str = { type: 'string' };
const tool = (name, description, properties = {}, required = []) => ({ name, description, inputSchema: { type: 'object', properties, required } });
const TOOLS = [
  tool('list_subjects', 'List subjects with their ids.'),
  tool('list_lectures', 'List lectures and their study state.', { subject_id: str }),
  tool('add_lecture', 'Add a lecture to a subject.', { subject_id: str, title: str, description: str }, ['subject_id', 'title']),
  tool('get_lecture_text', 'Approved source texts of a lecture (for summaries, NotebookLM, question writing).', { lecture_id: str }, ['lecture_id']),
  tool('list_mistakes', 'Open mistakes from the mistake bank.'),
  tool('create_exam', 'Create a draft multiple-choice exam. correct is the 0-based index of the right option.', {
    subject_id: str, title: str,
    questions: { type: 'array', items: { type: 'object', properties: { text: str, options: { type: 'array', items: str }, correct: { type: 'integer' }, explanation: str }, required: ['text', 'options', 'correct'] } },
  }, ['subject_id', 'title', 'questions']),
];

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const own = async (table, id, owner) => {
  const row = must(await db.from(table).select('id').eq('id', id).eq('owner_id', owner).maybeSingle());
  if (!row) throw new Error(`${table}: not found`);
};

async function run(name, a, owner) {
  const q = (t, cols) => db.from(t).select(cols).eq('owner_id', owner);
  if (name === 'list_subjects') return must(await q('subjects', 'id,name_ar').eq('is_archived', false));
  if (name === 'list_lectures') {
    let r = q('lectures', 'id,subject_id,title,study_status,is_exam_ready').eq('is_archived', false);
    if (a.subject_id) r = r.eq('subject_id', a.subject_id);
    return must(await r.limit(200));
  }
  if (name === 'add_lecture') {
    await own('subjects', a.subject_id, owner);
    return must(await db.from('lectures').insert({ owner_id: owner, subject_id: a.subject_id, title: a.title, description: a.description ?? null }).select('id,title').single());
  }
  if (name === 'get_lecture_text') {
    return must(await q('lecture_sources', 'title,source_versions!fk_lecture_sources_current_version(extracted_text)').eq('lecture_id', a.lecture_id).eq('approval_status', 'approved'));
  }
  if (name === 'list_mistakes') return must(await q('mistakes', 'question_snapshot,student_answer,correct_answer,explanation_snapshot').neq('review_status', 'mastered').limit(50));
  if (name === 'create_exam') {
    await own('subjects', a.subject_id, owner);
    const list = a.questions ?? [];
    if (!list.length || list.length > 100 || list.some((x) => !x.text || !(x.options?.length > 1) || !Number.isInteger(x.correct) || x.correct < 0 || x.correct >= x.options.length))
      throw new Error('1-100 questions, each with text, 2+ options and a valid correct index.');
    const exam = must(await db.from('exams').insert({ owner_id: owner, subject_id: a.subject_id, title: a.title, generation_mode: 'imported' }).select('id').single());
    try {
      for (const [i, x] of list.entries()) {
        const row = must(await db.from('questions').insert({ owner_id: owner, subject_id: a.subject_id, question_type: 'mcq', question_text: x.text, validation_status: 'needs_review' }).select('id').single());
        const ids = { owner_id: owner, question_id: row.id };
        must(await db.from('question_options').insert(x.options.map((o, n) => ({ ...ids, option_key: String.fromCharCode(65 + n), option_text: o, display_order: n }))));
        must(await db.from('question_answer_keys').insert({ ...ids, correct_answer: { value: String.fromCharCode(65 + x.correct) }, explanation: x.explanation ?? null }));
        must(await db.from('exam_questions').insert({ ...ids, exam_id: exam.id, question_order: i + 1 }));
      }
    } catch (e) {
      await db.from('exams').delete().eq('id', exam.id);
      throw e;
    }
    return { exam_id: exam.id, questions: list.length };
  }
  throw new Error('Unknown tool');
}

const json = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get('key') || (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const { data: auth } = await db.from('mcp_tokens').select('owner_id').eq('token_hash', hash).maybeSingle();
  if (!auth) return json({ error: 'unauthorized' }, 401);
  if (req.method !== 'POST') return json(null, 405);
  const msg = await req.json().catch(() => null);
  if (!msg?.method) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
  if (msg.id === undefined) return json(null, 202);
  const reply = (result) => json({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.method === 'initialize') return reply({ protocolVersion: msg.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'saif-exam', version: '1.0.0' } });
  if (msg.method === 'ping') return reply({});
  if (msg.method === 'tools/list') return reply({ tools: TOOLS });
  if (msg.method === 'tools/call') {
    try {
      const out = await run(msg.params?.name, msg.params?.arguments ?? {}, auth.owner_id);
      return reply({ content: [{ type: 'text', text: JSON.stringify(out) }] });
    } catch (e) {
      return reply({ content: [{ type: 'text', text: String(e.message) }], isError: true });
    }
  }
  return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
});
