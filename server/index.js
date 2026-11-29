import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { db, now, uid, allSettings, setSetting, getSetting, logAudit, ROOT } from './db.js';
import { login, requireAuth, changePassword, issueToken, hashPassword } from './auth.js';
import {
  startEngine,
  refreshCache,
  getValue,
  metricLevel,
  getSnapshots,
  evaluateMetric,
  computeNodeStatus,
} from './engine.js';
import { DEFAULT_MAPPING, pollSource, fetchSource, startPollers, applyPayload, previewPayload } from './datasources.js';
import { seedAll } from './seed.js';

const PORT = Number(process.env.PORT || 3010);
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

const TYPE_LABEL = { mobile: '移动机器人', arm: '机械臂', humanoid: '人形机器人', hybrid: '复合机器人' };
const CATEGORY_LABEL = {
  controller: '控制器',
  motor: '驱动/电机',
  joint: '关节',
  sensor: '传感器',
  vision: '视觉',
  power: '电源',
  comm: '通信',
  actuator: '执行器',
};

function parseTags(s) {
  try {
    return JSON.parse(s || '[]');
  } catch {
    return [];
  }
}

function robotView(row, { detail = false } = {}) {
  const nodes = db.prepare('SELECT * FROM nodes WHERE robot_id = ? ORDER BY sort').all(row.id);
  const alarmCount = db
    .prepare("SELECT COUNT(*) AS c FROM alarms WHERE robot_id = ? AND status IN ('active')")
    .get(row.id).c;
  const out = {
    id: row.id,
    code: row.code,
    name: row.name,
    model: row.model,
    type: row.type,
    typeLabel: TYPE_LABEL[row.type] || row.type,
    location: row.location,
    ip: row.ip,
    status: row.status,
    battery: Number(row.battery.toFixed(1)),
    source: row.source,
    enabled: !!row.enabled,
    tags: parseTags(row.tags),
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastSeen: row.last_seen,
    nodeCount: nodes.length,
    nodeAlarm: nodes.filter((n) => n.status === 'alarm').length,
    nodeWarning: nodes.filter((n) => n.status === 'warning').length,
    activeAlarms: alarmCount,
  };
  if (detail) {
    out.nodes = nodes.map((n) => nodeView(n));
    out.alarmLevel = nodes.some((n) => n.status === 'alarm') ? 'alarm' : nodes.some((n) => n.status === 'warning') ? 'warning' : 'ok';
  }
  return out;
}

function nodeView(n, robotName) {
  const defs = JSON.parse(n.metrics || '[]');
  return {
    id: n.id,
    robotId: n.robot_id,
    key: n.key,
    name: n.name,
    category: n.category,
    categoryLabel: CATEGORY_LABEL[n.category] || n.category,
    status: n.status,
    note: n.note,
    metrics: defs.map((d) => {
      const v = getValue(n.id, d.key);
      return {
        ...d,
        value: v === undefined ? null : Number(v.toFixed(d.decimals ?? 2)),
        level: v === undefined ? null : metricLevel(d, v),
      };
    }),
    updatedAt: now(),
  };
}

function activeAlarmList(robotId) {
  return db
    .prepare("SELECT * FROM alarms WHERE robot_id = ? AND status = 'active' ORDER BY started_at DESC")
    .all(robotId);
}

/** ------------------------- 认证 ------------------------- */

const PUBLIC = new Set(['/auth/login', '/health']);

app.use('/api', (req, res, next) => {
  if (PUBLIC.has(req.path)) return next();
  return requireAuth(req, res, next);
});

// 只读账号只能查询，不能做任何写操作；修改自己密码除外
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.path === '/auth/password') return next();
  if (req.user?.role === 'viewer') {
    return res.status(403).json({ error: '只读观察员不能执行写操作，请联系管理员' });
  }
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true, uptime: process.uptime(), version: '0.1.0' }));

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: '请输入用户名和密码' });
  const result = login(username, password, req.ip || '');
  if (!result.ok) return res.status(result.status || 401).json({ error: result.error });
  res.json({ token: result.token, user: result.user });
});

app.get('/api/auth/me', (req, res) => res.json({ user: req.user }));

app.post('/api/auth/password', (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const result = changePassword(req.user.username, oldPassword, newPassword);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json({ ok: true, token: issueToken(req.user.username) });
});

/** ------------------------- 账号管理（仅管理员） ------------------------- */

const ROLES = {
  admin: '管理员',
  operator: '运维人员',
  viewer: '只读观察员',
};
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}

function userView(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    role: u.role,
    roleLabel: ROLES[u.role] || u.role,
    createdAt: u.created_at,
  };
}

const adminCount = () => db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get().c;

app.get('/api/users', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all();
  res.json({
    items: rows.map(userView),
    roles: Object.entries(ROLES).map(([value, label]) => ({ value, label })),
    currentUser: req.user.username,
  });
});

app.post('/api/users', requireAdmin, (req, res) => {
  const b = req.body || {};
  const username = String(b.username || '').trim();
  const displayName = String(b.displayName || '').trim() || username;
  const password = String(b.password || '');
  const role = String(b.role || 'operator');
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: '账号需为 3~32 位字母、数字、下划线、点或短横线' });
  if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  if (!ROLES[role]) return res.status(400).json({ error: '角色不合法' });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
    return res.status(400).json({ error: '账号已存在' });
  }
  db.prepare(
    'INSERT INTO users (username, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(username, displayName, hashPassword(password), role, now());
  logAudit(req.user.username, '新建账号', username, `角色 ${ROLES[role]}`);
  res.json(userView(db.prepare('SELECT * FROM users WHERE username = ?').get(username)));
});

app.put('/api/users/:id', requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: '账号不存在' });
  const b = req.body || {};
  const role = String(b.role ?? u.role);
  const displayName = String(b.displayName ?? u.display_name).trim() || u.username;
  if (!ROLES[role]) return res.status(400).json({ error: '角色不合法' });
  if (u.username === req.user.username && role !== 'admin') {
    return res.status(400).json({ error: '不能修改自己的管理员角色' });
  }
  if (u.role === 'admin' && role !== 'admin' && adminCount() <= 1) {
    return res.status(400).json({ error: '至少保留一个管理员账号' });
  }
  db.prepare('UPDATE users SET display_name = ?, role = ? WHERE id = ?').run(displayName, role, u.id);
  logAudit(req.user.username, '修改账号', u.username, `${u.display_name} / ${ROLES[u.role]} → ${displayName} / ${ROLES[role]}`);
  res.json(userView(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)));
});

app.post('/api/users/:id/password', requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: '账号不存在' });
  const password = String(req.body?.password || '');
  if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), u.id);
  logAudit(req.user.username, '重置密码', u.username, '');
  res.json({ ok: true });
});

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: '账号不存在' });
  if (u.username === req.user.username) return res.status(400).json({ error: '不能删除当前登录账号' });
  if (u.role === 'admin' && adminCount() <= 1) return res.status(400).json({ error: '至少保留一个管理员账号' });
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  logAudit(req.user.username, '删除账号', u.username, '');
  res.json({ ok: true });
});

/** ------------------------- 总览 ------------------------- */

app.get('/api/overview', (req, res) => {
  const robots = db.prepare('SELECT * FROM robots ORDER BY code').all().map((r) => robotView(r));
  const activeAlarms = db.prepare("SELECT * FROM alarms WHERE status = 'active' ORDER BY started_at DESC").all();
  const recentAlarms = db
    .prepare("SELECT * FROM alarms WHERE status = 'resolved' ORDER BY resolved_at DESC LIMIT 4")
    .all();
  const nodeStats = db
    .prepare(
      `SELECT category, COUNT(*) AS total,
        SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok,
        SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END) AS warning,
        SUM(CASE WHEN status = 'alarm' THEN 1 ELSE 0 END) AS alarm,
        SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END) AS offline
       FROM nodes GROUP BY category`
    )
    .all();

  const latest = db
    .prepare(
      `SELECT r.value, r.metric, r.ts, n.name AS node_name, rb.name AS robot_name, rb.code AS robot_code
       FROM readings r JOIN nodes n ON n.id = r.node_id JOIN robots rb ON rb.id = r.robot_id
       WHERE r.metric IN ('temp','soc','cpu') ORDER BY r.ts DESC LIMIT 8`
    )
    .all();

  const online = robots.filter((r) => r.status === 'online');
  res.json({
    stats: {
      total: robots.length,
      online: online.length,
      offline: robots.filter((r) => r.status === 'offline').length,
      maintenance: robots.filter((r) => r.status === 'maintenance').length,
      alarmRobots: online.filter((r) => r.activeAlarms > 0).length,
      activeAlarms: activeAlarms.length,
      criticalAlarms: activeAlarms.filter((a) => a.level === 'critical').length,
      nodes: nodeStats.reduce((a, b) => a + b.total, 0),
      avgBattery: online.length ? Number((online.reduce((a, r) => a + r.battery, 0) / online.length).toFixed(1)) : 0,
    },
    robots,
    alarms: activeAlarms.slice(0, 8),
    recentAlarms,
    nodeStats,
    trend: getSnapshots(30),
    latest,
    updatedAt: now(),
  });
});

/** ------------------------- 机器人 ------------------------- */

app.get('/api/robots', (req, res) => {
  const { q = '', status = '', type = '' } = req.query;
  let rows = db.prepare('SELECT * FROM robots ORDER BY code').all();
  if (status) rows = rows.filter((r) => r.status === status);
  if (type) rows = rows.filter((r) => r.type === type);
  if (q) {
    const kw = String(q).toLowerCase();
    rows = rows.filter(
      (r) =>
        r.code.toLowerCase().includes(kw) ||
        r.name.toLowerCase().includes(kw) ||
        r.location.toLowerCase().includes(kw) ||
        r.model.toLowerCase().includes(kw)
    );
  }
  res.json({ items: rows.map((r) => robotView(r)), types: Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label })) });
});

const DEFAULT_METRICS = [
  { key: 'temp', label: '温度', unit: '℃', min: -20, max: 120, normalLow: 20, normalHigh: 60, alarmLow: 0, alarmHigh: 80, decimals: 1 },
  { key: 'current', label: '电流', unit: 'A', min: 0, max: 20, normalLow: 0.5, normalHigh: 4, alarmLow: 0, alarmHigh: 8, decimals: 2 },
  { key: 'status_code', label: '运行状态码', unit: '', min: 0, max: 10, normalLow: 0, normalHigh: 3, alarmLow: null, alarmHigh: 5, decimals: 0 },
];

app.post('/api/robots', (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim();
  const name = String(b.name || '').trim();
  if (!code || !name) return res.status(400).json({ error: '编号与名称必填' });
  if (db.prepare('SELECT 1 FROM robots WHERE code = ?').get(code)) return res.status(400).json({ error: '机器人编号已存在' });
  const id = uid('r');
  const ts = now();
  db.prepare(
    `INSERT INTO robots (id, code, name, model, type, location, ip, status, battery, source, enabled, tags, note, created_at, updated_at, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sim', 1, ?, ?, ?, ?, ?)`
  ).run(
    id,
    code,
    name,
    String(b.model || ''),
    String(b.type || 'mobile'),
    String(b.location || ''),
    String(b.ip || ''),
    b.status === 'offline' ? 'offline' : 'online',
    Number.isFinite(Number(b.battery)) ? Number(b.battery) : 100,
    JSON.stringify(Array.isArray(b.tags) ? b.tags : []),
    String(b.note || ''),
    ts,
    ts,
    ts
  );
  const nodeId = uid('n');
  db.prepare(
    'INSERT INTO nodes (id, robot_id, parent_id, key, name, category, status, unit, metrics, sort, note) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(nodeId, id, 'main', '主控单元', 'controller', 'ok', '℃', JSON.stringify(DEFAULT_METRICS), '自动创建');
  refreshCache();
  logAudit(req.user.username, '新增机器人', `${code} ${name}`, JSON.stringify({ type: b.type }));
  res.json(robotView(db.prepare('SELECT * FROM robots WHERE id = ?').get(id), { detail: true }));
});

app.get('/api/robots/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM robots WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '机器人不存在' });
  const detail = robotView(row, { detail: true });
  const alarms = db
    .prepare('SELECT * FROM alarms WHERE robot_id = ? ORDER BY started_at DESC LIMIT 20')
    .all(row.id);
  res.json({ ...detail, alarms });
});

app.put('/api/robots/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM robots WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '机器人不存在' });
  const b = req.body || {};
  const code = String(b.code ?? row.code).trim();
  if (!code) return res.status(400).json({ error: '编号不能为空' });
  const dup = db.prepare('SELECT 1 FROM robots WHERE code = ? AND id <> ?').get(code, row.id);
  if (dup) return res.status(400).json({ error: '机器人编号已存在' });
  db.prepare(
    `UPDATE robots SET code = ?, name = ?, model = ?, type = ?, location = ?, ip = ?, battery = ?, tags = ?, note = ?, updated_at = ? WHERE id = ?`
  ).run(
    code,
    String(b.name ?? row.name),
    String(b.model ?? row.model),
    String(b.type ?? row.type),
    String(b.location ?? row.location),
    String(b.ip ?? row.ip),
    Number.isFinite(Number(b.battery)) ? Math.max(0, Math.min(100, Number(b.battery))) : row.battery,
    JSON.stringify(Array.isArray(b.tags) ? b.tags : parseTags(row.tags)),
    String(b.note ?? row.note),
    now(),
    row.id
  );
  refreshCache();
  logAudit(req.user.username, '编辑机器人', `${code}`, '');
  res.json(robotView(db.prepare('SELECT * FROM robots WHERE id = ?').get(row.id), { detail: true }));
});

app.post('/api/robots/:id/status', (req, res) => {
  const row = db.prepare('SELECT * FROM robots WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '机器人不存在' });
  const status = String(req.body?.status || '');
  if (!['online', 'offline', 'maintenance'].includes(status)) return res.status(400).json({ error: '状态不合法' });
  db.prepare('UPDATE robots SET status = ?, last_seen = ?, updated_at = ? WHERE id = ?').run(
    status,
    status === 'online' ? now() : row.last_seen,
    now(),
    row.id
  );
  if (status !== 'online') db.prepare("UPDATE nodes SET status = 'offline' WHERE robot_id = ?").run(row.id);
  else db.prepare("UPDATE nodes SET status = 'ok' WHERE robot_id = ?").run(row.id);
  if (status !== 'online') {
    db.prepare("UPDATE alarms SET status = 'resolved', resolved_at = ?, resolved_by = 'system' WHERE robot_id = ? AND status = 'active'").run(now(), row.id);
  }
  refreshCache();
  logAudit(req.user.username, '切换机器人状态', `${row.code} → ${status}`, '');
  res.json(robotView(db.prepare('SELECT * FROM robots WHERE id = ?').get(row.id)));
});

app.delete('/api/robots/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM robots WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '机器人不存在' });
  db.prepare('DELETE FROM robots WHERE id = ?').run(row.id);
  db.prepare('DELETE FROM readings WHERE robot_id = ?').run(row.id);
  db.prepare('DELETE FROM alarms WHERE robot_id = ?').run(row.id);
  refreshCache();
  logAudit(req.user.username, '删除机器人', `${row.code} ${row.name}`, '');
  res.json({ ok: true });
});

/** ------------------------- 节点 ------------------------- */

app.put('/api/nodes/:id', (req, res) => {
  const node = db.prepare('SELECT * FROM nodes WHERE id = ?').get(req.params.id);
  if (!node) return res.status(404).json({ error: '节点不存在' });
  const b = req.body || {};
  let metrics = JSON.parse(node.metrics || '[]');
  if (Array.isArray(b.metrics)) {
    metrics = b.metrics.map((d) => ({
      ...d,
      min: Number(d.min ?? 0),
      max: Number(d.max ?? 100),
      decimals: Number.isFinite(Number(d.decimals)) ? Number(d.decimals) : 1,
    }));
  }
  db.prepare('UPDATE nodes SET name = ?, category = ?, metrics = ?, note = ? WHERE id = ?').run(
    String(b.name ?? node.name),
    String(b.category ?? node.category),
    JSON.stringify(metrics),
    String(b.note ?? node.note),
    node.id
  );
  refreshCache();
  logAudit(req.user.username, '更新节点', `${node.name}`, '');
  res.json(nodeView(db.prepare('SELECT * FROM nodes WHERE id = ?').get(node.id)));
});

app.post('/api/robots/:id/nodes', (req, res) => {
  const robot = db.prepare('SELECT * FROM robots WHERE id = ?').get(req.params.id);
  if (!robot) return res.status(404).json({ error: '机器人不存在' });
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: '节点名称必填' });
  const id = uid('n');
  const key = String(b.key || b.name).toLowerCase().replace(/\s+/g, '-');
  db.prepare(
    'INSERT INTO nodes (id, robot_id, parent_id, key, name, category, status, unit, metrics, sort, note) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    robot.id,
    key,
    String(b.name),
    String(b.category || 'sensor'),
    'ok',
    '',
    JSON.stringify(b.metrics?.length ? b.metrics : DEFAULT_METRICS),
    999,
    String(b.note || '')
  );
  refreshCache();
  logAudit(req.user.username, '新增节点', `${robot.code} / ${b.name}`, '');
  res.json(nodeView(db.prepare('SELECT * FROM nodes WHERE id = ?').get(id)));
});

app.delete('/api/nodes/:id', (req, res) => {
  const node = db.prepare('SELECT * FROM nodes WHERE id = ?').get(req.params.id);
  if (!node) return res.status(404).json({ error: '节点不存在' });
  db.prepare('DELETE FROM nodes WHERE id = ?').run(node.id);
  db.prepare('DELETE FROM readings WHERE node_id = ?').run(node.id);
  db.prepare('DELETE FROM alarms WHERE node_id = ? AND status = ?').run(node.id, 'active');
  refreshCache();
  logAudit(req.user.username, '删除节点', node.name, '');
  res.json({ ok: true });
});

/** ------------------------- 历史数据 ------------------------- */

app.get('/api/readings', (req, res) => {
  const { nodeId = '', metric = '', robotId = '', minutes = 60, limit = 500 } = req.query;
  const from = now() - Number(minutes) * 60_000;
  const where = ['ts >= ?'];
  const args = [from];
  if (robotId) {
    where.push('robot_id = ?');
    args.push(robotId);
  }
  if (nodeId) {
    where.push('node_id = ?');
    args.push(nodeId);
  }
  if (metric) {
    where.push('metric = ?');
    args.push(metric);
  }
  const rows = db
    .prepare(`SELECT ts, value, metric, node_id FROM readings WHERE ${where.join(' AND ')} ORDER BY ts ASC LIMIT ?`)
    .all(...args, Number(limit));
  res.json({ points: rows, from, to: now() });
});

app.get('/api/series', (req, res) => {
  const { nodeId, metric, minutes = 60, bucket = 60 } = req.query;
  if (!nodeId || !metric) return res.status(400).json({ error: '缺少 nodeId 或 metric' });
  const from = now() - Number(minutes) * 60_000;
  const b = Math.max(10, Number(bucket)) * 1000;
  const rows = db
    .prepare(
      `SELECT CAST(ts / ? AS INTEGER) * ? AS t, AVG(value) AS v, MIN(value) AS lo, MAX(value) AS hi
       FROM readings WHERE node_id = ? AND metric = ? AND ts >= ?
       GROUP BY t ORDER BY t ASC`
    )
    .all(b, b, nodeId, metric, from);
  res.json({ points: rows.map((r) => ({ t: r.t, v: Number(r.v.toFixed(2)), lo: r.lo, hi: r.hi })) });
});

app.get('/api/export/readings.csv', (req, res) => {
  const { robotId = '', nodeId = '', metric = '', minutes = 1440 } = req.query;
  const from = now() - Number(minutes) * 60_000;
  const where = ['r.ts >= ?'];
  const args = [from];
  if (robotId) {
    where.push('r.robot_id = ?');
    args.push(robotId);
  }
  if (nodeId) {
    where.push('r.node_id = ?');
    args.push(nodeId);
  }
  if (metric) {
    where.push('r.metric = ?');
    args.push(metric);
  }
  const rows = db
    .prepare(
      `SELECT rb.code, rb.name, n.name AS node, r.metric, r.value, r.ts FROM readings r
       JOIN nodes n ON n.id = r.node_id JOIN robots rb ON rb.id = r.robot_id
       WHERE ${where.join(' AND ')} ORDER BY r.ts ASC LIMIT 50000`
    )
    .all(...args);
  const csv = ['机器人编号,机器人名称,节点,指标,数值,时间']
    .concat(
      rows.map((r) =>
        [r.code, r.name, r.node, r.metric, r.value, new Date(r.ts).toLocaleString('zh-CN', { hour12: false })].join(',')
      )
    )
    .join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="readings-${Date.now()}.csv"`);
  res.send('\uFEFF' + csv);
});

/** ------------------------- 告警 ------------------------- */

app.get('/api/alarms', (req, res) => {
  const { status = '', level = '', robotId = '', q = '', limit = 200, days = 7 } = req.query;
  const where = ['started_at >= ?'];
  const args = [now() - Number(days) * 86400_000];
  if (status) {
    where.push('status = ?');
    args.push(status);
  }
  if (level) {
    where.push('level = ?');
    args.push(level);
  }
  if (robotId) {
    where.push('robot_id = ?');
    args.push(robotId);
  }
  if (q) {
    where.push('(message LIKE ? OR node_name LIKE ?)');
    args.push(`%${q}%`, `%${q}%`);
  }
  const rows = db
    .prepare(`SELECT * FROM alarms WHERE ${where.join(' AND ')} ORDER BY started_at DESC LIMIT ?`)
    .all(...args, Number(limit));
  const robotMap = new Map(db.prepare('SELECT id, code, name FROM robots').all().map((r) => [r.id, r]));
  res.json({
    items: rows.map((a) => ({ ...a, robotCode: robotMap.get(a.robot_id)?.code || '', robotName: robotMap.get(a.robot_id)?.name || '' })),
    stats: {
      active: db.prepare("SELECT COUNT(*) c FROM alarms WHERE status = 'active'").get().c,
      critical: db.prepare("SELECT COUNT(*) c FROM alarms WHERE status = 'active' AND level = 'critical'").get().c,
      today: db.prepare('SELECT COUNT(*) c FROM alarms WHERE started_at >= ?').get(now() - 86400_000).c,
      total: db.prepare('SELECT COUNT(*) c FROM alarms').get().c,
    },
  });
});

app.post('/api/alarms/:id/ack', (req, res) => {
  const a = db.prepare('SELECT * FROM alarms WHERE id = ?').get(req.params.id);
  if (!a) return res.status(404).json({ error: '告警不存在' });
  db.prepare("UPDATE alarms SET status = 'acked', acked_at = ?, acked_by = ? WHERE id = ?").run(
    now(),
    req.user.displayName || req.user.username,
    a.id
  );
  logAudit(req.user.username, '确认告警', a.message, '');
  res.json({ ok: true });
});

app.post('/api/alarms/:id/resolve', (req, res) => {
  const a = db.prepare('SELECT * FROM alarms WHERE id = ?').get(req.params.id);
  if (!a) return res.status(404).json({ error: '告警不存在' });
  db.prepare("UPDATE alarms SET status = 'resolved', resolved_at = ?, resolved_by = ? WHERE id = ?").run(
    now(),
    req.user.displayName || req.user.username,
    a.id
  );
  logAudit(req.user.username, '处理告警', a.message, '');
  res.json({ ok: true });
});

/** ------------------------- 报表 ------------------------- */

app.get('/api/report', (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const start = new Date(`${date}T00:00:00+08:00`).getTime();
  const end = start + 86400_000;
  const robots = db.prepare('SELECT * FROM robots ORDER BY code').all();
  const alarms = db.prepare('SELECT * FROM alarms WHERE started_at >= ? AND started_at < ?').all(start, end);
  const rows = robots.map((r) => {
    const robotAlarms = alarms.filter((a) => a.robot_id === r.id);
    const avg = db
      .prepare('SELECT AVG(value) v FROM readings WHERE robot_id = ? AND metric = ? AND ts >= ? AND ts < ?')
      .get(r.id, 'soc', start, end);
    const sampleCount = db
      .prepare('SELECT COUNT(DISTINCT CAST(ts / 60000 AS INTEGER)) c FROM readings WHERE robot_id = ? AND ts >= ? AND ts < ?')
      .get(r.id, start, end).c;
    const nodes = db.prepare('SELECT status FROM nodes WHERE robot_id = ?').all(r.id);
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      type: TYPE_LABEL[r.type] || r.type,
      status: r.status,
      alarms: robotAlarms.length,
      critical: robotAlarms.filter((a) => a.level === 'critical').length,
      avgBattery: avg.v ? Number(avg.v.toFixed(1)) : null,
      onlineMinutes: sampleCount,
      nodes: nodes.length,
      nodeAlarm: nodes.filter((n) => n.status === 'alarm').length,
    };
  });
  const byLevel = {
    critical: alarms.filter((a) => a.level === 'critical').length,
    warning: alarms.filter((a) => a.level === 'warning').length,
  };
  res.json({
    date,
    start,
    end,
    totals: {
      robots: robots.length,
      online: robots.filter((r) => r.status === 'online').length,
      alarms: alarms.length,
      ...byLevel,
      avgBattery: rows.filter((r) => r.avgBattery != null).length
        ? Number((rows.filter((r) => r.avgBattery != null).reduce((a, r) => a + r.avgBattery, 0) / rows.filter((r) => r.avgBattery != null).length).toFixed(1))
        : null,
    },
    rows,
    topAlarms: alarms.slice(0, 10).map((a) => ({ message: a.message, level: a.level, ts: a.started_at })),
  });
});

/** ------------------------- 数据源 ------------------------- */

function sourceView(s) {
  return {
    ...s,
    auth_token: s.auth_token ? `••••••${s.auth_token.slice(-4)}` : '',
    hasToken: !!s.auth_token,
    enabled: !!s.enabled,
    auto_create: !!s.auto_create,
    mapping: s.mapping,
  };
}

app.get('/api/datasources', (req, res) => {
  const rows = db.prepare('SELECT * FROM datasources ORDER BY created_at DESC').all();
  res.json({ items: rows.map(sourceView), defaultMapping: DEFAULT_MAPPING });
});

app.post('/api/datasources', (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.url) return res.status(400).json({ error: '名称与接口地址必填' });
  try {
    if (b.mapping) JSON.parse(b.mapping);
  } catch {
    return res.status(400).json({ error: '字段映射不是合法 JSON' });
  }
  const id = uid('ds');
  db.prepare(
    `INSERT INTO datasources (id, name, url, method, auth_type, header_name, auth_token, poll_interval, enabled, auto_create, mapping, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    String(b.name),
    String(b.url),
    String(b.method || 'GET'),
    String(b.auth_type || 'none'),
    String(b.header_name || 'X-API-Key'),
    String(b.token || ''),
    Math.max(5, Number(b.poll_interval) || 60),
    b.enabled ? 1 : 0,
    b.auto_create === false ? 0 : 1,
    String(b.mapping || JSON.stringify(DEFAULT_MAPPING)),
    now()
  );
  logAudit(req.user.username, '新增数据源', b.name, b.url);
  res.json(sourceView(db.prepare('SELECT * FROM datasources WHERE id = ?').get(id)));
});

app.put('/api/datasources/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM datasources WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: '数据源不存在' });
  const b = req.body || {};
  try {
    if (b.mapping) JSON.parse(b.mapping);
  } catch {
    return res.status(400).json({ error: '字段映射不是合法 JSON' });
  }
  db.prepare(
    `UPDATE datasources SET name = ?, url = ?, method = ?, auth_type = ?, header_name = ?, auth_token = ?, poll_interval = ?, enabled = ?, auto_create = ?, mapping = ? WHERE id = ?`
  ).run(
    String(b.name ?? s.name),
    String(b.url ?? s.url),
    String(b.method ?? s.method),
    String(b.auth_type ?? s.auth_type),
    String(b.header_name ?? s.header_name),
    b.token === undefined ? s.auth_token : String(b.token),
    Math.max(5, Number(b.poll_interval ?? s.poll_interval)),
    b.enabled === undefined ? s.enabled : b.enabled ? 1 : 0,
    b.auto_create === undefined ? s.auto_create : b.auto_create ? 1 : 0,
    String(b.mapping ?? s.mapping),
    s.id
  );
  logAudit(req.user.username, '编辑数据源', String(b.name ?? s.name), '');
  res.json(sourceView(db.prepare('SELECT * FROM datasources WHERE id = ?').get(s.id)));
});

app.delete('/api/datasources/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM datasources WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: '数据源不存在' });
  db.prepare('DELETE FROM datasources WHERE id = ?').run(s.id);
  logAudit(req.user.username, '删除数据源', s.name, '');
  res.json({ ok: true });
});

app.post('/api/datasources/:id/test', async (req, res) => {
  const s = db.prepare('SELECT * FROM datasources WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: '数据源不存在' });
  const r = await fetchSource(s);
  if (!r.ok) return res.json({ ok: false, error: r.error, ms: r.ms });
  let parsed = null;
  try {
    parsed = previewPayload(s, r.data);
  } catch (err) {
    parsed = { error: err.message };
  }
  res.json({
    ok: true,
    ms: r.ms,
    status: r.status,
    preview: r.text.slice(0, 3000),
    parsed,
  });
});

/** 未保存的数据源也能先测试连通性 */
app.post('/api/datasources/test', async (req, res) => {
  const b = req.body || {};
  if (!b.url) return res.status(400).json({ error: '请填写接口地址' });
  try {
    if (b.mapping) JSON.parse(b.mapping);
  } catch {
    return res.status(400).json({ error: '字段映射不是合法 JSON' });
  }
  const temp = {
    name: b.name || '临时测试',
    url: b.url,
    method: b.method || 'GET',
    auth_type: b.auth_type || 'none',
    header_name: b.header_name || 'X-API-Key',
    auth_token: b.token || '',
    mapping: b.mapping || '{}',
    auto_create: 1,
  };
  // 编辑态测试且未重新输入密钥时，复用已保存的密钥
  if (!temp.auth_token && b.reuseId) {
    const saved = db.prepare('SELECT auth_token FROM datasources WHERE id = ?').get(String(b.reuseId));
    if (saved?.auth_token) temp.auth_token = saved.auth_token;
  }
  const r = await fetchSource(temp);
  if (!r.ok) return res.json({ ok: false, error: r.error, ms: r.ms });
  let parsed = null;
  try {
    parsed = previewPayload(temp, r.data);
  } catch (err) {
    parsed = { error: err.message };
  }
  res.json({ ok: true, ms: r.ms, status: r.status, preview: r.text.slice(0, 3000), parsed });
});

app.post('/api/datasources/:id/poll', async (req, res) => {
  const r = await pollSource(req.params.id, { manual: true });
  res.json(r);
});

/** ------------------------- 设置 / 审计 ------------------------- */

app.get('/api/settings', (req, res) => {
  const s = allSettings();
  delete s.authSecret;
  res.json({ settings: s });
});

app.put('/api/settings', requireAdmin, (req, res) => {
  const allowed = ['siteName', 'refreshInterval', 'simulate'];
  for (const key of allowed) {
    if (key in (req.body || {})) setSetting(key, req.body[key]);
  }
  logAudit(req.user.username, '更新系统设置', Object.keys(req.body || {}).join(','), '');
  const s = allSettings();
  delete s.authSecret;
  res.json({ settings: s });
});

app.get('/api/audit', (req, res) => {
  const limit = Math.min(500, Number(req.query.limit) || 100);
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY ts DESC LIMIT ?').all(limit);
  res.json({ items: rows });
});

/** ------------------------- 静态资源 ------------------------- */

const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
} else {
  app.get('/', (req, res) =>
    res.type('html').send(
      '<h1>机器人在线管理平台</h1><p>前端尚未构建。开发模式请访问 Vite 服务（默认 http://127.0.0.1:5173），或先执行 <code>npm run build</code>。</p>'
    )
  );
}

app.use((err, req, res, next) => {
  console.error('[api] error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: err.message || '服务器内部错误' });
});

seedAll();
startEngine();
startPollers();

app.listen(PORT, () => {
  console.log(`[server] 机器人在线管理平台 API 已启动: http://127.0.0.1:${PORT}`);
  if (fs.existsSync(distDir)) console.log(`[server] 前端静态文件: http://127.0.0.1:${PORT}`);
});
