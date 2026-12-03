import { QUESTIONS } from '../src/data/questions.js';
import { resetAndRun } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { id, code } = req.body || {};
  const q = QUESTIONS.find((x) => x.id === Number(id));
  if (!q) return res.status(404).json({ ok: false, error: 'Question not found' });
  if (!code?.trim()) return res.status(200).json({ ok: false, error: 'Editor is empty. Write your SQL first!' });

  const r = await resetAndRun(q.setup_sql, code, q.verify_sql || '');
  return res.status(200).json({ ok: r.ok, html: r.stdout, error: r.stderr });
}
