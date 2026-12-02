# 发卡站本地版 — 闭环测试日志（TEST-LOG）

- 时间：2026-11-17（本机实测）
- 方式：服务以测试配置启动（`FAKAZHAN_PORT=18079 FAKAZHAN_DATA_DIR=/tmp/fztest python3 server.py`），
  全部请求打在**测试库**上；交付 zip 内的 data 为空，首次启动自动建库+种子目录。
- 结论：四步必测项全部通过；附带验证（JIT 回填、驳回）亦通过。

## 步骤结论

1. **首页与商品 API** ✅ `getStorefront` 返回店铺名「斜杠青年账号发卡站」、在架 **30 件**，
   7 个系列分布 GPT 5 / Claude 3 / Muse 5 / Grok 5 / Gemini 2 / TikTok 9 / 开发工具 1
   （另 5 件无锚点商品在种子目录中保持 off_sale，不出现在店面）。
2. **卡密闭环** ✅ 游客下单（订单 SKMWKKEVW4QE4V，金额 14600 分，应付 14612 分，尾数 12
   = ((1×7)%90)+5，与空间版规则一致）→ 买家「我已付款」只转 confirming 且不发货 →
   管理员导入 2 条测试卡密、点确认收款 → 订单 delivered，交付内容 = `TEST-CARD-AAAA-0001`，
   库存 2→1、已售 0→1。
3. **查单** ✅ 仅邮箱列表含订单号、状态、掩码内容 `TE••••••••••••••`；订单号+邮箱精确查
   返回完整卡密；错邮箱返回 `{"order": null}`。
4. **后台门禁** ✅ 未设口令时 adminStatus `claimed:false`、登录失败、无令牌调后台 400；
   claim 设口令成功且不可重复设置；错误口令被拒；正确口令登录成功（登录会轮换令牌，
   旧令牌失效，属预期行为）。
5. **附带验证** ✅ JIT 商品：确认收款后转 paid 待发货 → 回填交付内容后 delivered；
   驳回路径：confirming → 驳回 → 回到 pending 且付款说明清空。

## 原始输出（节选关键行，完整脚本为 /tmp 同名测试脚本，运行时输出）

```text

### 0) 启动状态
GET / -> HTTP 200

### 1) 首页与商品 API：应 30 件在架、7 个系列
shopName: 斜杠青年账号发卡站
on-sale products: 30
by category: {'GPT 系列': 5, 'Claude 系列': 3, 'Muse 系列': 5, 'Grok 系列': 5, 'Gemini 系列': 2, 'TikTok 系列': 9, '开发工具': 1}
sample card product: 2 ChatGPT Plus 充值卡密 14600

### 2a) 未设口令前：后台不可进（adminLogin 应 ok=false/claimed=false；带任意令牌调后台应 400）
adminStatus: {"claimed": false}
adminLogin(未 claim): {"ok": false, "claimed": false, "token": null}
adminDashboard(无令牌): HTTP 400 {"error": "店主登录已失效，请重新登录"}
### 2b) 首次设置店主口令 -> 拿到令牌；错误口令登录被拒；正确口令可登录
{"ok": true, "token": "2ab4459ee06d0ea88d88772ecbeb62357cab60c4978adbed"}
TOKEN acquired: 2ab4459e...
claimAdmin again (should fail): {"error": "店主口令已经设置过了，请直接登录"}
adminLogin wrong passcode: {"ok": false, "claimed": true, "token": null}
adminLogin correct: {"ok": true, "claimed": true, "token": "e3f4a46006297bde79cb1b246de5aac0ad16dd74e0c32c71"}
TOKEN refreshed after login: e3f4a460... (登录会轮换令牌，claim 时的旧令牌随之失效——预期行为)

### 2c) 管理员导入 2 条测试卡密到卡密商品
{"added": 2}
stock after import: 2

### 3a) 游客下单 1 件该卡密商品（邮箱 buyer@test.com）
{"order": {"id": 1, "orderNo": "SKMWKKEVW4QE4V", "contactEmail": "buyer@test.com", "productId": 2, "productName": "ChatGPT Plus 充值卡密", "spec": "", "unitPriceCents": 14600, "qty": 1, "amountCents": 14600, "payableCents": 14612, "status": "pending", "deliveryMode": "card", "deliveryContent": null, "buyerNote": "测试订单", "payClaim": "", "payMethod": "", "createdAt": "2026-11-17T10:44:15.220000Z", "paidAt": null}}
orderNo=SKMWKKEVW4QE4V amount=14600 payable=14612 (tail=12)

### 3b) 买家点「我已付款」-> 待确认（不应发货）
status: confirming | deliveryContent: None

### 3c) 管理员确认收款 -> 应自动发货，交付内容=第一条卡密，库存 2->1
status: delivered | deliveryContent: TEST-CARD-AAAA-0001 | payMethod: 个人收款码
stock after settle: 1 | sold: 1

### 4a) 仅邮箱查列表：应含该订单号 + 掩码交付内容（TE 开头打码）
orderNo: SKMWKKEVW4QE4V | status: delivered | amount: 14600
deliveryMasked: TE••••••••••••••

### 4b) 订单号+邮箱精确查：应返回完整交付内容；错邮箱应查不到
status: delivered | deliveryContent: TEST-CARD-AAAA-0001
wrong email lookup: {"order": null}
### 5) 附带验证：JIT 商品下单->已付款->确认后转 paid 待发货->回填后 delivered；驳回路径
after confirm (jit): paid
after fulfill: delivered | delivery: 已开通至 jit@test.com（测试回填）
after reject: pending | payClaim cleared: True

ALL STEPS DONE
```
