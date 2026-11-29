import { db, now, uid, getSetting, logAudit } from './db.js';
import { refreshCache, evaluateMetric, computeNodeStatus, setValue, getNodeInfo } from './engine.js';

export const DEFAULT_MAPPING = {
  robotsPath: 'robots',
  codePath: 'code',
  namePath: 'name',
  statusPath: 'status',
  batteryPath: 'battery',
  locationPath: 'location',
  nodesPath: 'nodes',
  nodeKeyPath: 'key',
  nodeNamePath: 'name',
  nodeStatusPath: 'status',
  nodeMetricsPath: 'metrics',
  statusMap: {
    online: 'online',
    running: 'online',
    idle: 'online',
    working: 'online',
    offline: 'offline',
    stop: 'offline',
    stopped: 'offline',
    maintenance: 'maintenance',
    charging: 'online',
    fault: 'alarm',
    error: 'alarm',
  },
};

export function getPath(obj, path) {
  if (!path || typeof path !== 'string') return undefined;
  return path.split('.').reduce((acc, key) => {
    if (acc == null) return undefined;
    const idx = key.match(/^(.+?)\[(\d+)\]$/);
    if (idx) return acc[idx[1]]?.[Number(idx[2])];
    return acc[key];
  }, obj);
}

function normStatus(map, raw, fallback = 'online') {
  if (!raw) return fallback;
  const key = String(raw).toLowerCase().trim();
  const mapped = map?.[key];
  if (mapped) return mapped;
  if (['online', 'offline', 'maintenance', 'alarm'].includes(key)) return key;
  return fallback;
}

function inferMetric(key, value) {
  const num = Number(value);
  const max = Number.isFinite(num) ? Math.max(Math.abs(num) * 2, 100) : 100;
  return {
    key,
    label: key,
    unit: '',
    min: Number.isFinite(num) && num < 0 ? num * 2 : 0,
    max,
    normalLow: null,
    normalHigh: null,
    alarmLow: null,
    alarmHigh: null,
    decimals: Number.isInteger(num) ? 0 : 2,
  };
}

function ensureNode(robotId, nodeKey, nodeName, metrics) {
  let node = db.prepare('SELECT * FROM nodes WHERE robot_id = ? AND key = ?').get(robotId, nodeKey);
  if (node) return node;
  const id = uid('n');
  const defs = Object.entries(metrics || {}).map(([k, v]) => inferMetric(k, v));
  db.prepare(
    'INSERT INTO nodes (id, robot_id, parent_id, key, name, category, status, unit, metrics, sort, note) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, robotId, nodeKey, nodeName || nodeKey, 'sensor', 'ok', '', JSON.stringify(defs), 999, '来自真实 API');
  return db.prepare('SELECT * FROM nodes WHERE id = ?').get(id);
}

/** 把外部 API 返回的数据写入平台 */
export function applyPayload(source, data, { touchNodes = true } = {}) {
  const mapping = { ...DEFAULT_MAPPING, ...(JSON.parse(source.mapping || '{}') || {}) };
  let list = getPath(data, mapping.robotsPath);
  if (list === undefined && Array.isArray(data)) list = data;
  if (!Array.isArray(list)) {
    throw new Error(`未在返回数据中找到机器人数组（字段 "${mapping.robotsPath}"）`);
  }

  let touched = 0;
  for (const item of list) {
    const code = String(getPath(item, mapping.codePath) ?? '').trim();
    if (!code) continue;
    let robot = db.prepare('SELECT * FROM robots WHERE code = ?').get(code) || db.prepare('SELECT * FROM robots WHERE upper(code) = upper(?)').get(code);
    const status = normStatus(mapping.statusMap, getPath(item, mapping.statusPath), 'online');

    if (!robot) {
      if (!source.auto_create) continue;
      const id = uid('r');
      db.prepare(
        `INSERT INTO robots (id, code, name, model, type, location, ip, status, battery, source, enabled, tags, note, created_at, updated_at, last_seen)
         VALUES (?, ?, ?, '', 'mobile', ?, '', ?, ?, 'api', 1, '[]', ?, ?, ?, ?)`
      ).run(
        id,
        code,
        String(getPath(item, mapping.namePath) ?? code),
        String(getPath(item, mapping.locationPath) ?? ''),
        status,
        source.name,
        now(),
        now(),
        now()
      );
      robot = db.prepare('SELECT * FROM robots WHERE id = ?').get(id);
    }

    const battery = Number(getPath(item, mapping.batteryPath));
    db.prepare(
      'UPDATE robots SET status = ?, battery = ?, last_seen = ?, updated_at = ?, source = ? WHERE id = ?'
    ).run(
      status === 'alarm' ? 'online' : status,
      Number.isFinite(battery) ? Math.max(0, Math.min(100, battery)) : robot.battery,
      now(),
      now(),
      'api',
      robot.id
    );

    const nodeList = getPath(item, mapping.nodesPath) ?? [];
    const pending = [];
    if (touchNodes && Array.isArray(nodeList)) {
      for (const rawNode of nodeList) {
        const key = String(getPath(rawNode, mapping.nodeKeyPath) ?? '').trim();
        if (!key) continue;
        const nodeName = String(getPath(rawNode, mapping.nodeNamePath) ?? key);
        const metricsRaw = getPath(rawNode, mapping.nodeMetricsPath) ?? {};
        const node = ensureNode(robot.id, key, nodeName, metricsRaw);
        const defs = JSON.parse(node.metrics || '[]');
        const vals = {};
        for (const [mk, mv] of Object.entries(metricsRaw)) {
          if (typeof mv !== 'number' && typeof mv !== 'boolean') continue;
          const value = typeof mv === 'boolean' ? (mv ? 1 : 0) : mv;
          if (!defs.find((d) => d.key === mk)) {
            defs.push(inferMetric(mk, value));
            db.prepare('UPDATE nodes SET metrics = ? WHERE id = ?').run(JSON.stringify(defs), node.id);
          }
          setValue(node.id, mk, value);
          vals[mk] = value;
          db.prepare('INSERT INTO readings (robot_id, node_id, metric, value, ts) VALUES (?, ?, ?, ?, ?)').run(
            robot.id,
            node.id,
            mk,
            value,
            now()
          );
        }
        // 状态：优先外部给出的节点状态，否则按指标阈值推导
        const rawNodeStatus = getPath(rawNode, mapping.nodeStatusPath);
        const nodeStatus = rawNodeStatus
          ? normStatus(
              { ok: 'ok', normal: 'ok', warning: 'warning', warn: 'warning', alarm: 'alarm', error: 'alarm', fault: 'alarm', offline: 'offline' },
              rawNodeStatus,
              'ok'
            )
          : computeNodeStatus({ ...node, metrics: defs }, vals);
        db.prepare('UPDATE nodes SET status = ? WHERE id = ?').run(nodeStatus, node.id);
        pending.push({ nodeId: node.id, vals });
        touched += 1;
      }
    }
    refreshCache();
    for (const p of pending) {
      const info = getNodeInfo(p.nodeId);
      if (!info) continue;
      for (const [mk, value] of Object.entries(p.vals)) {
        const def = info.metrics.find((d) => d.key === mk);
        if (def && (def.alarmHigh != null || def.alarmLow != null)) evaluateMetric(info, def, value);
      }
    }
    touched += 1;
  }

  refreshCache();
  return { robots: list.length, nodes: touched };
}

/** 只解析结构，不写库，用于“测试连接” */
export function previewPayload(source, data) {
  const mapping = { ...DEFAULT_MAPPING, ...(JSON.parse(source.mapping || '{}') || {}) };
  let list = getPath(data, mapping.robotsPath);
  if (list === undefined && Array.isArray(data)) list = data;
  if (!Array.isArray(list)) {
    throw new Error(`未在返回数据中找到机器人数组（字段 "${mapping.robotsPath}"）`);
  }
  let nodes = 0;
  const codes = [];
  for (const item of list) {
    const code = String(getPath(item, mapping.codePath) ?? '').trim();
    if (code) codes.push(code);
    const nl = getPath(item, mapping.nodesPath);
    if (Array.isArray(nl)) nodes += nl.length;
  }
  return { robots: list.length, codes: codes.slice(0, 10), nodes };
}

function buildHeaders(source) {  const headers = { Accept: 'application/json' };
  if (source.auth_type === 'bearer' && source.auth_token) headers.Authorization = `Bearer ${source.auth_token}`;
  if (source.auth_type === 'header' && source.auth_token) headers[source.header_name || 'X-API-Key'] = source.auth_token;
  return headers;
}

export async function fetchSource(source) {
  const started = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(source.url, {
      method: source.method || 'GET',
      headers: buildHeaders(source),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`返回内容不是 JSON（HTTP ${res.status}）：${text.slice(0, 120)}`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    return { ok: true, status: res.status, ms: Date.now() - started, data, text };
  } catch (err) {
    return { ok: false, status: 0, ms: Date.now() - started, error: err.name === 'AbortError' ? '请求超时（8s）' : err.message };
  } finally {
    clearTimeout(t);
  }
}

export async function pollSource(id, { manual = false } = {}) {
  const source = db.prepare('SELECT * FROM datasources WHERE id = ?').get(id);
  if (!source) return { ok: false, error: '数据源不存在' };
  const result = await fetchSource(source);
  if (!result.ok) {
    db.prepare("UPDATE datasources SET last_poll_at = ?, last_status = 'error', last_error = ? WHERE id = ?").run(
      now(),
      result.error,
      id
    );
    return { ok: false, error: result.error, ms: result.ms };
  }
  try {
    const applied = applyPayload(source, result.data);
    db.prepare(
      "UPDATE datasources SET last_poll_at = ?, last_status = 'ok', last_error = NULL, last_payload = ?, robot_count = ? WHERE id = ?"
    ).run(now(), result.text.slice(0, 4000), applied.robots, id);
    if (manual) logAudit('admin', '手动拉取数据源', source.name, `成功，机器人 ${applied.robots} 台`);
    return { ok: true, ms: result.ms, ...applied };
  } catch (err) {
    db.prepare("UPDATE datasources SET last_poll_at = ?, last_status = 'error', last_error = ? WHERE id = ?").run(
      now(),
      err.message,
      id
    );
    return { ok: false, error: err.message, ms: result.ms };
  }
}

export function startPollers() {
  setInterval(async () => {
    try {
      const sources = db.prepare('SELECT * FROM datasources WHERE enabled = 1').all();
      for (const s of sources) {
        const due = !s.last_poll_at || now() - s.last_poll_at >= Math.max(5, s.poll_interval) * 1000;
        if (due) await pollSource(s.id);
      }
    } catch (err) {
      console.error('[datasource] poll loop error:', err);
    }
  }, 5000);
}
