import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { QUESTIONS } from '../src/data/questions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, '.mysql_config.json');
const MYSQL_EXE = 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe';
const SANDBOX_DB = 'practice_sandbox';

const DEFAULT_CONFIG = { host: 'localhost', port: 3306, user: 'root', password: '' };

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) };
    }
  } catch {}
  return { ...DEFAULT_CONFIG };
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
}

function normalizeUserSql(sql) {
  const s = (sql || '').trim();
  if (!s) return '';
  const hasDelim = /^\s*DELIMITER\b/im.test(s);
  if (!hasDelim && s.includes('$$')) {
    return `DELIMITER $$\n${s}\nDELIMITER ;\n`;
  }
  return s;
}

function runMysql(sqlScript, cfg, htmlMode = true) {
  return new Promise((resolve) => {
    const args = [
      `--host=${cfg.host}`,
      `--port=${cfg.port}`,
      `--user=${cfg.user}`,
      '--default-character-set=utf8mb4',
      htmlMode ? '-H' : '-t',
    ];
    const env = { ...process.env };
    if (cfg.password) env.MYSQL_PWD = cfg.password;
    else delete env.MYSQL_PWD;

    const child = spawn(MYSQL_EXE, args, { env });
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 15000);

    child.stdout.on('data', (d) => { stdout += d.toString('utf-8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf-8'); });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, stdout: '', stderr: `mysql.exe error: ${err.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        return resolve({ ok: false, stdout: '', stderr: 'Query timed out after 15 seconds (possible infinite loop!).' });
      }
      const cleanErr = stderr
        .split(/\r?\n/)
        .filter((ln) => !ln.includes('Using a password on the command line'))
        .join('\n')
        .trim();
      resolve({ ok: code === 0, stdout: stdout.trim(), stderr: cleanErr });
    });

    child.stdin.write(sqlScript);
    child.stdin.end();
  });
}

function resetAndRun(setupSql, userSql, postSql, cfg, htmlMode = true) {
  const parts = [
    `DROP DATABASE IF EXISTS ${SANDBOX_DB};`,
    `CREATE DATABASE ${SANDBOX_DB};`,
    `USE ${SANDBOX_DB};`,
  ];
  if (setupSql && setupSql.trim()) parts.push(setupSql.trim());
  const norm = normalizeUserSql(userSql);
  if (norm) parts.push(norm);
  if (postSql && postSql.trim()) parts.push('DELIMITER ;\n' + postSql.trim());
  return runMysql(parts.join('\n') + '\n', cfg, htmlMode);
}

function normalizeHtmlTables(html) {
  const matches = html.match(/<TABLE[\s\S]*?<\/TABLE>/gi) || [];
  return matches.join('').replace(/\s+/g, ' ').trim();
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); }
    });
  });
}

function sendJson(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:5050');
  const cfg = loadConfig();

  if (req.method === 'GET' && url.pathname === '/api/config') {
    return sendJson(res, { host: cfg.host, port: cfg.port, user: cfg.user, has_password: Boolean(cfg.password) });
  }

  if (req.method === 'POST' && url.pathname === '/api/config') {
    const body = await readJson(req);
    const newCfg = {
      host: body.host || cfg.host,
      port: Number(body.port || cfg.port),
      user: body.user || cfg.user,
      password: body.password ?? cfg.password,
    };
    const r = await runMysql('SELECT VERSION() AS mysql_version;', newCfg, false);
    if (r.ok) {
      saveConfig(newCfg);
      return sendJson(res, { ok: true, message: 'Connected to MySQL 8.0!', details: r.stdout });
    }
    return sendJson(res, { ok: false, error: r.stderr || 'Connection failed' }, 400);
  }

  if (req.method === 'POST' && url.pathname === '/api/test-connection') {
    const r = await runMysql('SELECT VERSION() AS mysql_version;', cfg, false);
    return sendJson(res, { ok: r.ok, details: r.stdout, error: r.stderr });
  }

  if (req.method === 'POST' && url.pathname === '/api/schema') {
    const body = await readJson(req);
    const q = QUESTIONS.find((x) => x.id === Number(body.id));
    if (!q) return sendJson(res, { ok: false, error: 'Question not found' }, 404);
    if (!q.setup_sql?.trim()) {
      return sendJson(res, { ok: true, html: "<p class='muted'>No pre-existing tables needed for this question.</p>" });
    }
    const tRes = await resetAndRun(q.setup_sql, '', 'SHOW TABLES;', cfg, false);
    if (!tRes.ok) return sendJson(res, { ok: false, error: tRes.stderr });
    const tables = tRes.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|') && !l.startsWith('| Tables_in_'))
      .map((l) => l.replace(/\|/g, '').trim())
      .filter(Boolean);
    const selects = tables.map((t) => `SELECT '${t}' AS _table_name; SELECT * FROM ${t} LIMIT 20;`).join('\n');
    const hRes = await resetAndRun(q.setup_sql, '', selects, cfg, true);
    return sendJson(res, { ok: hRes.ok, html: hRes.stdout, error: hRes.stderr });
  }

  if (req.method === 'POST' && url.pathname === '/api/run') {
    const body = await readJson(req);
    const q = QUESTIONS.find((x) => x.id === Number(body.id));
    if (!q) return sendJson(res, { ok: false, error: 'Question not found' }, 404);
    if (!body.code?.trim()) return sendJson(res, { ok: false, error: 'Editor is empty. Write your SQL first!' });
    const r = await resetAndRun(q.setup_sql, body.code, q.verify_sql || '', cfg, true);
    return sendJson(res, { ok: r.ok, html: r.stdout, error: r.stderr });
  }

  if (req.method === 'POST' && url.pathname === '/api/check') {
    const body = await readJson(req);
    const q = QUESTIONS.find((x) => x.id === Number(body.id));
    if (!q) return sendJson(res, { ok: false, error: 'Question not found' }, 404);
    if (!body.code?.trim()) return sendJson(res, { ok: false, passed: false, error: 'Editor is empty!', cases: [] });

    if (q.trigger_tests) {
      const cases = [];
      let allPassed = true;
      for (const tc of q.trigger_tests) {
        const r = await resetAndRun(q.setup_sql, body.code, tc.sql, cfg, true);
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
      return sendJson(res, { ok: true, passed: allPassed, cases, your_html: '', expected_html: '' });
    }

    const verify = q.verify_sql || '';
    const uRes = await resetAndRun(q.setup_sql, body.code, verify, cfg, true);
    const rRes = await resetAndRun(q.setup_sql, q.solution, verify, cfg, true);

    if (!uRes.ok) {
      return sendJson(res, {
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
    const passed = normU === normR && normR !== '';
    const detail = passed ? 'Output matches expected result 100%!' : 'Output does not match expected result. Check Expected vs Your Output.';
    return sendJson(res, {
      ok: true,
      passed,
      cases: [{ name: 'Hidden Test Case 1', passed, detail }],
      your_html: uRes.stdout,
      expected_html: rRes.stdout,
    });
  }

  sendJson(res, { error: 'Not found' }, 404);
});

server.listen(5050, '127.0.0.1', () => {
  console.log('MySQL 8.0 Practice API running at http://127.0.0.1:5050');
});
