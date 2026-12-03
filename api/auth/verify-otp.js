import crypto from 'node:crypto';
import { signOtp } from './send-otp.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const { email, code, token, expiresAt } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').trim();

  if (!/^\d{4}$/.test(cleanCode)) {
    return res.status(400).json({ ok: false, error: 'Please enter the 4-digit code.' });
  }
  if (!expiresAt || Date.now() > Number(expiresAt)) {
    return res.status(400).json({ ok: false, error: 'Code expired. Please request a new 4-digit code.' });
  }

  const expected = signOtp(cleanEmail, cleanCode, Number(expiresAt));
  const a = Buffer.from(String(token || ''), 'utf8');
  const b = Buffer.from(expected, 'utf8');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(400).json({ ok: false, error: 'Invalid 4-digit code. Please check and try again.' });
  }

  return res.status(200).json({ ok: true, verified: true });
}
