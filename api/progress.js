import mysql from 'mysql2/promise';
import { getDbConfig } from './_db.js';

async function getProgressConnection() {
  const cfg = getDbConfig();
  const conn = cfg.uri ? await mysql.createConnection(cfg.uri) : await mysql.createConnection(cfg);
  let tableRef = 'qq_user_progress';
  try {
    await conn.query('CREATE DATABASE IF NOT EXISTS `queryquest_meta`');
    tableRef = '`queryquest_meta`.`user_progress`';
  } catch {
    // Fallback to default database table if CREATE DATABASE is restricted
  }
  await conn.query(`
    CREATE TABLE IF NOT EXISTS ${tableRef} (
      email VARCHAR(190) PRIMARY KEY,
      name VARCHAR(120) NOT NULL DEFAULT '',
      solved_json LONGTEXT NOT NULL,
      code_json LONGTEXT NOT NULL,
      last_qid INT NOT NULL DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  return { conn, tableRef };
}

function safeJsonParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let conn;
  try {
    const ctx = await getProgressConnection();
    conn = ctx.conn;
    const { tableRef } = ctx;

    if (req.method === 'GET') {
      const email = String(req.query?.email || '').trim().toLowerCase();
      if (!email) return res.status(400).json({ ok: false, error: 'Missing email' });

      const [rows] = await conn.query(
        `SELECT name, solved_json, code_json, last_qid, updated_at FROM ${tableRef} WHERE email = ?`,
        [email]
      );
      if (!rows || rows.length === 0) {
        return res.status(200).json({ ok: true, found: false, solved: [], codeMap: {}, lastQid: 1 });
      }
      const row = rows[0];
      return res.status(200).json({
        ok: true,
        found: true,
        name: row.name || '',
        solved: safeJsonParse(row.solved_json, []),
        codeMap: safeJsonParse(row.code_json, {}),
        lastQid: Number(row.last_qid) || 1,
        updatedAt: row.updated_at,
      });
    }

    // POST: merge & upsert progress
    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    if (!email) return res.status(400).json({ ok: false, error: 'Missing email' });

    const incomingSolved = Array.isArray(body.solved) ? body.solved.map(Number).filter(Boolean) : [];
    const incomingCodeMap = body.codeMap && typeof body.codeMap === 'object' ? body.codeMap : {};
    const incomingLastQid = Number(body.lastQid) || 1;

    const [existingRows] = await conn.query(
      `SELECT name, solved_json, code_json, last_qid FROM ${tableRef} WHERE email = ?`,
      [email]
    );

    let mergedSolved = new Set(incomingSolved);
    let mergedCodeMap = {};
    let finalName = name;
    let finalLastQid = incomingLastQid;

    if (existingRows && existingRows.length > 0) {
      const ex = existingRows[0];
      const exSolved = safeJsonParse(ex.solved_json, []);
      for (const id of exSolved) mergedSolved.add(Number(id));
      const exCode = safeJsonParse(ex.code_json, {});
      mergedCodeMap = { ...exCode };
      if (!finalName && ex.name) finalName = ex.name;
      if (!body.lastQid && ex.last_qid) finalLastQid = Number(ex.last_qid) || 1;
    }

    for (const [qid, sql] of Object.entries(incomingCodeMap)) {
      if (typeof sql === 'string' && sql.trim() !== '') {
        mergedCodeMap[qid] = sql;
      } else if (typeof sql === 'string' && sql === '' && mergedCodeMap[qid] === undefined) {
        mergedCodeMap[qid] = '';
      }
    }

    const solvedArr = [...mergedSolved].sort((a, b) => a - b);
    await conn.query(
      `INSERT INTO ${tableRef} (email, name, solved_json, code_json, last_qid)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         solved_json = VALUES(solved_json),
         code_json = VALUES(code_json),
         last_qid = VALUES(last_qid)`,
      [email, finalName, JSON.stringify(solvedArr), JSON.stringify(mergedCodeMap), finalLastQid]
    );

    return res.status(200).json({
      ok: true,
      solved: solvedArr,
      codeMap: mergedCodeMap,
      lastQid: finalLastQid,
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      error: err?.sqlMessage || err?.message || 'Cloud sync unavailable',
    });
  } finally {
    if (conn) {
      try { await conn.end(); } catch {}
    }
  }
}
