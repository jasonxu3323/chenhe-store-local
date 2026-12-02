# CHENHE AUTO · 美区 C 端独立站 + 后台运营工作台

**状态：本地可运行原型（NOT LIVE）** ｜ 版本 v1 ｜ 2026-11-06
项目根：`D:\玮基工作文档\跨境电商-独立站\chenhe-store`

面向美国消费者的汽车用品独立站原型：C 端商城 + 后台运营工作台 + 本地 API + 商品导入适配层 + 店小秘/Agent 对接预留层。
**未购买域名/服务器、未开通收费服务、未发布公网、未绑定真实支付账户。**

---

## 一、怎么跑（零依赖，无需 npm install）

```bash
cd "D:\玮基工作文档\跨境电商-独立站\chenhe-store"
node server/index.js
```

| 入口 | 地址 |
|---|---|
| C 端商城 | http://127.0.0.1:4173/ |
| 后台运营工作台 | http://127.0.0.1:4173/admin |
| 健康检查 | http://127.0.0.1:4173/api/health |

要求 Node ≥ 18（本机实测 v22.22.2）。仅监听 `127.0.0.1`，不对外暴露。
自定义端口：`PORT=4174 node server/index.js`；关闭演示保护：`DEMO_MODE=false`（不建议， checkout/订阅会失去硬开关）。

**测试命令**
```bash
node server/selftest.js     # 9 项函数级验收（跑完自动恢复空数据）
node server/capture.js      # CDP 真实视口截图 + 横向溢出检测
node server/uitest.js       # 13 项浏览器端到端验收（跑完自动恢复空数据）
```
`uitest` 需要服务已启动；`reset-demo` 端点仅在 `DEMO_MODE=true` 时可用。

---

## 二、参考站逆向结论（2026-11-06 实抓）

取证：HTTP 响应头 + 原始 HTML（843,616 B）+ `Shopify.theme` JSON + `sitemap.xml` + 首页/集合页文本抓取。
本机未定位到独立 REA 可执行程序，采用等效静态逆向；结论不依赖登录态。

| 项 | 结论 |
|---|---|
| 平台 | **Shopify**（`_shopify_essential` cookie、`/cdn/shop/files/`） |
| 主题 | **Horizon**（`{"name":"Horizon","schema_name":"Horizon","id":140509347902}`） |
| 前置 / 地区 | Cloudflare / `localization=US`、`cart_currency=USD` |
| 首页 IA | 公告条 + Hero + 8 个大类集合入口（带商品数） |
| 集合页 | 24 商品、筛选/排序、`Sale price / Regular price`、`Add Choose` |
| 后台 | `/admin` → **403，不可见** |

> ⚠️ **边界**：外部逆向只能看到前台与平台指纹，**看不到对方 admin 界面**。本项目后台是依据任务书 + Shopify 标准 admin 的通用职能 + 店小秘类 ERP 的运营模块**自行设计**的，属【推断/设计】，不是对对方后台的观察。
> Shopify admin 的通用职能是 Home / Orders / Products / Customers / Content / Analytics / Marketing / Discounts / Sales channels / Settings / Apps；本项目额外补齐 ERP 侧：库存、采购、渠道同步日志、导入任务、字段映射、Agent 队列、人工审核、权限矩阵与审计日志。
> **合规**：只提炼通用交互与信息架构，未复制对方品牌标识、图片、文案、代码、截图或专有视觉稿。CHENHE AUTO 使用自有字标与原创页面表达。

**与 Codex 首版的关系**：`D:\codex专属工作空间\` 里已有首版骨架，按任务书「不覆盖已有文件」原样保留作视觉参考。本版另起目录，补齐了首版缺失的：搜索/筛选/排序、详情页、非商品页、购物流程框架、导入与人工审核流、服务端 API、审计与权限，并移除了首版虚构的「Free US shipping over $50」与「订阅成功」假反馈。

---

## 三、目录结构

```
chenhe-store/
├── public/                     C 端商城 + 后台 SPA（原生 HTML/CSS/JS，无构建）
│   ├── index.html  admin.html
│   └── assets/  shared.css  store.css  admin.css  store.js  admin.js  chenhe-logo.svg
├── server/
│   ├── index.js                HTTP 服务 / 静态托管 / API 路由 / DEMO 硬开关
│   ├── db.js                  JSON 持久化 + 数据模型 + 审计 + 人工校验
│   ├── selftest.js  capture.js  uitest.js
│   ├── api/  catalog.js  imports.js  operations.js
│   ├── adapters/  field-map.js  dianxiaomi.js  agent.js
│   └── data/  seed.json（初始空状态）  store.json（运行时）
├── docs/                      交付文档 + 机器可读测试结果
├── screenshots/               桌面/移动端验收截图
├── .env.example               环境变量示例（无真实密钥）
└── package.json
```

**分层**：`public/` → `server/index.js` → `server/api/*` → `server/db.js` → `server/adapters/*`。
**许可证**：未使用任何开源模板或第三方前端代码，无外部许可证需登记。品牌字标是基于 `D:\玮基工作文档\00-品牌资产\CHENHE-AUTO` 重绘的 web 版，标注「待品牌方确认」。

---

## 四、关键机制

- **默认自动化流程**：`导入 → 字段映射 → 数据校验 → 保存草稿 → 人工复核 → 人工批准发布`。
- Agent / 店小秘适配层**只读 + 只写草稿**；禁止在无人复核时改价、发布、取消订单、退款、调库存。
- 发布必须存在 `approved` 的人工审核记录；敏感操作全部写审计日志（actor / role / before / after / reason）。
- **C 端硬约束**：无商品显示诚实空状态；不虚构销量、评分、评价、库存、折扣、包邮门槛、配送时效。
- **未连接硬反馈**：结账、订阅、账户、订单查询页面显示 `Demo / Not connected`，服务端返回 451 且**不落盘任何真实个人信息或付款信息**。
- 政策页为**待法务审核模板**，明确标注非法律意见。

---

## 五、快速体验「上架一个商品」

1. 打开后台 → **Imports** → 粘贴 CSV（或下载字段模板，模板只有表头无假商品）：
   ```
   title,sku,category,price,stock
   Approved Cabin Organizer,CH-TEST-001,Storage,24.99,12
   ```
2. 依次点：Upload → Map（确认字段映射）→ Validate（看错误行）→ Save valid rows as drafts → Human review（Approve）→ Publish。
3. 打开商城 **Shop All**，商品卡与详情页即出现；未审核/校验失败的行不会进入前台。
4. 体验完调用 `POST /api/admin/reset-demo` 或重跑 `node server/selftest.js` 恢复空目录。

---

## 六、交付物索引

| 文档 | 内容 |
|---|---|
| `docs/信息架构与数据模型.md` | 逆向结论、页面地图、后台导航图、数据模型、技术选型、阶段边界 |
| `server/docs/数据字段说明.md` | 商品字段契约、校验规则、集合模型、店小秘映射示例 |
| `docs/功能验收清单.md` | 10 条验收标准逐条对照 + 测试结果 |
| `docs/未完成依赖清单.md` | 上线前缺什么、为什么、下一步 |
| `docs/验收截图检测结果.json` | CDP 真实视口 + 横向溢出实测 |
| `docs/端到端UI验收结果.json` | 13 项浏览器端到端结果 |
| `screenshots/*.png` | 桌面 / 移动 / 空状态 / 有商品状态 / 导入向导 / 校验错误 / 审核队列 |
| `.env.example` | 环境变量示例，**不含任何真实密钥** |
