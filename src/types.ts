export type RobotStatus = 'online' | 'offline' | 'maintenance';
export type NodeStatus = 'ok' | 'warning' | 'alarm' | 'offline';
export type AlarmLevel = 'critical' | 'warning';
export type AlarmStatus = 'active' | 'acked' | 'resolved';

export type MetricLevel = 'critical' | 'warning' | null;

export interface MetricDef {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  normalLow: number | null;
  normalHigh: number | null;
  alarmLow: number | null;
  alarmHigh: number | null;
  decimals: number;
  value: number | null;
  level: MetricLevel;
}

export interface NodeView {
  id: string;
  robotId: string;
  key: string;
  name: string;
  category: string;
  categoryLabel: string;
  status: NodeStatus;
  note: string;
  metrics: MetricDef[];
  updatedAt: number;
}

export interface RobotItem {
  id: string;
  code: string;
  name: string;
  model: string;
  type: 'mobile' | 'arm' | 'humanoid' | 'hybrid' | string;
  typeLabel: string;
  location: string;
  ip: string;
  status: RobotStatus;
  battery: number;
  source: 'sim' | 'api' | string;
  enabled: boolean;
  tags: string[];
  note: string;
  createdAt: number;
  updatedAt: number;
  lastSeen: number | null;
  nodeCount: number;
  nodeAlarm: number;
  nodeWarning: number;
  activeAlarms: number;
  nodes?: NodeView[];
  alarmLevel?: 'ok' | 'warning' | 'alarm';
  alarms?: Alarm[];
}

export interface Alarm {
  id: string;
  robot_id: string;
  node_id: string | null;
  node_name: string;
  metric: string;
  metric_label: string;
  level: AlarmLevel;
  message: string;
  value: number | null;
  threshold: number | null;
  status: AlarmStatus;
  started_at: number;
  acked_at: number | null;
  acked_by: string | null;
  resolved_at: number | null;
  resolved_by: string | null;
  robotCode: string;
  robotName: string;
}

export interface RobotListResponse {
  items: RobotItem[];
  types: { value: string; label: string }[];
}

export interface OverviewResponse {
  stats: {
    total: number;
    online: number;
    offline: number;
    maintenance: number;
    alarmRobots: number;
    activeAlarms: number;
    criticalAlarms: number;
    nodes: number;
    avgBattery: number;
  };
  robots: RobotItem[];
  alarms: Alarm[];
  recentAlarms?: Alarm[];
  nodeStats: {
    category: string;
    total: number;
    ok: number;
    warning: number;
    alarm: number;
    offline: number;
  }[];
  trend: { t: number; online: number; alarm: number; temp: number; battery: number }[];
  latest: {
    value: number;
    metric: string;
    ts: number;
    node_name: string;
    robot_name: string;
    robot_code: string;
  }[];
  updatedAt: number;
}

export interface UserItem {
  id: number;
  username: string;
  displayName: string;
  role: 'admin' | 'operator' | 'viewer' | string;
  roleLabel: string;
  createdAt: number;
}

export interface UserListResponse {
  items: UserItem[];
  roles: { value: string; label: string }[];
  currentUser: string;
}

export interface DataSource {
  id: string;
  name: string;
  url: string;
  method: string;
  auth_type: 'none' | 'bearer' | 'header';
  header_name: string;
  auth_token: string;
  hasToken: boolean;
  poll_interval: number;
  enabled: boolean;
  auto_create: boolean;
  mapping: string;
  last_poll_at: number | null;
  last_status: 'ok' | 'error' | null;
  last_error: string | null;
  last_payload: string | null;
  robot_count: number;
  created_at: number;
}

export interface AuditLog {
  id: number;
  ts: number;
  actor: string;
  action: string;
  target: string;
  detail: string;
}

export interface ReportResponse {
  date: string;
  start: number;
  end: number;
  totals: {
    robots: number;
    online: number;
    alarms: number;
    critical: number;
    warning: number;
    avgBattery: number | null;
  };
  rows: {
    id: string;
    code: string;
    name: string;
    type: string;
    status: string;
    alarms: number;
    critical: number;
    avgBattery: number | null;
    onlineMinutes: number;
    nodes: number;
    nodeAlarm: number;
  }[];
  topAlarms: { message: string; level: AlarmLevel; ts: number }[];
}
