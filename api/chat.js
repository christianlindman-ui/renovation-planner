// Serverless proxy — keeps the Anthropic API key server-side
// Deployed on Vercel free tier (no Node.js needed locally)

// Simple in-memory rate limiter (resets on cold start; good enough for a prototype)
const seen = new Map();
const MAX_PER_HOUR = 30;
const HOUR_MS = 60 * 60 * 1000;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).end();

  // Rate limit by IP
  const ip = req.headers['x-forwarded-for']?.split(',')[0] ?? 'unknown';
  const now = Date.now();
  const entry = seen.get(ip) ?? { count: 0, start: now };
  if (now - entry.start > HOUR_MS) {
    seen.set(ip, { count: 1, start: now });
  } else if (entry.count >= MAX_PER_HOUR) {
    return res.status(429).json({ error: 'För många förfrågningar. Försök igen om en stund.' });
  } else {
    seen.set(ip, { count: entry.count + 1, start: entry.start });
  }

  try {
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(req.body),
    });

    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
}
