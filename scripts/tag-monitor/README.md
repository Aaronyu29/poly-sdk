# Polymarket Tag Monitor

监控 Polymarket 指定 Tags 下新创建的市场，并发送通知到 FWAlert 和 Telegram。

## 功能特性

- ✅ **启动时间检查** - 只有程序启动后创建的新市场才会触发报警，避免启动时发送历史数据
- ✅ **去重机制** - 已发送的市场不会重复发送
- ✅ **并行通知** - FWAlert 和 Telegram 同时发送，提高效率
- ✅ **可配置 Tags** - 支持监控多个 Tags，配置在 `.env` 文件中
- ✅ **自动获取 Tag 名称** - 如果只配置 Tag ID，会自动从 API 获取名称
- ✅ **无端口占用** - 纯轮询模式，不启动任何 HTTP 服务器，不占用端口

## 文件结构

```
scripts/tag-monitor/
├── .env              # 配置文件（需要自己创建）
├── .env.example      # 配置示例
├── config.ts         # 配置加载模块
├── notifier.ts       # 通知模块（FWAlert + Telegram）
├── monitor.ts        # 主监控脚本
└── README.md         # 本文档
```

## 快速开始

### 1. 配置

复制 `.env.example` 到 `.env` 并修改配置：

```bash
cd scripts/tag-monitor
cp .env.example .env
# 编辑 .env 文件
```

### 2. 运行

```bash
# 从项目根目录运行
npx tsx scripts/tag-monitor/monitor.ts

# 或后台运行
nohup npx tsx scripts/tag-monitor/monitor.ts > tag-monitor.log 2>&1 &
```

## 配置说明

### .env 配置项

```bash
# ========== 代理配置 ==========
# 用于访问 Polymarket API（中国用户需要）
PROXY_URL=http://127.0.0.1:7897

# ========== FWAlert Webhook ==========
# 从 https://fwalert.com 获取
FWALERT_URL=https://fwalert.com/your-webhook-id

# ========== Telegram 配置 ==========
# 通过 @BotFather 创建 Bot 获取 Token
TG_BOT_TOKEN=123456789:ABCdefGHIjklMNOpqrsTUVwxyz
# Chat ID（群组/频道 ID 带 - 前缀）
TG_CHAT_ID=-1001234567890

# ========== 监控配置 ==========
# 轮询间隔（秒），最小 10 秒
POLL_INTERVAL=60

# 监控的 Tags（逗号分隔）
# 格式：tag_id 或 tag_id:name
# 示例：
#   102368                      - 自动从 API 获取名称
#   102368:Pre-Market           - 使用自定义名称
#   102368:Pre-Market,21:Crypto - 多个 Tags
MONITOR_TAG_IDS=102368:Pre-Market

# 每个 Tag 获取的事件数量
EVENTS_LIMIT=10
```

### 常用 Tag IDs

| Tag ID | 名称 | 说明 |
|--------|------|------|
| 102368 | Pre-Market | 预市场/代币上市前预测 |
| 21 | Crypto | 加密货币 |
| 102919 | Fogo | Fogo 项目 |

## FWAlert 邮件配置

在 FWAlert 后台配置邮件模板：

### 邮件标题模板

```
🆕 New Polymarket Event: {{event.title}}
```

### 邮件正文模板（HTML）

```html
<h2>New Event on Polymarket</h2>

<p><strong>Event:</strong> {{event.title}}</p>
<p><strong>Tag:</strong> {{tag.name}}</p>
<p><strong>Created:</strong> {{event.createdAt}}</p>
<p><strong>End Date:</strong> {{event.endDate}}</p>
<p><strong>Volume:</strong> ${{event.volume}}</p>
<p><strong>Markets:</strong> {{event.marketsCount}}</p>

{{#if firstMarket}}
<h3>First Market</h3>
<p><strong>Question:</strong> {{firstMarket.question}}</p>
<p><strong>Condition ID:</strong> {{firstMarket.conditionId}}</p>
{{/if}}

<p><a href="{{url}}">View on Polymarket</a></p>
```

### 可用模板变量

| 变量 | 说明 |
|------|------|
| `{{type}}` | 固定为 "polymarket_new_event" |
| `{{tag.id}}` | Tag ID |
| `{{tag.name}}` | Tag 名称 |
| `{{event.id}}` | Event ID |
| `{{event.title}}` | Event 标题 |
| `{{event.slug}}` | Event slug |
| `{{event.description}}` | Event 描述（截断至 500 字符） |
| `{{event.createdAt}}` | 创建时间 |
| `{{event.endDate}}` | 结束时间 |
| `{{event.volume}}` | 交易量 |
| `{{event.liquidity}}` | 流动性 |
| `{{event.category}}` | 分类 |
| `{{event.marketsCount}}` | 市场数量 |
| `{{firstMarket.question}}` | 第一个市场问题 |
| `{{firstMarket.conditionId}}` | 第一个市场 Condition ID |
| `{{firstMarket.slug}}` | 第一场 slug |
| `{{url}}` | Polymarket 链接 |
| `{{timestamp}}` | 通知发送时间 |

## Telegram 消息格式

```
🆕 New Polymarket Event

📌 Fogo FDV above ___ one day after launch?

🏷️ Tag: Pre-Market
📅 Created: 2026/1/11 20:00:00
⏰ End Date: 2026/1/15 08:00:00
💰 Volume: $1,234,567
📊 Markets: 6
  •  above $300M? (YES: 85%)
  • Fogo FDV above $700M? (YES: 27%)
  • Fogo FDV above $1B? (YES: 8%)
  ... and 3 more

🔗 View on Polymarket
```

## API 说明

### 获取 Tag 下的 Events

```bash
GET https://gamma-api.polymarket.com/events?limit=10&active=true&closed=false&tag_id=102368&order=createdAt&ascending=false
```

### 获取 Event 的 Tags

```bash
GET https://gamma-api.polymarket.com/events/{eventId}/tags
```

### 获取 Tag 信息

```bash
GET https://gamma-api.polymarket.com/tags/{tagId}
```

## 与 Python 监控程序共存

本监控程序**不占用任何端口**，采用纯轮询模式：

- 定时调用 Polymarket Gamma API 获取最新 Events
- 通过 HTTP POST 发送通知到 FWAlert 和 Telegram
- 不启动任何 HTTP 服务器

因此可以与 `tg-notify` 的 Python 监控程序同时运行，互不干扰。

## 运行示例

```
════════════════════════════════════════════════════════════
  🔍 Polymarket Tag Monitor
════════════════════════════════════════════════════════════

✓ Proxy configured: http://127.0.0.1:7897

✓ Startup time: 2026/1/11 20:53:49
  (Only events created after this time will trigger alerts)

📋 Monitoring tags:
   ✓ Tag 102368: Pre-Market

📢 Notification channels:
   ✓ FWAlert: https://fwalert.com/56624e77-cbfa-4ea4-b0c9-7ae9bc...
   ✓ Telegram: Chat -1003504221681

⏱️  Poll interval: 60 seconds
════════════════════════════════════════════════════════════

🚀 Starting monitor loop...

[20:54:49] Checking for new events...

🆕 New event detected: "Will Tread launch a token by ___?"
   Tag: Pre-Market (102368)
   Created: 2026/1/11 20:54:00
   Markets: 3
✓ FWAlert: Sent notification for "Will Tread launch a token by ___?"
✓ Telegram: Sent notification for "Will Tread launch a token by ___?"

📊 Cycle complete: 1 new event(s) notified
```

## 故障排除

### 1. 无法连接 API

检查代理配置是否正确：

```bash
curl -x http://127.0.0.1:7897 https://gamma-api.polymarket.com/tags/102368
```

### 2. Telegram 发送失败

- 确认 Bot Token 正确
- 确认 Bot 已被添加到目标群组/频道
- 确认 Chat ID 正确（群组 ID 带 `-` 前缀）

### 3. FWAlert 发送失败

- 确认 Webhook URL 正确
- 在 FWAlert 后台检查 Webhook 是否启用

## License

MIT
