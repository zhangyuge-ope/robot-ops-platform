import { db, now, getSetting, uid } from './db.js';

const TICK_MS = 2000;

/** 节点缓存：避免每 tick 查库 */
let nodeCache = new Map(); // nodeId -> node info
let robotCache = new Map(); // robotId -> robot row
const values = new Map(); // `${nodeId}:${metricKey}` -> value
const faults = new Map(); // nodeId -> { metricKey, dir, until }
const charging = new Map(); // robotId -> 回充目标电量
const freshness = new Map(); // nodeId -> ts
const snapshots = []; // 概览趋势快照

let timer = null;
let tickCount = 0;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function refreshCache() {
  const robots = db.prepare('SELECT * FROM robots').all();
  robotCache = new Map(robots.map((r) => [r.id, r]));
  const nodes = db.prepare('SELECT * FROM nodes').all();
  nodeCache = new Map(
    nodes.map((n) => {
      const robot = robotCache.get(n.robot_id);
      return [
        n.id,
        {
          ...n,
          metrics: JSON.parse(n.metrics || '[]'),
          robotCode: robot?.code || '',
          robotName: robot?.name || '',
          robotStatus: robot?.status || 'offline',
        },
      ];
    })
  );
}

export function getNodeInfo(nodeId) {
  return nodeCache.get(nodeId);
}

export function getValue(nodeId, metricKey) {
  return values.get(`${nodeId}:${metricKey}`);
}

export function getFreshness(nodeId) {
  return freshness.get(nodeId) || null;
}

export function setValue(nodeId, metricKey, value) {
  values.set(`${nodeId}:${metricKey}`, value);
}

/** ---------- 告警引擎 ---------- */

export function metricLevel(def, value) {
  if (def.alarmHigh != null && value > def.alarmHigh) return 'critical';
  if (def.alarmLow != null && value < def.alarmLow) return 'critical';
  if (def.normalHigh != null && value > def.normalHigh) return 'warning';
  if (def.normalLow != null && value < def.normalLow) return 'warning';
  return null;
}

function describe(def, value) {
  const unit = def.unit || '';
  const fmt = (v) => (def.decimals === 0 ? String(Math.round(v)) : Number(v).toFixed(def.decimals ?? 1));
  if (def.alarmHigh != null && value > def.alarmHigh) return { text: `超过告警上限 ${fmt(def.alarmHigh)}${unit}`, threshold: def.alarmHigh };
  if (def.alarmLow != null && value < def.alarmLow) return { text: `低于告警下限 ${fmt(def.alarmLow)}${unit}`, threshold: def.alarmLow };
  if (def.normalHigh != null && value > def.normalHigh) return { text: `超出正常范围上限 ${fmt(def.normalHigh)}${unit}`, threshold: def.normalHigh };
  if (def.normalLow != null && value < def.normalLow) return { text: `低于正常范围下限 ${fmt(def.normalLow)}${unit}`, threshold: def.normalLow };
  return { text: '', threshold: null };
}

export function evaluateMetric(node, def, value) {
  const level = metricLevel(def, value);
  const active = db
    .prepare("SELECT * FROM alarms WHERE node_id = ? AND metric = ? AND status = 'active' LIMIT 1")
    .get(node.id, def.key);

  if (!level) {
    if (active) {
      db.prepare("UPDATE alarms SET status = 'resolved', resolved_at = ?, resolved_by = 'system' WHERE id = ?").run(now(), active.id);
    }
    return;
  }

  if (active) {
    if (active.level !== level || Math.abs((active.value ?? 0) - value) > Math.abs(value) * 0.15) {
      db.prepare('UPDATE alarms SET level = ?, value = ?, message = ? WHERE id = ?').run(
        level,
        value,
        `${node.robotName} · ${node.name} ${def.label} ${fmtValue(def, value)}${def.unit} ${describe(def, value).text}`,
        active.id
      );
    }
    return;
  }

  const info = describe(def, value);
  db.prepare(
    `INSERT INTO alarms (id, robot_id, node_id, node_name, metric, metric_label, level, message, value, threshold, status, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(
    uid('a'),
    node.robot_id,
    node.id,
    node.name,
    def.key,
    def.label,
    level,
    `${node.robotName} · ${node.name} ${def.label} ${fmtValue(def, value)}${def.unit} ${info.text}`,
    value,
    info.threshold,
    now()
  );
}

function fmtValue(def, v) {
  return def.decimals === 0 ? String(Math.round(v)) : Number(v).toFixed(def.decimals ?? 1);
}

/** 根据指标值推导节点状态 */
export function computeNodeStatus(node, vals) {
  let status = 'ok';
  for (const def of node.metrics) {
    const v = vals[def.key];
    if (v === undefined || v === null) continue;
    const lv = metricLevel(def, v);
    if (lv === 'critical') return 'alarm';
    if (lv === 'warning') status = 'warning';
  }
  return status;
}

function saveNodeStatus(nodeId, status) {
  db.prepare('UPDATE nodes SET status = ? WHERE id = ?').run(status, nodeId);
}

/** ---------- 模拟器 ---------- */

function initValues() {
  for (const node of nodeCache.values()) {
    for (const def of node.metrics) {
      const key = `${node.id}:${def.key}`;
      if (values.has(key)) continue;
      const last = db
        .prepare('SELECT value FROM readings WHERE node_id = ? AND metric = ? ORDER BY ts DESC LIMIT 1')
        .get(node.id, def.key);
      if (last) values.set(key, last.value);
      else {
        const center = ((def.normalLow ?? def.min) + (def.normalHigh ?? def.max)) / 2;
        values.set(key, center);
      }
    }
  }
}

function injectFault(force = false) {
  // 每 tick 约 1.2% 概率注入一次故障，持续 40~80 秒，用于演示告警闭环
  if (!force && Math.random() > 0.012) return;
  const candidates = [...nodeCache.values()].filter(
    (n) => n.robotStatus === 'online' && n.metrics.some((d) => d.alarmHigh != null || d.alarmLow != null)
  );
  if (!candidates.length) return;
  const node = candidates[Math.floor(Math.random() * candidates.length)];
  const usable = node.metrics.filter((d) => d.alarmHigh != null || d.alarmLow != null);
  const def = usable[Math.floor(Math.random() * usable.length)];
  faults.set(node.id, {
    metricKey: def.key,
    dir: def.alarmHigh != null && (def.alarmLow == null || Math.random() < 0.8) ? 1 : -1,
    until: now() + rand(40_000, 80_000),
  });
}

function stepValues(node) {
  const vals = {};
  const fault = faults.get(node.id);
  if (fault && fault.until < now()) faults.delete(node.id);

  for (const def of node.metrics) {
    const key = `${node.id}:${def.key}`;
    let v = values.get(key);
    if (v === undefined) v = ((def.normalLow ?? def.min) + (def.normalHigh ?? def.max)) / 2;

    // 累计里程只增不减
    if (def.key === 'odo') {
      v += rand(0.002, 0.02);
      values.set(key, v);
      vals[def.key] = Number(v.toFixed(3));
      continue;
    }

    const nl = def.normalLow ?? def.min;
    const nh = def.normalHigh ?? def.max;
    const center = (nl + nh) / 2;
    const span = Math.max(0.0001, nh - nl);

    // 随机游走 + 向中心回归
    v += rand(-1, 1) * span * 0.035;
    v += (center - v) * 0.025;

    const activeFault = faults.get(node.id);
    if (activeFault && activeFault.metricKey === def.key) {
      const target = activeFault.dir > 0 ? (def.alarmHigh ?? nh * 1.15) * 1.06 : (def.alarmLow ?? nl * 0.8) * 0.9;
      v += (target - v) * 0.15;
    }

    v = clamp(v, def.min, def.max);
    values.set(key, v);
    vals[def.key] = Number(v.toFixed(3));
    evaluateMetric(node, def, v);
  }
  freshness.set(node.id, now());
  return vals;
}

function tick() {
  tickCount += 1;
  const simulate = getSetting('simulate') !== false;
  const nowTs = now();

  if (simulate) {
    injectFault();
    for (const node of nodeCache.values()) {
      const robot = robotCache.get(node.robot_id);
      if (!robot || robot.source !== 'sim') continue;
      if (robot.status === 'offline' || robot.status === 'maintenance') {
        saveNodeStatus(node.id, 'offline');
        continue;
      }
      const vals = stepValues(node);
      const status = computeNodeStatus(node, vals);
      if (node.status !== status) {
        node.status = status;
        saveNodeStatus(node.id, status);
      }
    }

    // 机器人电池：低电量回充至目标值，再缓慢放电
    for (const robot of robotCache.values()) {
      if (robot.source !== 'sim' || robot.status !== 'online') continue;
      let b = robot.battery ?? 100;
      if (!charging.has(robot.id) && b <= 24) charging.set(robot.id, rand(82, 99));
      if (charging.has(robot.id) && b >= charging.get(robot.id)) charging.delete(robot.id);
      if (charging.has(robot.id)) b += rand(0.35, 0.7);
      else b -= rand(0.006, 0.018);
      b = clamp(b, 3, 100);
      if (Math.abs(b - robot.battery) > 0.01) {
        db.prepare('UPDATE robots SET battery = ?, updated_at = ?, last_seen = ? WHERE id = ?').run(
          Number(b.toFixed(1)),
          nowTs,
          nowTs,
          robot.id
        );
        robot.battery = b;
      }
    }

    // 每 30 tick（60s）落一次历史读数
    if (tickCount % 30 === 0) {
      const ins = db.prepare('INSERT INTO readings (robot_id, node_id, metric, value, ts) VALUES (?, ?, ?, ?, ?)');
      for (const node of nodeCache.values()) {
        for (const def of node.metrics) {
          const v = values.get(`${node.id}:${def.key}`);
          if (v === undefined) continue;
          ins.run(node.robot_id, node.id, def.key, v, nowTs);
        }
      }
      snapshot();
      db.prepare('DELETE FROM readings WHERE ts < ?').run(nowTs - 7 * 24 * 3600 * 1000);
    }
  }
}

function snapshot() {
  const robots = [...robotCache.values()];
  const online = robots.filter((r) => r.status === 'online').length;
  const alarmRobots = robots.filter(
    (r) => r.status === 'online' && [...nodeCache.values()].some((n) => n.robot_id === r.id && n.status === 'alarm')
  ).length;
  let tempSum = 0;
  let tempCount = 0;
  for (const node of nodeCache.values()) {
    for (const def of node.metrics) {
      if (def.key !== 'temp' && !/温度/.test(def.label)) continue;
      const v = values.get(`${node.id}:${def.key}`);
      if (v == null) continue;
      tempSum += v;
      tempCount += 1;
    }
  }
  const battery = robots.filter((r) => r.status === 'online').map((r) => r.battery ?? 0);
  snapshots.push({
    t: now(),
    online,
    alarm: alarmRobots,
    temp: tempCount ? Number((tempSum / tempCount).toFixed(1)) : 0,
    battery: battery.length ? Number((battery.reduce((a, b) => a + b, 0) / battery.length).toFixed(1)) : 0,
  });
  while (snapshots.length > 180) snapshots.shift();
}

export function getSnapshots(minutes = 30) {
  const from = now() - minutes * 60_000;
  return snapshots.filter((s) => s.t >= from);
}

export function bootstrapSnapshots() {
  // 用已有读数粗略补一段趋势，避免首屏空图
  const rows = db
    .prepare("SELECT ts, value FROM readings WHERE metric = 'soc' ORDER BY ts DESC LIMIT 60")
    .all();
  if (!rows.length) return;
  const robots = [...robotCache.values()];
  const online = robots.filter((r) => r.status === 'online').length;
  const avg = rows.reduce((a, r) => a + r.value, 0) / rows.length;
  snapshots.length = 0;
  const start = now() - 30 * 60_000;
  for (let i = 0; i < 30; i++) {
    snapshots.push({
      t: start + i * 60_000,
      online: Math.max(0, online - Math.round(Math.random() * 1)),
      alarm: Math.random() < 0.35 ? 1 : 0,
      temp: 44 + Math.sin(i / 4) * 3 + Math.random() * 2,
      battery: Number((avg + Math.sin(i / 5) * 2).toFixed(1)),
    });
  }
}

export function startEngine() {
  refreshCache();
  initValues();
  bootstrapSnapshots();
  snapshot();
  // 启动时先注入两个故障，保证首屏能看到告警演示
  setTimeout(() => {
    injectFault(true);
    injectFault(true);
  }, 3000);
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    try {
      tick();
    } catch (err) {
      console.error('[engine] tick error:', err);
    }
  }, TICK_MS);
  console.log(`[engine] 模拟引擎已启动（${TICK_MS}ms/tick，节点 ${nodeCache.size} 个）`);
}

export function stopEngine() {
  if (timer) clearInterval(timer);
  timer = null;
}

export function engineState() {
  return { nodes: nodeCache.size, robots: robotCache.size, values: values.size, snapshots: snapshots.length };
}
