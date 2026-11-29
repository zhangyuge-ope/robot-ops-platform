import crypto from 'node:crypto';
import { db, getSetting, setSetting, now, logAudit } from './db.js';

const TOKEN_TTL = 24 * 60 * 60 * 1000; // 24h

function secret() {
  let s = getSetting('authSecret');
  if (!s) {
    s = crypto.randomBytes(32).toString('hex');
    setSetting('authSecret', s);
  }
  return s;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const calc = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(payload) {
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function issueToken(username) {
  return sign({ u: username, iat: now(), exp: now() + TOKEN_TTL });
}

export function readToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expect = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (sig.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < now()) return null;
    return payload;
  } catch {
    return null;
  }
}

const failures = new Map();

export function login(username, password, ip = '') {
  const key = `${ip}|${username}`;
  const rec = failures.get(key);
  if (rec && rec.until > now()) {
    const wait = Math.ceil((rec.until - now()) / 1000);
    return { ok: false, status: 429, error: `尝试次数过多，请 ${wait} 秒后再试` };
  }
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || '').trim());
  if (!row || !verifyPassword(password, row.password_hash)) {
    const count = (rec?.count || 0) + 1;
    failures.set(key, {
      count: count >= 5 ? 0 : count,
      until: count >= 5 ? now() + 60_000 : 0,
    });
    logAudit(username || 'unknown', '登录失败', ip, '用户名或密码错误');
    return { ok: false, status: 401, error: '用户名或密码错误' };
  }
  failures.delete(key);
  logAudit(row.username, '登录成功', ip, '');
  return {
    ok: true,
    token: issueToken(row.username),
    user: { username: row.username, displayName: row.display_name, role: row.role },
  };
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const payload = readToken(token);
  if (!payload) {
    return res.status(401).json({ error: '未登录或登录已过期', code: 'UNAUTHORIZED' });
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(payload.u);
  if (!user) return res.status(401).json({ error: '账号不存在', code: 'UNAUTHORIZED' });
  req.user = { username: user.username, displayName: user.display_name, role: user.role };
  next();
}

export function changePassword(username, oldPassword, newPassword) {
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!row) return { ok: false, error: '账号不存在' };
  if (!verifyPassword(oldPassword, row.password_hash)) return { ok: false, error: '原密码不正确' };
  if (String(newPassword).length < 6) return { ok: false, error: '新密码至少 6 位' };
  db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(hashPassword(newPassword), username);
  logAudit(username, '修改密码', username, '');
  return { ok: true };
}
