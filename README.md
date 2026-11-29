# 机器人在线管理平台 · Robot Operations Platform

[中文](#chinese) | [English](#english) | [日本語](#japanese)

---

<a id="chinese"></a>

## 中文

面向多机型机器人集群的节点级监控与运维平台。登录后进入控制台，可查看机器人整机与内部节点（控制器 / 驱动电机 / 关节 / 传感器 / 视觉 / 电源 / 通信 / 执行器）的实时状态、历史曲线与告警闭环，并支持在界面中接入**真实机器人 API** 替代模拟数据。

参考《冷库设备全天候智能监测平台软硬件详细方案》的组织方式（感知层 → 平台层 → 应用端）进行设计，把「库房 / 制冷设备」换成「机器人 / 机器人节点」。

**当前版本：v1.0.0**

### 功能概览

| 模块 | 说明 |
| --- | --- |
| 登录欢迎页 | 未登录只能看到欢迎页，登录后进入控制台；HMAC 签名 token，24 小时会话 |
| 运行总览 | 接入机器人、活跃告警、在线率、平均电量；机器人卡片按告警/离线高亮；实时告警流、最近恢复、30 分钟趋势、节点健康分布、最近上报 |
| 机器人管理 | 卡片筛选、搜索、新增 / 编辑 / 删除、上下线与维护状态切换 |
| 单机节点监控 | 节点树分组展示，每个节点多项指标的实时值、正常区间与阈值游标；指标趋势曲线（30 分钟 ~ 24 小时）；阈值在线修改；新增/删除节点 |
| 告警中心 | 严重/预警分级、未处理/已确认/已恢复闭环、按机器人/级别/时间/关键字筛选 |
| 数据接入 | 界面配置真实机器人 API：地址、鉴权、轮询间隔、字段映射、测试连接、立即拉取、启停；未知机器人自动建模 |
| 历史曲线 | 按机器人 → 节点 → 指标查询，多时间范围，CSV 导出 |
| 运行报表 | 按自然日生成日报，机器人明细、告警摘录，CSV 导出与打印/PDF |
| 系统设置 | 平台名称、刷新间隔、模拟引擎开关、修改密码、操作日志审计 |
| 账号管理 | 管理员创建 / 编辑 / 删除登录账号、重置密码；角色分管理员、运维人员、只读观察员，只读账号的写操作会被服务端拒绝 |

### 技术栈

- 前端：React 19 + TypeScript + Vite + ECharts + 手写 CSS（深色工业科技风）
- 后端：Node.js + Express + `node:sqlite`（Node 22+ 内置，无需编译原生模块）
- 通信：REST + Bearer Token；前端 2 秒轮询，后端模拟引擎 2 秒一个 tick
- 端口：默认 `3010`（后端与静态资源同端口，无跨域）

### 快速开始

```bash
npm install        # 首次安装依赖
npm run dev        # 开发模式：后端 3010 + 前端 5173（热更新）
# 或
npm run build      # 构建前端到 dist/
npm start          # 生产模式：http://127.0.0.1:3010
```

Windows 下也可以直接双击 `start.bat`（自动安装依赖、构建并打开浏览器）。

默认账号：`admin` / `admin123`（首次初始化时生效，可在「系统设置」中修改密码）。

### 目录结构

```
├── server/                 后端
│   ├── index.js            Express 路由、鉴权中间件、静态托管
│   ├── db.js               SQLite 连接、建表、设置与事务
│   ├── auth.js             scrypt 密码、HMAC token、登录限流
│   ├── seed.js             机器人/节点种子数据、24h 历史回填、历史告警
│   ├── engine.js           模拟引擎、阈值判定、节点状态推导、趋势快照
│   └── datasources.js      真实 API 拉取、字段映射、自动建模
├── src/                    前端
│   ├── pages/              登录、总览、机器人、单机详情、告警、数据接入、历史、报表、设置
│   ├── components/         布局、图表、弹窗、Toast
│   ├── lib/                API 封装、会话、格式化、图表主题
│   └── styles/global.css   设计系统
├── scripts/dev.mjs         同时启动前后端
├── data/platform.db        SQLite 数据文件（已在 .gitignore 中）
└── start.bat               Windows 一键启动
```

### 接入真实机器人 API

平台不绑定具体厂商。只要接口返回 JSON，即可通过「字段映射」把字段对到平台模型上。

标准返回格式（字段名不同也没关系，改映射即可）：

```json
{
  "robots": [
    {
      "code": "AGV-001",
      "name": "转运车 01",
      "status": "online",
      "battery": 82,
      "location": "一号车间",
      "nodes": [
        {
          "key": "chassis",
          "name": "底盘",
          "status": "ok",
          "metrics": { "speed": 1.2, "temp": 41.5 }
        }
      ]
    }
  ]
}
```

字段映射示例（嵌套用点号表示层级，如 `data.list`）：

```json
{
  "robotsPath": "data.list",
  "codePath": "sn",
  "namePath": "label",
  "statusPath": "state",
  "batteryPath": "batt",
  "locationPath": "site",
  "nodesPath": "parts",
  "nodeKeyPath": "id",
  "nodeNamePath": "title",
  "nodeStatusPath": "health",
  "nodeMetricsPath": "values",
  "statusMap": { "running": "online", "idle": "online", "fault": "alarm", "off": "offline" }
}
```

接入步骤：

1. 进入「数据接入」→「新增数据源」，填写接口地址；
2. 选择鉴权方式：无需鉴权 / `Authorization: Bearer <token>` / 自定义请求头（如 `X-API-Key`）；
3. 调整字段映射，点「测试连接」查看解析结果（会显示解析到的机器人数、节点数与返回内容预览）；
4. 保存并启用，平台按轮询间隔拉取；
5. 「未知机器人自动创建」开启时，接口里出现的新编号会自动建模为机器人并从返回结构创建节点；关闭时只更新已存在的机器人。

说明：

- 请求由后端发出，可跨域；密钥保存在本地数据库中，接口返回时脱敏，不会下发到浏览器；
- 单个请求超时 8 秒，失败会记录到该数据源的「最近拉取」状态；
- 外部指标若不是平台预置指标，会按返回值自动推断量程（告警阈值需在节点详情中手动配置）；
- 删除数据源不会删除已接入的机器人，但其数据将停止更新。

### 数据模型

- `robots`：编号、名称、机型、位置、IP、状态（online / offline / maintenance）、电量、数据来源（sim / api）
- `nodes`：所属机器人、节点类别、指标定义（含量程 / 正常区间 / 告警上下限 / 小数位）
- `readings`：时序读数，模拟引擎每 60 秒落库一次，保留 7 天
- `alarms`：严重 / 预警，未处理 → 已确认 → 已恢复，恢复可由系统自动完成
- `datasources`：真实 API 配置与最近一次拉取状态
- `audit_logs`：登录、增删改、告警处理等操作留痕

模拟引擎会根据指标的正常区间做随机游走，并按一定概率注入故障，让告警与恢复在演示中自然发生；关闭「模拟数据引擎」后，示例机器人保持最后状态，只有真实 API 数据源会更新。

### 常用命令

```bash
npm run dev        # 开发模式
npm run build      # 构建前端
npm start          # 生产模式
npm run typecheck  # TypeScript 类型检查
npm run seed -- --reset   # 重置数据库并重新生成示例数据（会清空业务数据）
```

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | 3010 | 服务端口 |
| `ADMIN_USER` | admin | 首次初始化时的管理员账号 |
| `ADMIN_PASS` | admin123 | 首次初始化时的管理员密码 |
| `DB_FILE` | data/platform.db | 数据库文件路径 |
| `API_TARGET` | http://127.0.0.1:3010 | 开发模式下 Vite 代理目标 |

### 说明

- 数据保存在本地 `data/platform.db`，删除该目录即可恢复出厂状态；
- 登录页不开放注册，账号由管理员在「账号管理」中创建，可分配管理员 / 运维人员 / 只读观察员；
- 生产部署建议置于反向代理之后并启用 HTTPS，同时修改默认密码；
- 远程控制类指令尚未实现，当前版本只做状态监控与告警闭环。

---

<a id="english"></a>

## English

A node-level monitoring and operations platform for mixed-model robot fleets. After signing in, you can inspect whole-robot and per-node status (controller, drive motor, joint, sensor, vision, power, communication, actuator), historical curves, and the full alarm lifecycle — and connect a **real robot API** from the UI to replace simulated data.

The structure follows a cold-storage monitoring hardware/software proposal (sensing layer → platform layer → application layer), replacing warehouses and refrigeration equipment with robots and robot nodes.

**Current version: v1.0.0**

### Features

| Module | Description |
| --- | --- |
| Login / welcome page | Unauthenticated visitors only see the welcome page; a signed HMAC token keeps the session for 24 hours |
| Operations overview | Fleet size, active alarms, online rate, average battery; cards highlighted on alarm or offline; live alarm stream, recently recovered alarms, 30-minute trend, node health by category, latest samples |
| Robot management | Status filters, search, create / edit / delete, online–offline and maintenance toggles |
| Node monitoring | Nodes grouped by category with live values, normal ranges and threshold markers; trend chart from 30 minutes to 24 hours; edit thresholds online; add or remove nodes |
| Alarm center | Critical / warning levels, active → acknowledged → resolved lifecycle, filters by robot, level, time range and keyword |
| Data sources | Configure a real robot API in the UI: endpoint, auth, polling interval, field mapping, test connection, fetch now, enable/disable; unknown robots are created automatically |
| History | Robot → node → metric selection, multiple time ranges, CSV export |
| Reports | Daily report with per-robot details and alarm excerpts, CSV export, print / PDF |
| Settings | Site name, refresh interval, simulator switch, password change, audit log |
| Accounts | Admins create, edit and delete sign-in accounts and reset passwords; roles are admin, operator and viewer, and the server rejects write operations from viewer accounts |

### Tech stack

- Frontend: React 19 + TypeScript + Vite + ECharts with hand-written CSS (dark industrial theme)
- Backend: Node.js + Express + `node:sqlite` (built into Node 22+, no native builds)
- Transport: REST + Bearer token; the UI polls every 2 seconds and the simulator ticks every 2 seconds
- Port: `3010` by default (API and static assets on the same origin, no CORS)

### Quick start

```bash
npm install        # install dependencies
npm run dev        # dev mode: API on 3010, Vite on 5173 (hot reload)
# or
npm run build      # build the frontend into dist/
npm start          # production mode: http://127.0.0.1:3010
```

On Windows you can also double-click `start.bat`, which installs dependencies, builds the UI and opens the browser.

Default account: `admin` / `admin123` (used at first initialization; change it under Settings).

### Project layout

```
├── server/                 Backend
│   ├── index.js            Express routes, auth middleware, static hosting
│   ├── db.js               SQLite connection, schema, settings, transactions
│   ├── auth.js             scrypt passwords, HMAC tokens, login rate limiting
│   ├── seed.js             Robot/node seed data, 24h history, historical alarms
│   ├── engine.js           Simulator, threshold checks, node status, trend snapshots
│   └── datasources.js      Real API polling, field mapping, auto-provisioning
├── src/                    Frontend
│   ├── pages/              Login, overview, robots, robot detail, alarms, data sources, history, reports, settings
│   ├── components/         Layout, chart wrapper, modal, toasts
│   ├── lib/                API client, session, formatting, chart theme
│   └── styles/global.css   Design system
├── scripts/dev.mjs         Start backend and frontend together
├── data/platform.db        SQLite database (git-ignored)
└── start.bat               One-click launcher for Windows
```

### Connecting a real robot API

The platform is vendor-neutral. As long as your endpoint returns JSON, field mapping adapts it to the platform model.

Standard payload (different field names are fine — just change the mapping):

```json
{
  "robots": [
    {
      "code": "AGV-001",
      "name": "Transport AGV 01",
      "status": "online",
      "battery": 82,
      "location": "Workshop 1",
      "nodes": [
        {
          "key": "chassis",
          "name": "Chassis",
          "status": "ok",
          "metrics": { "speed": 1.2, "temp": 41.5 }
        }
      ]
    }
  ]
}
```

Example mapping (dots address nested fields, e.g. `data.list`):

```json
{
  "robotsPath": "data.list",
  "codePath": "sn",
  "namePath": "label",
  "statusPath": "state",
  "batteryPath": "batt",
  "locationPath": "site",
  "nodesPath": "parts",
  "nodeKeyPath": "id",
  "nodeNamePath": "title",
  "nodeStatusPath": "health",
  "nodeMetricsPath": "values",
  "statusMap": { "running": "online", "idle": "online", "fault": "alarm", "off": "offline" }
}
```

Steps:

1. Open **Data sources → Add data source** and enter the endpoint URL.
2. Choose authentication: none, `Authorization: Bearer <token>`, or a custom header (for example `X-API-Key`).
3. Adjust the field mapping and click **Test connection** to inspect how many robots and nodes were parsed, plus a preview of the raw response.
4. Save and enable it; the platform then polls at the configured interval.
5. With **auto-create unknown robots** enabled, new codes in the payload are provisioned as robots with nodes from the response; disabled, only existing robots are updated.

Notes:

- Requests are sent by the backend, so cross-origin issues and API keys never reach the browser; stored tokens are masked in API responses.
- A single request times out after 8 seconds; failures are recorded in the data source's last-poll status.
- Metrics not known to the platform get an inferred range from the returned value; alarm thresholds should be configured in the node detail page.
- Deleting a data source keeps its robots but stops their updates.

### Data model

- `robots`: code, name, model, location, IP, status (online / offline / maintenance), battery, source (sim / api)
- `nodes`: parent robot, category, metric definitions (range, normal band, alarm limits, decimals)
- `readings`: time series, written by the simulator every 60 seconds, retained for 7 days
- `alarms`: critical / warning, active → acknowledged → resolved, auto-resolution supported
- `datasources`: real API configuration and last poll state
- `audit_logs`: logins, mutations and alarm handling

The simulator performs a random walk inside each metric's normal band and occasionally injects faults so alarms and recoveries appear naturally. With the simulator switched off, sample robots keep their last state and only real API sources update.

### Commands

```bash
npm run dev        # development
npm run build      # build the frontend
npm start          # production
npm run typecheck  # TypeScript checks
npm run seed -- --reset   # reset the database and regenerate sample data (wipes business data)
```

Environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | 3010 | Server port |
| `ADMIN_USER` | admin | Admin account created at first initialization |
| `ADMIN_PASS` | admin123 | Admin password created at first initialization |
| `DB_FILE` | data/platform.db | SQLite file path |
| `API_TARGET` | http://127.0.0.1:3010 | Vite proxy target in development |

### Notes

- Data lives in `data/platform.db`; delete that folder to start from scratch.
- There is no public sign-up: an administrator creates accounts under **Accounts** and assigns admin, operator or viewer.
- For production, put the app behind a reverse proxy with HTTPS and change the default password.
- Remote control commands are not implemented; this version focuses on monitoring and alarm handling.

---

<a id="japanese"></a>

## 日本語

複数機種のロボット群を対象とした、ノード単位の監視・運用プラットフォームです。ログイン後、ロボット本体と内部ノード（コントローラ／駆動モータ／関節／センサ／視覚／電源／通信／アクチュエータ）のリアルタイム状態、履歴カーブ、アラートのクローズドループを確認できます。画面から**実機ロボットの API** を接続し、シミュレーションデータを置き換えることも可能です。

冷凍倉庫向けの監視システム提案（センシング層 → プラットフォーム層 → アプリケーション層）の構成を参考に、倉庫と冷凍設備をロボットとロボットノードに置き換えて設計しています。

**現在のバージョン：v1.0.0**

### 機能一覧

| モジュール | 説明 |
| --- | --- |
| ログイン／ウェルカム画面 | 未ログイン時はウェルカム画面のみ。ログイン後はコンソールへ。HMAC 署名トークンで 24 時間セッションを維持 |
| 運用ダッシュボード | 接続台数、アクティブアラート、稼働率、平均バッテリー。アラート／オフラインのカードを強調。リアルタイムアラート、直近の復旧、30 分トレンド、カテゴリ別ノード健全性、最新サンプル |
| ロボット管理 | 状態での絞り込み、検索、追加／編集／削除、オンライン・オフライン・保守状態の切替 |
| ノード監視 | カテゴリ別のノードツリー。各指標の現在値、正常範囲、しきい値マーカー。トレンドカーブ（30 分〜24 時間）。しきい値のオンライン編集。ノードの追加／削除 |
| アラートセンター | 重大／警告の区分、未処理 → 確認済み → 復旧済みのクローズドループ、ロボット・レベル・期間・キーワードでの絞り込み |
| データ接続 | 実機 API を画面から設定：URL、認証方式、ポーリング間隔、フィールドマッピング、接続テスト、即時取得、有効化／無効化。未知のロボットは自動登録 |
| 履歴カーブ | ロボット → ノード → 指標の順に選択、複数の期間、CSV 出力 |
| 運用レポート | 日次レポート（ロボット明細、アラート抜粋）、CSV 出力、印刷／PDF |
| システム設定 | サイト名、更新間隔、シミュレータのオン／オフ、パスワード変更、操作ログ監査 |
| アカウント管理 | 管理者がログインアカウントの作成・編集・削除、パスワード再設定を実施。ロールは管理者・運用担当・閲覧のみの 3 種で、閲覧のみアカウントの書き込みはサーバー側で拒否 |

### 技術スタック

- フロントエンド：React 19 + TypeScript + Vite + ECharts、CSS は手書き（ダークなインダストリアル調）
- バックエンド：Node.js + Express + `node:sqlite`（Node 22 以降に内蔵、ネイティブビルド不要）
- 通信：REST + Bearer トークン。画面は 2 秒ごとにポーリング、シミュレータは 2 秒ごとに更新
- ポート：既定は `3010`（API と静的ファイルを同一オリジンで配信するため CORS 不要）

### クイックスタート

```bash
npm install        # 依存パッケージのインストール
npm run dev        # 開発モード：API 3010、Vite 5173（ホットリロード）
# または
npm run build      # フロントエンドを dist/ にビルド
npm start          # 本番モード：http://127.0.0.1:3010
```

Windows では `start.bat` をダブルクリックするだけで、依存関係のインストール、ビルド、ブラウザ起動まで行えます。

既定のアカウント：`admin` / `admin123`（初回初期化時に適用。「システム設定」から変更できます）。

### ディレクトリ構成

```
├── server/                 バックエンド
│   ├── index.js            Express のルーティング、認証ミドルウェア、静的配信
│   ├── db.js               SQLite 接続、スキーマ、設定、トランザクション
│   ├── auth.js             scrypt パスワード、HMAC トークン、ログイン試行制限
│   ├── seed.js             ロボット／ノードの初期データ、24 時間の履歴、過去アラート
│   ├── engine.js           シミュレータ、しきい値判定、ノード状態、トレンドスナップショット
│   └── datasources.js      実機 API の取得、フィールドマッピング、自動登録
├── src/                    フロントエンド
│   ├── pages/              ログイン、ダッシュボード、ロボット、詳細、アラート、データ接続、履歴、レポート、設定
│   ├── components/         レイアウト、チャート、モーダル、トースト
│   ├── lib/                API クライアント、セッション、整形、チャートテーマ
│   └── styles/global.css   デザインシステム
├── scripts/dev.mjs         フロントエンドとバックエンドを同時に起動
├── data/platform.db        SQLite データベース（.gitignore 対象）
└── start.bat               Windows 用ワンクリック起動
```

### 実機ロボット API の接続

特定のベンダーに依存しません。JSON を返す API であれば、フィールドマッピングでプラットフォームのモデルに合わせられます。

標準のレスポンス形式（フィールド名が違う場合はマッピングを変更するだけです）：

```json
{
  "robots": [
    {
      "code": "AGV-001",
      "name": "搬送 AGV 01",
      "status": "online",
      "battery": 82,
      "location": "第 1 工場",
      "nodes": [
        {
          "key": "chassis",
          "name": "シャーシ",
          "status": "ok",
          "metrics": { "speed": 1.2, "temp": 41.5 }
        }
      ]
    }
  ]
}
```

マッピング例（入れ子はドットで指定、例：`data.list`）：

```json
{
  "robotsPath": "data.list",
  "codePath": "sn",
  "namePath": "label",
  "statusPath": "state",
  "batteryPath": "batt",
  "locationPath": "site",
  "nodesPath": "parts",
  "nodeKeyPath": "id",
  "nodeNamePath": "title",
  "nodeStatusPath": "health",
  "nodeMetricsPath": "values",
  "statusMap": { "running": "online", "idle": "online", "fault": "alarm", "off": "offline" }
}
```

接続手順：

1. 「データ接続」→「データソースを追加」でエンドポイント URL を入力します。
2. 認証方式を選択します：なし／`Authorization: Bearer <token>`／カスタムヘッダー（例：`X-API-Key`）。
3. フィールドマッピングを調整し、「接続テスト」で解析結果（ロボット数、ノード数、レスポンスのプレビュー）を確認します。
4. 保存して有効化すると、設定した間隔で取得します。
5. 「未知のロボットを自動登録」が有効な場合、新しいコードはロボットとして自動登録され、レスポンスからノードも作成されます。無効な場合は既存のロボットのみ更新します。

補足：

- リクエストはバックエンドから送信するため、CORS の問題や API キーの漏えいを避けられます。保存されたトークンは API 応答ではマスクされます。
- 1 リクエストのタイムアウトは 8 秒です。失敗はデータソースの「最終取得」状態に記録されます。
- プラットフォームが知らない指標は、返り値から範囲を推定します（アラートしきい値はノード詳細で設定してください）。
- データソースを削除してもロボットは残りますが、更新は停止します。

### データモデル

- `robots`：コード、名称、機種、設置場所、IP、状態（online / offline / maintenance）、バッテリー、データソース（sim / api）
- `nodes`：所属ロボット、カテゴリ、指標定義（範囲、正常帯、アラート上下限、小数桁）
- `readings`：時系列データ。シミュレータが 60 秒ごとに書き込み、7 日間保持
- `alarms`：重大／警告、未処理 → 確認済み → 復旧済み、自動復旧に対応
- `datasources`：実機 API の設定と最終取得状態
- `audit_logs`：ログイン、変更操作、アラート処理の記録

シミュレータは各指標の正常帯の中でランダムウォークし、一定の確率で故障を注入するため、アラートと復旧が自然に発生します。「シミュレータ」をオフにすると、サンプルのロボットは最後の状態を保ち、実機 API のデータソースのみが更新されます。

### コマンド

```bash
npm run dev        # 開発モード
npm run build      # フロントエンドのビルド
npm start          # 本番モード
npm run typecheck  # TypeScript の型チェック
npm run seed -- --reset   # データベースを初期化してサンプルデータを再生成（業務データは削除されます）
```

環境変数：

| 変数 | 既定値 | 説明 |
| --- | --- | --- |
| `PORT` | 3010 | サーバーのポート |
| `ADMIN_USER` | admin | 初回初期化時の管理者アカウント |
| `ADMIN_PASS` | admin123 | 初回初期化時の管理者パスワード |
| `DB_FILE` | data/platform.db | SQLite ファイルのパス |
| `API_TARGET` | http://127.0.0.1:3010 | 開発時の Vite プロキシ先 |

### 補足

- データは `data/platform.db` に保存されます。このフォルダーを削除すると初期状態に戻ります。
- ログイン画面では登録できません。アカウントは管理者が「アカウント管理」で作成し、管理者・運用担当・閲覧のみのいずれかを割り当てます。
- 本番運用ではリバースプロキシの背後に置いて HTTPS を有効化し、既定のパスワードを変更してください。
- 遠隔操作コマンドは未実装です。現バージョンは状態監視とアラート対応に限定しています。

---

[中文](#chinese) · [English](#english) · [日本語](#japanese)
