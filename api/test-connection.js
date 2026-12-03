import mysql from 'mysql2/promise';
import { getDbConfig } from './_db.js';

export default async function handler(req, res) {
  const cfg = getDbConfig();
  if (!process.env.MYSQL_URL && !process.env.MYSQL_HOST) {
    return res.status(200).json({
      ok: false,
      error: 'MYSQL_URL not configured on Vercel yet.',
    });
  }
  let conn;
  try {
    conn = cfg.uri ? await mysql.createConnection(cfg.uri) : await mysql.createConnection(cfg);
    const [rows] = await conn.query('SELECT VERSION() AS mysql_version');
    return res.status(200).json({ ok: true, details: rows[0]?.mysql_version || 'MySQL 8.0' });
  } catch (err) {
    return res.status(200).json({ ok: false, error: err.message });
  } finally {
    if (conn) try { await conn.end(); } catch {}
  }
}
