import { db, now, getSetting, setSetting, tx } from './db.js';
import { hashPassword } from './auth.js';
import crypto from 'node:crypto';

/** metric 定义：normal 区间用于模拟游走，alarm 上下限用于告警判定 */
function m(key, label, unit, min, max, normalLow, normalHigh, alarmLow, alarmHigh, decimals = 1) {
  return { key, label, unit, min, max, normalLow, normalHigh, alarmLow, alarmHigh, decimals };
}

const TEMP = (key = 'temp', label = '温度', nl = 28, nh = 62, al = 0, ah = 80) =>
  m(key, label, '℃', -20, 150, nl, nh, al, ah, 1);
const CURRENT = (key = 'current', label = '电流', nl = 0.6, nh = 4.2, al = 0, ah = 8) =>
  m(key, label, 'A', 0, 20, nl, nh, al, ah, 2);

const NODE = (key, name, category, metrics, note = '') => ({ key, name, category, metrics, note });
const nid = (robotCode, key) => `${robotCode}--${key}`;

export const ROBOT_SEEDS = [
  {
    code: 'AGV-001',
    name: 'AGV 转运车 01',
    model: 'AGV-T500',
    type: 'mobile',
    location: '一号车间 · A 区',
    ip: '10.10.21.11',
    battery: 86,
    status: 'online',
    tags: ['转运', '锂电'],
    nodes: [
      NODE('chassis', '底盘控制器', 'controller', [
        m('speed', '行驶速度', 'm/s', 0, 2, 0.2, 1.2, 0, 1.8, 2),
        m('odo', '累计里程', 'km', 0, 9999, 0, 9999, null, null, 2),
        m('tilt', '车体倾角', '°', -15, 15, -2, 2, -8, 8, 2),
      ]),
      NODE('drive-l', '左驱动轮', 'motor', [
        TEMP('temp', '电机温度', 30, 58, 0, 78),
        CURRENT('current', '运行电流', 0.8, 3.6, 0, 6.5),
        m('rpm', '转速', 'rpm', 0, 3000, 300, 2200, 0, 2800, 0),
      ]),
      NODE('drive-r', '右驱动轮', 'motor', [
        TEMP('temp', '电机温度', 30, 58, 0, 78),
        CURRENT('current', '运行电流', 0.8, 3.6, 0, 6.5),
        m('rpm', '转速', 'rpm', 0, 3000, 300, 2200, 0, 2800, 0),
      ]),
      NODE('lidar', '激光雷达', 'sensor', [
        m('fps', '扫描频率', 'Hz', 0, 30, 15, null, 5, null, 1),
        m('block', '点云遮挡率', '%', 0, 100, 0, 15, null, 60, 1),
        m('ping', '通信延迟', 'ms', 0, 200, 2, 25, null, 120, 1),
      ]),
      NODE('battery', '电池组', 'power', [
        m('soc', '剩余电量', '%', 0, 100, 30, null, 10, null, 1),
        m('voltage', '组端电压', 'V', 40, 60, 47, 54, 42, 58, 2),
        m('temp', '电池温度', '℃', -20, 80, 22, 42, -5, 55, 1),
        m('current', '放电电流', 'A', 0, 60, 3, 28, 0, 45, 2),
      ]),
      NODE('nav', '导航控制器', 'controller', [
        m('loc', '定位精度', 'cm', 0, 100, 1, 5, null, 20, 2),
        m('dev', '路径偏差', 'cm', 0, 100, 0, 4, null, 15, 2),
        m('cpu', 'CPU 负载', '%', 0, 100, 10, 62, null, 92, 1),
      ]),
      NODE('comm', '无线通信模块', 'comm', [
        m('rssi', '信号强度', 'dBm', -100, 0, -68, null, -88, null, 1),
        m('loss', '丢包率', '%', 0, 100, 0, 1.5, null, 8, 2),
      ]),
      NODE('safety', '安全触边', 'sensor', [
        m('state', '触发计数', '次', 0, 9999, 0, 40, null, 200, 0),
      ]),
    ],
  },
  {
    code: 'AGV-002',
    name: 'AGV 转运车 02',
    model: 'AGV-T500',
    type: 'mobile',
    location: '一号车间 · B 区',
    ip: '10.10.21.12',
    battery: 64,
    status: 'online',
    tags: ['转运', '锂电'],
    nodes: ['chassis', 'drive-l', 'drive-r', 'lidar', 'battery', 'nav', 'comm', 'safety'],
  },
  {
    code: 'AGV-003',
    name: 'AGV 转运车 03',
    model: 'AGV-T500',
    type: 'mobile',
    location: '一号车间 · 充电区',
    ip: '10.10.21.13',
    battery: 18,
    status: 'offline',
    tags: ['转运', '离线'],
    nodes: ['chassis', 'drive-l', 'drive-r', 'lidar', 'battery', 'nav', 'comm', 'safety'],
  },
  {
    code: 'RAIL-001',
    name: '挂轨巡检机 01',
    model: 'RailBot-X2',
    type: 'mobile',
    location: '配电廊道 · 3F',
    ip: '10.10.32.21',
    battery: 92,
    status: 'online',
    tags: ['巡检', '挂轨'],
    nodes: [
      NODE('travel', '行走机构', 'motor', [
        m('speed', '行走速度', 'm/s', 0, 1.5, 0.1, 0.8, 0, 1.2, 2),
        TEMP('temp', '电机温度', 28, 52, 0, 72),
        CURRENT('current', '运行电流', 0.4, 2.2, 0, 4),
      ]),
      NODE('gimbal', '云台相机', 'vision', [
        m('fps', '视频帧率', 'fps', 0, 60, 24, null, 10, null, 0),
        m('pitch', '俯仰角', '°', -90, 90, -35, 35, -80, 80, 0),
        m('sharp', '图像清晰度', '分', 0, 100, 70, null, 30, null, 1),
      ]),
      NODE('ir', '红外测温', 'sensor', [
        m('hot', '最高温点', '℃', -20, 200, 22, 55, null, 78, 1),
        m('amb', '环境温度', '℃', -20, 80, 18, 32, -5, 45, 1),
      ]),
      NODE('gas', '气体传感器', 'sensor', [
        m('co', 'CO 浓度', 'ppm', 0, 500, 0, 12, null, 50, 1),
        m('o2', '氧含量', '%', 0, 30, 20.5, 21.5, 19.5, 23.5, 2),
      ]),
      NODE('battery', '电池组', 'power', [
        m('soc', '剩余电量', '%', 0, 100, 30, null, 10, null, 1),
        m('temp', '电池温度', '℃', -20, 80, 20, 40, -5, 55, 1),
      ]),
      NODE('comm', '无线通信模块', 'comm', [
        m('rssi', '信号强度', 'dBm', -100, 0, -70, null, -90, null, 1),
        m('loss', '丢包率', '%', 0, 100, 0, 2, null, 10, 2),
      ]),
    ],
  },
  {
    code: 'ARM-001',
    name: '协作机械臂 01',
    model: 'Cobot UR10e',
    type: 'arm',
    location: '二号车间 · 装配线 2',
    ip: '10.10.22.31',
    battery: 100,
    status: 'online',
    tags: ['装配', '六轴'],
    nodes: [
      NODE('cabinet', '控制柜', 'controller', [
        TEMP('temp', '柜内温度', 25, 45, 0, 60),
        m('cycle', '循环节拍', 'ms', 0, 20000, 3200, 6800, 1000, 12000, 0),
        m('cpu', 'CPU 负载', '%', 0, 100, 12, 55, null, 90, 1),
      ]),
      NODE('j1', '关节 J1', 'joint', [TEMP('temp', '关节温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.5, 3.2, 0, 6)]),
      NODE('j2', '关节 J2', 'joint', [TEMP('temp', '关节温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.5, 3.2, 0, 6)]),
      NODE('j3', '关节 J3', 'joint', [TEMP('temp', '关节温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.5, 3.2, 0, 6)]),
      NODE('j4', '关节 J4', 'joint', [TEMP('temp', '关节温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.4, 2.6, 0, 5)]),
      NODE('j5', '关节 J5', 'joint', [TEMP('temp', '关节温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.4, 2.6, 0, 5)]),
      NODE('j6', '关节 J6', 'joint', [TEMP('temp', '关节温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.3, 2.2, 0, 4)]),
      NODE('gripper', '夹爪', 'actuator', [
        m('open', '开度', '%', 0, 100, 10, 90, null, null, 0),
        m('force', '夹持力', 'N', 0, 200, 20, 120, null, 170, 1),
      ]),
      NODE('force', '六维力传感器', 'sensor', [
        m('fz', '法兰力 Fz', 'N', 0, 500, 40, 260, null, 400, 1),
        m('over', '过载次数', '次', 0, 9999, 0, 20, null, 150, 0),
      ]),
      NODE('vision', '视觉相机', 'vision', [
        m('fps', '帧率', 'fps', 0, 60, 24, null, 10, null, 0),
        m('err', '定位误差', 'mm', 0, 50, 0.1, 1.2, null, 6, 2),
      ]),
    ],
  },
  {
    code: 'ARM-002',
    name: '协作机械臂 02',
    model: 'Cobot UR10e',
    type: 'arm',
    location: '二号车间 · 装配线 3',
    ip: '10.10.22.32',
    battery: 100,
    status: 'offline',
    tags: ['装配', '维护中'],
    nodes: ['cabinet', 'j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'gripper', 'force', 'vision'],
  },
  {
    code: 'HUM-001',
    name: '人形机器人 01',
    model: 'H1-Pro',
    type: 'humanoid',
    location: '园区展厅 · 1F',
    ip: '10.10.40.51',
    battery: 71,
    status: 'online',
    tags: ['展示', '双足'],
    nodes: [
      NODE('head', '头部视觉', 'vision', [
        m('fps', '深度帧率', 'fps', 0, 60, 20, null, 8, null, 0),
        m('err', '深度误差', 'mm', 0, 100, 0.5, 3.5, null, 20, 2),
        m('temp', '模组温度', '℃', 0, 100, 30, 52, null, 72, 1),
      ]),
      NODE('arm-l', '左臂驱动', 'joint', [TEMP('temp', '电机温度', 30, 52, 0, 70), CURRENT('current', '驱动电流', 0.3, 2.4, 0, 5)]),
      NODE('arm-r', '右臂驱动', 'joint', [TEMP('temp', '电机温度', 30, 52, 0, 70), CURRENT('current', '驱动电流', 0.3, 2.4, 0, 5)]),
      NODE('leg-l', '左腿驱动', 'joint', [TEMP('temp', '电机温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.8, 4.5, 0, 8)]),
      NODE('leg-r', '右腿驱动', 'joint', [TEMP('temp', '电机温度', 30, 55, 0, 75), CURRENT('current', '驱动电流', 0.8, 4.5, 0, 8)]),
      NODE('imu', '躯干 IMU', 'sensor', [
        m('roll', '横滚角', '°', -30, 30, -3, 3, -12, 12, 1),
        m('pitch', '俯仰角', '°', -30, 30, -3, 3, -12, 12, 1),
      ]),
      NODE('battery', '电池组', 'power', [
        m('soc', '剩余电量', '%', 0, 100, 30, null, 10, null, 1),
        m('temp', '电池温度', '℃', -20, 80, 22, 44, -5, 58, 1),
      ]),
      NODE('mainboard', '主控计算单元', 'controller', [
        m('cpu', 'CPU 负载', '%', 0, 100, 15, 65, null, 92, 1),
        m('temp', '核心温度', '℃', 20, 110, 35, 68, 0, 90, 1),
      ]),
      NODE('comm', '无线通信模块', 'comm', [
        m('rssi', '信号强度', 'dBm', -100, 0, -65, null, -88, null, 1),
        m('loss', '丢包率', '%', 0, 100, 0, 1.5, null, 8, 2),
      ]),
    ],
  },
  {
    code: 'HYB-001',
    name: '复合机器人 01',
    model: 'MOMA-1',
    type: 'hybrid',
    location: '二号车间 · 物流区',
    ip: '10.10.23.41',
    battery: 55,
    status: 'online',
    tags: ['复合', '升降+机械臂'],
    nodes: [
      NODE('chassis', '移动底盘', 'controller', [
        m('speed', '行驶速度', 'm/s', 0, 2, 0.1, 1.0, 0, 1.6, 2),
        m('tilt', '车体倾角', '°', -15, 15, -2, 2, -8, 8, 2),
      ]),
      NODE('drive', '驱动总成', 'motor', [
        TEMP('temp', '电机温度', 30, 58, 0, 78),
        CURRENT('current', '运行电流', 0.8, 4.0, 0, 7),
      ]),
      NODE('lift', '升降机构', 'actuator', [
        m('pos', '升降位置', 'mm', 0, 1200, 0, 1100, null, 1180, 0),
        m('load', '负载重量', 'kg', 0, 300, 0, 180, null, 260, 1),
      ]),
      NODE('arm', '机械臂 J1-J6', 'joint', [
        TEMP('temp', '关节均温', 30, 55, 0, 75),
        CURRENT('current', '驱动电流', 0.4, 3.0, 0, 6),
      ]),
      NODE('battery', '电池组', 'power', [
        m('soc', '剩余电量', '%', 0, 100, 30, null, 10, null, 1),
        m('temp', '电池温度', '℃', -20, 80, 22, 44, -5, 58, 1),
      ]),
      NODE('comm', '无线通信模块', 'comm', [
        m('rssi', '信号强度', 'dBm', -100, 0, -70, null, -90, null, 1),
        m('loss', '丢包率', '%', 0, 100, 0, 2, null, 10, 2),
      ]),
      NODE('vision', '作业相机', 'vision', [
        m('fps', '帧率', 'fps', 0, 60, 22, null, 10, null, 0),
        m('err', '定位误差', 'mm', 0, 50, 0.2, 1.5, null, 8, 2),
      ]),
    ],
  },
];

/** 展开继承模板的节点（code 为字符串数组时复用同类型机器人的节点定义） */
function resolveNodes(seed) {
  if (Array.isArray(seed.nodes) && seed.nodes.every((n) => typeof n === 'object')) return seed.nodes;
  const template = ROBOT_SEEDS.find(
    (r) => r.type === seed.type && Array.isArray(r.nodes) && r.nodes.every((n) => typeof n === 'object')
  );
  const keys = seed.nodes;
  return (template?.nodes || []).filter((n) => keys.includes(n.key));
}

export function createRobot(seed, status = seed.status) {
  const ts = now();
  db.prepare(
    `INSERT INTO robots (id, code, name, model, type, location, ip, status, battery, source, enabled, tags, note, created_at, updated_at, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sim', 1, ?, '', ?, ?, ?)`
  ).run(
    `r_${seed.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    seed.code,
    seed.name,
    seed.model,
    seed.type,
    seed.location,
    seed.ip || '',
    status,
    seed.battery,
    JSON.stringify(seed.tags || []),
    ts,
    ts,
    status === 'offline' ? null : ts
  );
  resolveNodes(seed).forEach((node, idx) => {
    db.prepare(
      'INSERT INTO nodes (id, robot_id, parent_id, key, name, category, status, unit, metrics, sort, note) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      `n_${seed.code.toLowerCase().replace(/[^a-z0-9]/g, '')}_${node.key}`,
      `r_${seed.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      node.key,
      node.name,
      node.category,
      node.status || 'ok',
      node.metrics[0]?.unit || '',
      JSON.stringify(node.metrics),
      idx,
      node.note || ''
    );
  });
}

function backfill(robotCode, nodeId, metrics) {
  const robotId = `r_${robotCode.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const end = now();
  const start = end - 24 * 60 * 60 * 1000;
  const ins = db.prepare('INSERT INTO readings (robot_id, node_id, metric, value, ts) VALUES (?, ?, ?, ?, ?)');
  let odo = 900 + Math.random() * 900;
  for (let t = start; t <= end; t += 60_000) {
    for (const metric of metrics) {
      let val;
      if (metric.key === 'odo') {
        odo += 0.02 + Math.random() * 0.02;
        val = odo;
      } else {
        const nl = metric.normalLow ?? metric.min;
        const nh = metric.normalHigh ?? metric.max;
        const span = Math.max(0.001, nh - nl);
        const v = nl + span * (0.15 + Math.random() * 0.7) + Math.sin(t / 2_400_000 + Math.random()) * span * 0.06;
        val = Math.max(metric.min, Math.min(metric.max, v));
      }
      ins.run(robotId, nodeId, metric.key, Number(val.toFixed(3)), t);
    }
  }
}

const ALARM_HISTORY = [
  { level: 'critical', dir: 'high', offsetH: 2 },
  { level: 'warning', dir: 'high', offsetH: 5 },
  { level: 'warning', dir: 'low', offsetH: 9 },
  { level: 'critical', dir: 'high', offsetH: 14 },
  { level: 'warning', dir: 'high', offsetH: 20 },
  { level: 'warning', dir: 'low', offsetH: 27 },
  { level: 'critical', dir: 'high', offsetH: 33 },
  { level: 'warning', dir: 'low', offsetH: 41 },
  { level: 'warning', dir: 'high', offsetH: 52 },
];

function boundOf(def, level, dir) {
  if (level === 'critical') return dir === 'high' ? def.alarmHigh : def.alarmLow;
  return dir === 'high' ? def.normalHigh : def.normalLow;
}

/** 生成少量历史告警，让告警中心/报表首屏就有数据 */
export function seedAlarmHistory() {
  const nodes = db.prepare('SELECT n.*, r.name AS robot_name FROM nodes n JOIN robots r ON r.id = n.robot_id').all();
  const pool = [];
  for (const n of nodes) {
    for (const d of JSON.parse(n.metrics || '[]')) pool.push({ n, d });
  }
  if (!pool.length) return;
  const ins = db.prepare(
    `INSERT INTO alarms (id, robot_id, node_id, node_name, metric, metric_label, level, message, value, threshold, status, started_at, acked_at, acked_by, resolved_at, resolved_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  ALARM_HISTORY.forEach((h, i) => {
    const usable = pool.filter((p) => {
      const b = boundOf(p.d, h.level, h.dir);
      if (b == null) return false;
      return h.dir === 'high' ? p.d.max > b : b > p.d.min;
    });
    if (!usable.length) return;
    const { n, d } = usable[(i * 7 + 3) % usable.length];
    const bound = boundOf(d, h.level, h.dir);
    const headroom = h.dir === 'high' ? d.max - bound : bound - d.min;
    const raw = h.dir === 'high' ? bound + headroom * (0.25 + Math.random() * 0.3) : bound - headroom * (0.25 + Math.random() * 0.3);
    const value = Number(raw.toFixed(d.decimals ?? 2));
    if (value === bound) return;
    const boundText = Number(bound).toFixed(d.decimals ?? 1);
    const started = now() - h.offsetH * 3600_000;
    const text =
      h.level === 'critical'
        ? h.dir === 'high'
          ? `超过告警上限 ${boundText}`
          : `低于告警下限 ${boundText}`
        : h.dir === 'high'
          ? `超出正常范围上限 ${boundText}`
          : `低于正常范围下限 ${boundText}`;
    const resolved = i % 4 !== 0;
    ins.run(
      `a_hist_${i}`,
      n.robot_id,
      n.id,
      n.name,
      d.key,
      d.label,
      h.level,
      `${n.robot_name} · ${n.name} ${d.label} ${value}${d.unit} ${text}${d.unit}`,
      value,
      bound,
      resolved ? 'resolved' : 'acked',
      started,
      resolved || i % 2 ? started + 90_000 : null,
      resolved || i % 2 ? '系统管理员' : null,
      resolved ? started + 600_000 : null,
      resolved ? 'system' : null
    );
  });
}

export function wipe() {
  for (const t of ['readings', 'alarms', 'nodes', 'robots', 'datasources', 'audit_logs']) {
    db.exec(`DELETE FROM ${t};`);
  }
  db.exec("DELETE FROM users; DELETE FROM settings WHERE key NOT IN ('authSecret');");
}

export function seedAll({ reset = false } = {}) {
  if (reset) wipe();
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (!userCount) {
    db.prepare('INSERT INTO users (username, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(
      process.env.ADMIN_USER || 'admin',
      '系统管理员',
      hashPassword(process.env.ADMIN_PASS || 'admin123'),
      'admin',
      now()
    );
  }
  if (!getSetting('authSecret')) setSetting('authSecret', crypto.randomBytes(32).toString('hex'));

  const defaults = {
    siteName: getSetting('siteName') || '机器人在线管理平台',
    refreshInterval: 2000,
    simulate: true,
  };
  for (const [k, v] of Object.entries(defaults)) if (getSetting(k) === null) setSetting(k, v);

  const robotCount = db.prepare('SELECT COUNT(*) AS c FROM robots').get().c;
  if (!robotCount) {
    tx(() => {
      for (const seed of ROBOT_SEEDS) {
        createRobot(seed);
        const nodes = db
          .prepare('SELECT id, metrics FROM nodes WHERE robot_id = ?')
          .all(`r_${seed.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`);
        if (seed.status === 'offline') continue;
        for (const node of nodes) backfill(seed.code, node.id, JSON.parse(node.metrics));
      }
    });
  }
  if (db.prepare('SELECT COUNT(*) AS c FROM alarms').get().c === 0) {
    tx(() => seedAlarmHistory());
  }
  return {
    robots: db.prepare('SELECT COUNT(*) AS c FROM robots').get().c,
    nodes: db.prepare('SELECT COUNT(*) AS c FROM nodes').get().c,
    readings: db.prepare('SELECT COUNT(*) AS c FROM readings').get().c,
  };
}

const isCli = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/server/seed.js');
if (isCli) {
  const reset = process.argv.includes('--reset');
  const result = seedAll({ reset });
  console.log(reset ? '数据库已重置并写入种子数据：' : '种子数据检查完成：', result);
  if (reset) {
    console.log('默认账号：admin / admin123');
  }
}
