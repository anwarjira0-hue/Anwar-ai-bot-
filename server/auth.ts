import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, hashApiKey, type Mt5ConnectionRow, type UserRow } from './db.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  mt5Connection?: Mt5ConnectionRow;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signSessionToken(user: AuthUser): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
    })
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(sig)}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sigB64] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', SESSION_SECRET).update(`${header}.${payload}`).digest()
    );
    const sigBuf = Buffer.from(sigB64);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload)) as {
      sub: number;
      email: string;
      fullName: string;
      role: string;
      exp: number;
    };
    if (!decoded.sub || decoded.exp * 1000 < Date.now()) {
      return null;
    }
    const user = db.prepare('SELECT id, email, full_name, role FROM users WHERE id = ?').get(decoded.sub) as
      | Pick<UserRow, 'id' | 'email' | 'full_name' | 'role'>
      | undefined;
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireMt5ApiKey(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const rawKey = (req.headers['x-mt5-api-key'] as string | undefined)?.trim();
  if (!rawKey) {
    res.status(401).json({ error: 'Missing X-MT5-API-Key header.' });
    return;
  }
  const hashed = hashApiKey(rawKey);
  const conn = db.prepare('SELECT * FROM mt5_connections WHERE api_key_hash = ?').get(hashed) as
    | Mt5ConnectionRow
    | undefined;
  if (!conn) {
    res.status(403).json({ error: 'Invalid MT5 Expert Advisor API key.' });
    return;
  }
  req.mt5Connection = conn;
  next();
}
