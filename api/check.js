import { QUESTIONS } from '../src/data/questions.js';
import { normalizeHtmlRows, normalizeHtmlTables, resetAndRun } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { id, code } = req.body || {};
  const q = QUESTIONS.find((x) => x.id === Number(id));
  if (!q) return res.status(404).json({ ok: false, error: 'Question not found' });
  if (!code?.trim()) return res.status(200).json({ ok: false, passed: false, error: 'Editor is empty!', cases: [] });

  if (q.trigger_tests) {
    const cases = [];
    let allPassed = true;
    for (const tc of q.trigger_tests) {
      const r = await resetAndRun(q.setup_sql, code, tc.sql);
      let passed = false;
      let detail = '';
      if (tc.expect_error == null) {
        passed = r.ok && !r.stderr;
        detail = passed ? 'Insert succeeded as expected.' : `Unexpected error: ${r.stderr}`;
      } else {
        passed = !r.ok && r.stderr.includes(tc.expect_error);
        if (passed) detail = `Correctly raised: '${tc.expect_error}'`;
        else if (r.ok) detail = `Expected error '${tc.expect_error}', but INSERT was allowed!`;
        else detail = `Expected message '${tc.expect_error}', got: ${r.stderr}`;
      }
      if (!passed) allPassed = false;
      cases.push({ name: tc.name, passed, detail });
    }
    return res.status(200).json({ ok: true, passed: allPassed, cases, your_html: '', expected_html: '' });
  }

  const verify = q.footer_sql || q.verify_sql || '';
  if (!q.solution || !q.solution.trim()) {
    const uRes = await resetAndRun(q.setup_sql, code, verify);
    if (!uRes.ok) {
      return res.status(200).json({
        ok: false,
        passed: false,
        error: uRes.stderr,
        cases: [{ name: 'TestPad Execution', passed: false, detail: uRes.stderr }],
        your_html: uRes.stdout,
        expected_html: '',
      });
    }
    return res.status(200).json({
      ok: true,
      passed: true,
      cases: [{ name: 'TestPad Execution', passed: true, detail: 'Executed cleanly on MySQL 8.0! Verify the output table in Console.' }],
      your_html: uRes.stdout,
      expected_html: uRes.stdout,
    });
  }

  const uRes = await resetAndRun(q.setup_sql, code, verify);
  const rRes = await resetAndRun(q.setup_sql, q.solution, verify);

  if (!uRes.ok) {
    return res.status(200).json({
      ok: false,
      passed: false,
      error: uRes.stderr,
      cases: [{ name: 'Hidden Test Case 1', passed: false, detail: uRes.stderr }],
      your_html: uRes.stdout,
      expected_html: rRes.stdout,
    });
  }

  const normU = normalizeHtmlTables(uRes.stdout);
  const normR = normalizeHtmlTables(rRes.stdout);
  const rowsU = normalizeHtmlRows(uRes.stdout);
  const rowsR = normalizeHtmlRows(rRes.stdout);
  const passed =
    (normU === normR && normR !== '') ||
    (rowsU === rowsR && rowsR !== '');
  const detail = passed ? 'Output matches expected result 100%!' : 'Output does not match expected result. Check Expected vs Your Output.';
  return res.status(200).json({
    ok: true,
    passed,
    cases: [{ name: 'Hidden Test Case 1', passed, detail }],
    your_html: uRes.stdout,
    expected_html: rRes.stdout,
  });
}
