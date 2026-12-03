import { QUESTIONS } from '../src/data/questions.js';
import { resetAndRun } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { id } = req.body || {};
  const q = QUESTIONS.find((x) => x.id === Number(id));
  if (!q) return res.status(404).json({ ok: false, error: 'Question not found' });
  if (!q.setup_sql?.trim()) {
    return res.status(200).json({ ok: true, html: "<p class='muted'>No pre-existing tables needed for this question.</p>" });
  }

  const tRes = await resetAndRun(q.setup_sql, '', 'SHOW TABLES;');
  if (!tRes.ok) return res.status(200).json({ ok: false, error: tRes.stderr });

  // Extract table names from <TD>...</TD>
  const tableMatches = [...tRes.stdout.matchAll(/<TD>(.*?)<\/TD>/gi)].map((m) => m[1]);
  const selects = tableMatches.map((t) => `SELECT '${t}' AS _table_name; SELECT * FROM \`${t}\` LIMIT 20;`).join('\n');
  const hRes = await resetAndRun(q.setup_sql, '', selects);
  return res.status(200).json({ ok: hRes.ok, html: hRes.stdout, error: hRes.stderr });
}
