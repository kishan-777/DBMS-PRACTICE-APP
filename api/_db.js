import mysql from 'mysql2/promise';
import crypto from 'node:crypto';

export function getDbConfig() {
  if (process.env.MYSQL_URL) {
    const parsed = new URL(process.env.MYSQL_URL);
    const sslMode = (parsed.searchParams.get('ssl-mode') || parsed.searchParams.get('ssl') || '').toLowerCase();
    const useSsl = process.env.MYSQL_SSL === 'true' || sslMode === 'required' || sslMode === 'true' || sslMode === 'verify_ca' || sslMode === 'verify_identity';
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname ? parsed.pathname.replace(/^\//, '') || undefined : undefined,
      multipleStatements: false,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    };
  }
  return {
    host: process.env.MYSQL_HOST || 'localhost',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || undefined,
    multipleStatements: false,
    ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  };
}

export function normalizeUserSql(sql) {
  const s = (sql || '').trim();
  if (!s) return '';
  const hasDelim = /^\s*DELIMITER\b/im.test(s);
  if (!hasDelim && s.includes('$$')) {
    return `DELIMITER $$\n${s}\nDELIMITER ;\n`;
  }
  return s;
}

/**
 * Split SQL script into executable statements respecting DELIMITER // or DELIMITER $$.
 */
export function splitSqlStatements(script) {
  const lines = script.replace(/\r\n/g, '\n').split('\n');
  let delimiter = ';';
  let buffer = '';
  const stmts = [];

  for (const line of lines) {
    const delimMatch = line.match(/^\s*DELIMITER\s+(\S+)\s*$/i);
    if (delimMatch) {
      if (buffer.trim()) {
        stmts.push(buffer.trim());
        buffer = '';
      }
      delimiter = delimMatch[1];
      continue;
    }

    buffer += (buffer ? '\n' : '') + line;

    // Check if buffer ends with active delimiter (ignoring trailing whitespace)
    let trimmed = buffer.trimEnd();
    while (trimmed.endsWith(delimiter)) {
      const before = trimmed.slice(0, trimmed.length - delimiter.length).trim();
      if (before) stmts.push(before);
      buffer = '';
      trimmed = '';
    }
  }

  if (buffer.trim()) {
    const cleaned = buffer.trim().endsWith(delimiter)
      ? buffer.trim().slice(0, -delimiter.length).trim()
      : buffer.trim();
    if (cleaned) stmts.push(cleaned);
  }
  return stmts;
}

function escapeHtml(s) {
  return String(s ?? 'NULL')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function rowsToHtmlTable(rows, fields) {
  if (!Array.isArray(rows) || !fields) return '';
  const cols = fields.map((f) => f.name);
  let html = '<TABLE BORDER=1><TR>';
  for (const c of cols) html += `<TH>${escapeHtml(c)}</TH>`;
  html += '</TR>';
  for (const row of rows) {
    html += '<TR>';
    for (const c of cols) {
      const val = row[c] === null || row[c] === undefined ? 'NULL' : row[c];
      html += `<TD>${escapeHtml(val)}</TD>`;
    }
    html += '</TR>';
  }
  html += '</TABLE>';
  return html;
}

export function normalizeHtmlTables(html) {
  const matches = (html || '').match(/<TABLE[\s\S]*?<\/TABLE>/gi) || [];
  return matches
    .join('')
    .replace(/\bsb_[0-9a-f]{12}\b/gi, 'sandbox_db')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeHtmlRows(html) {
  return normalizeHtmlTables(html)
    .replace(/<TR>\s*(?:<TH>[\s\S]*?<\/TH>\s*)+<\/TR>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Replace whole-word identifier references outside quotes and comments so table/view/routine
 * names match the exact casing stored in MySQL (handles Linux lower_case_table_names=0).
 */
function alignIdentifiers(sql, canonicalNames) {
  if (!sql || !canonicalNames || canonicalNames.length === 0) return sql;
  const map = new Map();
  for (const name of canonicalNames) {
    if (name) map.set(name.toLowerCase(), name);
  }
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    // Single or double quoted string literal
    if (ch === "'" || ch === '"') {
      const q = ch;
      let j = i + 1;
      while (j < n) {
        if (sql[j] === '\\') { j += 2; continue; }
        if (sql[j] === q) {
          if (sql[j + 1] === q) { j += 2; continue; }
          j++;
          break;
        }
        j++;
      }
      out += sql.slice(i, j);
      i = j;
    } else if (ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      const j = end === -1 ? n : end + 1;
      out += sql.slice(i, j);
      i = j;
    } else if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      const j = end === -1 ? n : end + 2;
      out += sql.slice(i, j);
      i = j;
    } else if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const word = sql.slice(i, j);
      const prevNonSpace = out.trimEnd().slice(-1);
      // Do not rewrite column names after a dot (e.g. tbl.col)
      if (prevNonSpace !== '.' && map.has(word.toLowerCase())) {
        out += map.get(word.toLowerCase());
      } else {
        out += word;
      }
      i = j;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function collectDeclaredObjectNames(sql) {
  const names = [];
  const seen = new Set();
  const re = /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|PROCEDURE|FUNCTION|TRIGGER)\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z_][A-Za-z0-9_]*)`?/gi;
  let m;
  while ((m = re.exec(sql || '')) !== null) {
    const key = m[1].toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(m[1]);
    }
  }
  return names;
}

async function getDbObjectNames(conn) {
  const names = [];
  try {
    const [tbls] = await conn.query(
      'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
    );
    for (const t of tbls) names.push(t.TABLE_NAME);
    const [routines] = await conn.query(
      'SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()'
    );
    for (const r of routines) names.push(r.ROUTINE_NAME);
  } catch {}
  return names;
}

export async function resetAndRun(setupSql, userSql, postSql) {
  const cfg = getDbConfig();
  let conn;
  const sandboxDb = `sb_${crypto.randomBytes(6).toString('hex')}`;
  let createdDb = false;

  try {
    conn = cfg.uri ? await mysql.createConnection(cfg.uri) : await mysql.createConnection(cfg);
    // Allow tables without a primary key (e.g. Question 33 trigger guard table) on Aiven MySQL
    try { await conn.query('SET SESSION sql_require_primary_key = 0'); } catch {}

    // Try isolated per-request database
    try {
      await conn.query(`CREATE DATABASE \`${sandboxDb}\``);
      await conn.query(`USE \`${sandboxDb}\``);
      createdDb = true;
    } catch {
      // Fallback if cloud provider restricts CREATE DATABASE (use default DB & clean objects)
      const [dbRows] = await conn.query('SELECT DATABASE() AS db');
      const dbName = dbRows[0]?.db;
      if (dbName) {
        await conn.query('SET FOREIGN_KEY_CHECKS = 0');
        const [tbls] = await conn.query(
          'SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
          [dbName]
        );
        for (const t of tbls) {
          if (t.TABLE_NAME === 'qq_user_progress') continue;
          if (t.TABLE_TYPE === 'VIEW') await conn.query(`DROP VIEW IF EXISTS \`${t.TABLE_NAME}\``);
          else await conn.query(`DROP TABLE IF EXISTS \`${t.TABLE_NAME}\``);
        }
        const [routines] = await conn.query(
          'SELECT ROUTINE_NAME, ROUTINE_TYPE FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?',
          [dbName]
        );
        for (const r of routines) {
          await conn.query(`DROP ${r.ROUTINE_TYPE} IF EXISTS \`${r.ROUTINE_NAME}\``);
        }
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      }
    }

    const htmlParts = [];

    const runStatements = async (stmts) => {
      for (const stmt of stmts) {
        const [result, fields] = await conn.query(stmt);
        // CALL returns array of result sets + OkPacket
        if (Array.isArray(result)) {
          if (fields && Array.isArray(fields) && fields.length > 0 && !Array.isArray(fields[0])) {
            htmlParts.push(rowsToHtmlTable(result, fields));
          } else if (Array.isArray(fields)) {
            // Multi-result from CALL
            for (let i = 0; i < result.length; i++) {
              if (Array.isArray(result[i]) && fields[i]) {
                htmlParts.push(rowsToHtmlTable(result[i], fields[i]));
              }
            }
          }
        }
      }
    };

    let inheritedDelim = '';
    if (setupSql && setupSql.trim()) {
      const dm = [...setupSql.matchAll(/^\s*DELIMITER\s+(\S+)\s*$/gim)].pop();
      if (dm && dm[1] !== ';') inheritedDelim = dm[1];
      await runStatements(splitSqlStatements(setupSql.trim()));
    }

    let norm = normalizeUserSql(userSql);
    if (norm && inheritedDelim && !/^\s*DELIMITER\b/im.test(norm)) {
      norm = `DELIMITER ${inheritedDelim}\n${norm}\nDELIMITER ;\n`;
    }
    if (norm) {
      const setupNames = await getDbObjectNames(conn);
      const userDeclared = collectDeclaredObjectNames(norm);
      const alignedUserSql = alignIdentifiers(norm, [...setupNames, ...userDeclared]);
      await runStatements(splitSqlStatements(alignedUserSql));
    }

    if (postSql && postSql.trim()) {
      const allNames = await getDbObjectNames(conn);
      const postPrefix = (inheritedDelim && !/^\s*DELIMITER\b/i.test(postSql.trimStart()) && postSql.includes(inheritedDelim))
        ? `DELIMITER ${inheritedDelim}\n`
        : 'DELIMITER ;\n';
      const alignedPostSql = alignIdentifiers(postPrefix + postSql.trim(), allNames);
      await runStatements(splitSqlStatements(alignedPostSql));
    }

    return { ok: true, stdout: htmlParts.join('\n'), stderr: '' };
  } catch (err) {
    return {
      ok: false,
      stdout: '',
      stderr: err?.sqlMessage ? `ERROR ${err.errno || ''}: ${err.sqlMessage}` : (err?.message || 'MySQL execution error'),
    };
  } finally {
    if (conn) {
      if (createdDb) {
        try { await conn.query(`DROP DATABASE IF EXISTS \`${sandboxDb}\``); } catch {}
      }
      try { await conn.end(); } catch {}
    }
  }
}
