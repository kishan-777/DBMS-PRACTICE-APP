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
  return matches.join('').replace(/\s+/g, ' ').trim();
}

export async function resetAndRun(setupSql, userSql, postSql) {
  const cfg = getDbConfig();
  let conn;
  const sandboxDb = `sb_${crypto.randomBytes(6).toString('hex')}`;
  let createdDb = false;

  try {
    conn = cfg.uri ? await mysql.createConnection(cfg.uri) : await mysql.createConnection(cfg);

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

    const parts = [];
    if (setupSql && setupSql.trim()) parts.push(setupSql.trim());
    const norm = normalizeUserSql(userSql);
    if (norm) parts.push(norm);
    if (postSql && postSql.trim()) parts.push('DELIMITER ;\n' + postSql.trim());

    const stmts = splitSqlStatements(parts.join('\n'));
    const htmlParts = [];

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
