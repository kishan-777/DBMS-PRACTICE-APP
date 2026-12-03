import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

function getSecret() {
  return process.env.OTP_SECRET || process.env.MYSQL_URL || 'dbms-practice-app-otp-secret';
}

export function signOtp(email, code, expiresAt) {
  const payload = `${email.toLowerCase()}|${code}|${expiresAt}`;
  return crypto.createHmac('sha256', getSecret()).update(payload).digest('hex');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const { name, email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim();

  if (!cleanName) return res.status(400).json({ ok: false, error: 'Please enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
  }

  const code = String(crypto.randomInt(1000, 10000));
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
  const token = signOtp(cleanEmail, code, expiresAt);

  // 1. Try Resend API if configured
  if (process.env.RESEND_API_KEY) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.MAIL_FROM || 'DBMS Practice App <onboarding@resend.dev>',
          to: [cleanEmail],
          subject: `Your DBMS Practice App Sign-In Code: ${code}`,
          html: `<div style="font-family:sans-serif;padding:16px">
            <h2>Hi ${cleanName},</h2>
            <p>Your 4-digit sign-in code for <b>DBMS Practice App</b> is:</p>
            <div style="font-size:32px;font-weight:700;letter-spacing:6px;color:#0d47a1;margin:14px 0">${code}</div>
            <p style="color:#546e7a;font-size:13px">This code expires in 10 minutes.</p>
          </div>`,
        }),
      });
      if (r.ok) {
        return res.status(200).json({ ok: true, token, expiresAt, mail_sent: true });
      }
    } catch (err) {
      return res.status(500).json({ ok: false, error: `Email send failed: ${err.message}` });
    }
  }

  // 2. Try Gmail / SMTP via nodemailer if configured
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const transporter = nodemailer.createTransport({
        service: process.env.SMTP_HOST ? undefined : 'gmail',
        host: process.env.SMTP_HOST || undefined,
        port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined,
        secure: process.env.SMTP_PORT === '465',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      await transporter.sendMail({
        from: process.env.MAIL_FROM || `"DBMS Practice App" <${process.env.SMTP_USER}>`,
        to: cleanEmail,
        subject: `Your DBMS Practice App Sign-In Code: ${code}`,
        html: `<div style="font-family:sans-serif;padding:16px">
          <h2>Hi ${cleanName},</h2>
          <p>Your 4-digit sign-in code for <b>DBMS Practice App</b> is:</p>
          <div style="font-size:32px;font-weight:700;letter-spacing:6px;color:#0d47a1;margin:14px 0">${code}</div>
          <p style="color:#546e7a;font-size:13px">This code expires in 10 minutes.</p>
        </div>`,
      });
      return res.status(200).json({ ok: true, token, expiresAt, mail_sent: true });
    } catch (err) {
      return res.status(500).json({ ok: false, error: `SMTP error: ${err.message}` });
    }
  }

  // 3. Fallback if email provider not yet configured on Vercel
  return res.status(200).json({
    ok: true,
    token,
    expiresAt,
    mail_sent: false,
    demo_code: code,
  });
}
