# -*- coding: utf-8 -*-
"""商品种子目录 — 从空间版 server/src/actions.ts 的 CATALOG 原样移植。

共 35 件；2026-11-16 店主拍板下架的 5 件无锚点商品以 off_sale 状态入库
（GPT Team 母号、GPT Pro 20X、Codex 点数、Perplexity Pro、Plus 12 个月长卡），
在架 30 件。价格/成本（分）与空间版一致，不得改动已有锚点价。
"""

REF_NOTE = "参考价·待核锚点"
REF_CONFIRM_NOTE = "参考价·待核锚点 · 上架前需店主确认货源价"
TIKTOK_REF_NOTE = "参考价·待核锚点 · 零售口径参考：满月号 ¥15–48、千粉号约 ¥70（自研调研）"
DELIST_NOTE = "无锚点已下架，补货源再上（2026-11-16）"

CARD_DESC = "付款确认后自动发放卡密，卡密直接显示在订单页，请妥善保存并及时兑换。"
TIKTOK_DESC = (
"成品号，按单采购：下单时先选好国家/地区规格，付款确认后店主按单采购，把账号资料回填到订单页。"
"发货内容：1 个账号：账号＋密码＋2FA（密钥或取码方式）。质保：只保首登，自发货时起 24 小时内完成首次登录，"
"覆盖发货资料错误导致登不进去；已登录使用过或自行改绑后登不上不在范围内。到手后请第一时间修改密码并换绑自己的 2FA 与绑定信息。"
)


def recharge_desc(includes: str) -> str:
    lb, rb = "【", "】"  # 全角方括号（与空间版四段式标题一致）
    parts = []
    parts.append(lb + "商品包含" + rb + "\n" + includes + "\n")
    parts.append(lb + "发货方式" + rb + "\n"
                 "付款确认后，卡密 / 充值信息即时显示在本店订单页（订单查询 / 我的订单），本店没有外部兑换站，"
                 "查看与确认都在订单页内完成；代充开通型由店主按单开通后把结果回填到同一订单页。"
                 "全程不需要你的账号密码。\n")
    parts.append(lb + "兑换/充值流程" + rb + "\n"
                 "在本店订单页复制卡密 / 充值信息 → 卡密型按订单页指引到对应产品兑换入口粘贴提交校验，"
                 "代充开通型订单显示已发货即已开通 → 回自己账号的订阅 / 用量页校验档位与到期时间，"
                 "全程约 3–5 分钟（不含确认收款与按单采购等待）。\n")
    parts.append(lb + "注意事项" + rb + "\n"
                 "1. 下单前请确认自己的账号可正常登录且状态正常；2. 卡密仅限本人使用，不要转发或公开；"
                 "3. 虚拟商品售出不退换，已开通 / 已兑换的订单不支持退换，确属未到账或发错的凭订单号核实处理。")
    return "\n".join(parts)


# 每项: name, category, description, monogram, price_cents, cost_cents(None=无锚点),
# delivery_mode(card/jit), delivery_type(recharge/card/account), spec_options, admin_note, sort_order, status
CATALOG = [
# ---------- GPT 系列 ----------
dict(name="ChatGPT Plus 代充", category="GPT 系列", monogram="GP", price=14500, cost=12500,
mode="jit", type="recharge", sort=1,
desc=recharge_desc("ChatGPT Plus 会员开通 1 个月 × 1 个账号（开到你备注填写的自有账号，不发新账号）")),
dict(name="ChatGPT Plus 充值卡密", category="GPT 系列", monogram="卡", price=14600, cost=None,
mode="card", type="card", sort=2, note=REF_NOTE,
desc="Plus 充值卡密，在 ChatGPT 官方兑换入口自助兑换到你自己的账号。" + CARD_DESC),
dict(name="GPT Pro 5X 代充", category="GPT 系列", monogram="5X", price=69000, cost=None,
mode="jit", type="recharge", sort=3, note=REF_NOTE,
desc=recharge_desc("GPT Pro 5X 会员开通 × 1 个账号（开到你备注填写的自有账号，不发新账号）")),
dict(name="GPT Pro 20X 代充", category="GPT 系列", monogram="20X", price=110800, cost=None,
mode="jit", type="recharge", sort=4, note=REF_NOTE + " · " + DELIST_NOTE, status="off_sale",
desc=recharge_desc("GPT Pro 20X 会员开通 × 1 个账号（开到你备注填写的自有账号，不发新账号）")),
dict(name="GPT Team 母号代充（2 标准席位）", category="GPT 系列", monogram="TM", price=36000, cost=None,
mode="jit", type="recharge", sort=5, note=REF_NOTE + " · " + DELIST_NOTE, status="off_sale",
desc=recharge_desc("GPT Team 母号开通 × 1，含 2 个标准席位（开到你备注填写的自有账号）")),
dict(name="GPT Team 5X 母号代充", category="GPT 系列", monogram="T5", price=105000, cost=None,
mode="jit", type="recharge", sort=6, note=REF_NOTE,
desc=recharge_desc("GPT Team 5X 母号开通 × 1（开到你备注填写的自有账号）")),
dict(name="GPT Go 充值月卡", category="GPT 系列", monogram="GO", price=5000, cost=None,
mode="card", type="card", sort=7, note=REF_NOTE,
desc="GPT Go 月卡充值卡密。" + CARD_DESC),
dict(name="ChatGPT Plus 12 个月长卡", category="GPT 系列", monogram="年", price=150000, cost=None,
mode="jit", type="card", sort=8, note=REF_NOTE + " · " + DELIST_NOTE, status="off_sale",
desc="Plus 12 个月长卡，按单采购：付款确认后店主采购并把兑换凭证回填到订单页，你在自己的账号上兑换生效。"),
dict(name="Codex 点数额度充值", category="GPT 系列", monogram="CX", price=8500, cost=None,
mode="jit", type="recharge", sort=9, note=REF_NOTE + " · " + DELIST_NOTE, status="off_sale",
desc=recharge_desc("Codex 点数额度 × 1 份（充入你备注填写的自有账号）")),
# ---------- Claude 系列 ----------
dict(name="Claude Pro 直充月卡", category="Claude 系列", monogram="CP", price=16900, cost=15000,
mode="jit", type="recharge", sort=11,
desc=recharge_desc("Claude Pro 会员开通 1 个月 × 1 个账号（开到你备注填写的自有账号，不发新账号）")),
dict(name="Claude Max 5x", category="Claude 系列", monogram="CM", price=82900, cost=76000,
mode="jit", type="recharge", sort=12,
desc=recharge_desc("Claude Max 5x 会员开通 × 1 个账号（高用量档，开到你备注填写的自有账号）")),
dict(name="Claude Pro 成品号", category="Claude 系列", monogram="号", price=19900, cost=None,
mode="jit", type="account", sort=13, note=REF_CONFIRM_NOTE,
desc="Claude Pro 成品号（现成账号），按单采购：付款确认后店主采购并把账号资料回填到订单页。发货内容：1 个账号：账户（邮箱）＋密码＋2FA 密钥（如附带）。质保：只保首登，自发货时起 24 小时内完成首次登录，覆盖账号密码错误、2FA 密钥无效导致登不进去；已登录使用过或自行改绑后登不上不在范围内。到手后请第一时间修改密码并绑定自己的安全设置。"),
# ---------- Muse 系列 ----------
dict(name="Muse 邀请码（自助邀请）", category="Muse 系列", monogram="邀", price=490, cost=None,
mode="card", type="card", sort=15,
note="锚点来源：AI聚合比价空间 Muse 分类（AI价网聚合报价）· 多家在售 ¥0.44–1（¥0.02 引流价不作锚点）",
desc="Muse 邀请码：注册 Muse 时在邀请码栏填写即可完成邀请。付款确认后自动发放，卡密就是邀请码，仅在订单页展示，请妥善保存。"),
dict(name="Muse 邀请助力（代刷邀请 1 次）", category="Muse 系列", monogram="助", price=990, cost=None,
mode="jit", type="recharge", sort=16,
note="锚点来源：AI聚合比价空间 Muse 分类（AI价网聚合报价）· 在售 ¥1–2.9（chejiu.vip ¥1、纳米AI批发 ¥2.9）",
desc="代刷邀请 1 次，按单采购：下单时请在备注里填写你的 Muse 邀请链接，店主按单完成助力后把结果回填到订单页。质保范围：只保额度不到账——助力后你的 Token 额度经核实确实没有增加的，凭订单号补做或退款；邀请界面显示的邀请人数与到账额度不一致、统计延迟不算未到账，不在质保内。"),
dict(name="Muse 成品号·10亿Token（质保首登）", category="Muse 系列", monogram="10亿", price=990, cost=None,
mode="card", type="account", sort=17,
note="锚点来源：AI聚合比价空间 Muse 分类（AI价网聚合报价）· 易购AI ¥2 质保首登、多家 ¥2–4",
desc="Muse 成品号：已注册好、自带 10 亿 Token 额度的账号。发货内容：1 个账号：账号（邮箱）＋密码＋2FA 密钥＋收码链接（共 4 段）。质保：只保首登，自发货时起 24 小时内完成首次登录，覆盖账号密码错误、2FA 密钥无效、收码链接失效导致登不进去，凭订单号换号或退款；超过 24 小时未反馈或已登录使用过不在范围内。付款确认后自动发放账号信息，到手后请第一时间修改密码并绑定自己的安全设置。"),
dict(name="Muse 成品号·280-310亿Token", category="Muse 系列", monogram="280", price=1990, cost=None,
mode="card", type="account", sort=18,
note="锚点来源：AI聚合比价空间 Muse 分类（AI价网聚合报价）· G小铺 ¥7",
desc="Muse 成品号：已注册好、自带 280–310 亿 Token 额度的账号（具体额度以发货账号为准）。发货内容：1 个账号：账号（邮箱）＋密码＋2FA 密钥＋收码链接（共 4 段）。质保：只保首登，自发货时起 24 小时内完成首次登录，覆盖发货资料本身有误导致登不进去；超过 24 小时未反馈或已登录使用过不在范围内。付款确认后自动发放账号信息，到手后请第一时间修改密码并绑定自己的安全设置。"),
dict(name="Muse 100亿Token 助力卡密", category="Muse 系列", monogram="100", price=1990, cost=None,
mode="card", type="card", sort=19,
note="锚点来源：AI聚合比价空间 Muse 分类（AI价网聚合报价）· 16688 两家 ¥7–7.5",
desc="Muse 100 亿 Token 助力卡密：付款确认后自动发放卡密，按卡密说明为你的账号增加 100 亿 Token 额度。卡密仅在订单页展示，请妥善保存。质保范围：只保额度不到账——兑换后额度经核实确实没有增加的，凭订单号处理；界面显示口径差异、统计延迟不算未到账，不在质保内。"),
# ---------- Grok 系列 ----------
dict(name="Grok Plus", category="Grok 系列", monogram="G+", price=7900, cost=6200,
mode="card", type="card", sort=21,
desc="Grok Plus 卡密。" + CARD_DESC),
dict(name="SuperGrok", category="Grok 系列", monogram="SG", price=13500, cost=11500,
mode="jit", type="recharge", sort=22,
desc=recharge_desc("SuperGrok 会员开通 × 1 个账号（开到你备注填写的自有账号，不发新账号）")),
dict(name="Grok Premium", category="Grok 系列", monogram="PR", price=21000, cost=None,
mode="card", type="card", sort=23, note=REF_NOTE,
desc="Grok Premium 卡密。" + CARD_DESC),
dict(name="Grok Ultra", category="Grok 系列", monogram="UL", price=140000, cost=None,
mode="card", type="card", sort=24, note=REF_NOTE,
desc="Grok Ultra 卡密。" + CARD_DESC),
dict(name="Grok·X·Cursor 三合一 Premium 月卡", category="Grok 系列", monogram="3合", price=13000, cost=None,
mode="card", type="card", sort=25, note=REF_NOTE,
desc="Grok / X / Cursor 三合一 Premium 月卡卡密。" + CARD_DESC),
# ---------- Gemini 系列 ----------
dict(name="Gemini Pro 成品号", category="Gemini 系列", monogram="GM", price=1590, cost=660,
mode="card", type="account", sort=31,
desc="付款确认后自动发放账号资料。发货内容：1 个账号：账户（邮箱）＋密码＋2FA 密钥（如附带），在订单页直接可见。质保：只保首登，自发货时起 24 小时内完成首次登录，覆盖发货资料本身有误导致登不进去；已登录使用过或自行改绑后登不上不在范围内。到手后请第一时间修改密码并绑定自己的安全设置。"),
dict(name="Gemini Pro 代充", category="Gemini 系列", monogram="GD", price=3900, cost=None,
mode="jit", type="recharge", sort=32, note=REF_CONFIRM_NOTE,
desc=recharge_desc("Gemini Pro 会员开通 × 1 个账号（开到你备注填写的自有账号，不发新账号）")),
# ---------- TikTok 系列 ----------
dict(name="TikTok 满月白号", category="TikTok 系列", monogram="TK", price=1800, cost=None,
mode="jit", type="account", sort=41, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC,
specs=["日本", "台湾", "韩国", "泰国", "越南", "英国", "德国", "法国", "加拿大", "菲律宾", "新加坡", "马来西亚"]),
dict(name="TikTok 满3个月白号", category="TikTok 系列", monogram="TK", price=1439, cost=None,
mode="jit", type="account", sort=42, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC,
specs=["英国", "德国", "法国", "日本", "韩国", "台湾", "新加坡", "泰国", "越南", "印尼", "菲律宾", "澳大利亚", "土耳其", "阿联酋", "马来西亚"]),
dict(name="TikTok 满年白号", category="TikTok 系列", monogram="TK", price=2113, cost=None,
mode="jit", type="account", sort=43, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC,
specs=["日本", "韩国", "德国", "法国", "意大利", "新加坡", "泰国", "菲律宾", "土耳其", "斯里兰卡", "马来西亚"]),
dict(name="TikTok 带作品下机号", category="TikTok 系列", monogram="TK", price=2761, cost=None,
mode="jit", type="account", sort=44, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC,
specs=["台湾", "德国", "意大利", "日本", "英国", "越南", "马来西亚", "法国", "巴西", "阿联酋", "土耳其"]),
dict(name="TikTok 满月千粉号", category="TikTok 系列", monogram="TK", price=5151, cost=None,
mode="jit", type="account", sort=45, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC,
specs=["中国台湾", "英国", "韩国"]),
dict(name="TikTok 满年老白号千粉", category="TikTok 系列", monogram="TK", price=5881, cost=None,
mode="jit", type="account", sort=46, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC,
specs=["新加坡", "日本", "泰国", "韩国", "马来西亚"]),
dict(name="TikTok 美国满月白号", category="TikTok 系列", monogram="TK", price=2000, cost=None,
mode="jit", type="account", sort=47, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC),
dict(name="TikTok 美国满年老白号千粉", category="TikTok 系列", monogram="TK", price=6064, cost=None,
mode="jit", type="account", sort=48, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC),
dict(name="TikTok 印尼满月白号", category="TikTok 系列", monogram="TK", price=1257, cost=None,
mode="jit", type="account", sort=49, note=TIKTOK_REF_NOTE, desc=TIKTOK_DESC),
# ---------- 开发工具 ----------
dict(name="Cursor Pro 积分月卡", category="开发工具", monogram="CU", price=11900, cost=10100,
mode="card", type="card", sort=51,
desc="付款确认后自动发放积分卡密，在 Cursor 内按官方入口兑换使用。卡密仅在本店订单页展示，请妥善保存。"),
dict(name="Perplexity Pro 自助充值月卡", category="开发工具", monogram="PP", price=9900, cost=None,
mode="jit", type="card", sort=52, note=REF_CONFIRM_NOTE + " · " + DELIST_NOTE, status="off_sale",
desc="Perplexity Pro 月卡，按单采购：付款确认后店主把自助充值凭证回填到订单页，你在自己的账号上完成充值。"),
]

DEFAULT_SETTINGS = {
"shop_name": "斜杠青年账号发卡站",
"announcement": "独立小店，付款后自动发货 / 按单开通。有问题带订单号联系店主。",
"contact": "在订单页留言或按店主在推广帖里留的方式联系",
"pay_method_name": "个人收款码",
}
