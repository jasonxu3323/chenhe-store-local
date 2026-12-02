# -*- coding: utf-8 -*-
"""斜杠青年账号发卡站 — 本地版服务（Python 3 标准库，零 pip 依赖）。

从 Muse 空间版移植：space-sdk 动作层 -> 本地 REST API（POST /api/<action>，
JSON 进出）；平台数据库 -> 本地 SQLite（data/shop.db）；平台 blob -> 本地文件
（data/uploads/pay-qr.<ext>）。业务规则与空间版一致：
  - 金额一律整数分；下单生成 payable = amount + 尾数((order_id*7)%90+5) 分
  - 买家点「我已付款」只转待确认（confirming），店主后台确认收款才结算
  - 结算时卡密类从库存自动扣卡发货；JIT 类转 paid 等店主回填交付内容
  - 查单：订单号+邮箱精确查给完整内容；仅邮箱查列表给订单号与掩码内容（16688 式）
  - 管理员口令不预置：首次进入后台 claim 设置，之后凭口令换 token

启动：python3 server.py（或双击 start-windows.bat / start-mac-linux.sh）
端口：config.json server.port，默认 8079。可用环境变量 FAKAZHAN_PORT /
FAKAZHAN_DATA_DIR 覆盖（仅测试用，日常勿设）。
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import sys
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from catalog import CATALOG, DEFAULT_SETTINGS  # noqa: E402

# ---------------------------------------------------------------- config
def load_config():
    cfg = {"server": {"host": "0.0.0.0", "port": 8079},
           "payment": {"provider": "manual", "gateway": "", "pid": "", "secret": ""}}
    path = os.path.join(BASE_DIR, "config.json")
    try:
        with open(path, encoding="utf-8") as f:
            raw = json.load(f)
        for section in ("server", "payment"):
            if isinstance(raw.get(section), dict):
                cfg[section].update({k: v for k, v in raw[section].items()
                                     if not k.startswith("_")})
    except FileNotFoundError:
        pass
    except Exception as e:  # 配置写错时不让服务起不来，打印警告用默认值
        print(f"[warn] config.json 解析失败，用默认配置：{e}", file=sys.stderr)
    return cfg

CONFIG = load_config()
HOST = os.environ.get("FAKAZHAN_HOST", CONFIG["server"]["host"])
PORT = int(os.environ.get("FAKAZHAN_PORT", CONFIG["server"]["port"]))
DATA_DIR = os.environ.get("FAKAZHAN_DATA_DIR", os.path.join(BASE_DIR, "data"))
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
DB_PATH = os.path.join(DATA_DIR, "shop.db")
STATIC_DIR = os.path.join(BASE_DIR, "static")

# ---------------------------------------------------------------- payment gateway slot
def verify_payment(payload: dict) -> bool:
    """支付网关回调验签的预留接口位。

    当前 provider=manual（人工确认模式），不接任何真实网关，本函数不被调用，
    恒返回 False。将来接入易支付/当面付时：把 config.json 的 payment.provider
    改为网关名、填好 gateway/pid/secret，在这里按网关规则验签并返回 True/False，
    再新增一个 /api/payNotify 路由调用本函数 + settle_order 完成自动结算。
    """
    provider = (CONFIG.get("payment") or {}).get("provider", "manual")
    if provider == "manual":
        return False
    # TODO(接网关时实现): 按 provider 的签名规则验签 payload。
    return False

# ---------------------------------------------------------------- db
_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  monogram TEXT NOT NULL DEFAULT '数', price_cents INTEGER NOT NULL,
  cost_cents INTEGER, delivery_mode TEXT NOT NULL DEFAULT 'jit',
  delivery_type TEXT NOT NULL DEFAULT 'recharge', admin_note TEXT NOT NULL DEFAULT '',
  spec_options TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'on_sale',
  sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cards(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL, secret TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unused', order_id INTEGER,
  created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS buyers(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL, session_token TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE, buyer_id INTEGER, contact_email TEXT NOT NULL,
  product_id INTEGER NOT NULL, product_name TEXT NOT NULL, spec TEXT NOT NULL DEFAULT '',
  unit_price_cents INTEGER NOT NULL, qty INTEGER NOT NULL DEFAULT 1,
  amount_cents INTEGER NOT NULL, payable_cents INTEGER,
  status TEXT NOT NULL DEFAULT 'pending', delivery_mode TEXT NOT NULL DEFAULT 'jit',
  delivery_content TEXT, buyer_note TEXT NOT NULL DEFAULT '',
  pay_claim TEXT NOT NULL DEFAULT '', pay_method TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, paid_at INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
"""

def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def now_ms():
    return int(time.time() * 1000)

def iso(ms):
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat().replace("+00:00", "Z")

def init_db():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    conn = db()
    try:
        conn.executescript(SCHEMA)
        count = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
        if count == 0:
            for p in CATALOG:
                conn.execute(
                    "INSERT INTO products(name,category,description,monogram,price_cents,"
                    "cost_cents,delivery_mode,delivery_type,admin_note,spec_options,status,"
                    "sort_order,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (p["name"], p["category"], p.get("desc", ""), p["monogram"], p["price"],
                     p.get("cost"), p["mode"], p["type"], p.get("note", ""),
                     "\n".join(p.get("specs", [])), p.get("status", "on_sale"),
                     p["sort"], now_ms()))
            for k, v in DEFAULT_SETTINGS.items():
                conn.execute("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)", (k, v))
        conn.commit()
    finally:
        conn.close()

# ---------------------------------------------------------------- helpers
def get_setting(conn, key, fallback=""):
    row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else fallback

def set_setting(conn, key, value):
    conn.execute("INSERT INTO settings(key,value) VALUES(?,?) "
                 "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))

def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000)
    return f"pbkdf2${salt}${dk.hex()}"

def check_password(password: str, stored: str) -> bool:
    # 空间版口令是明文存 settings；本地版 claim 时同样直接比对（单机单人使用，
    # 口令不出本机）。买家密码走 PBKDF2（见 hash_password）。
    return hmac.compare_digest(password, stored)

def check_pbkdf2(password: str, stored: str) -> bool:
    try:
        _, salt, hexhash = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000)
        return hmac.compare_digest(dk.hex(), hexhash)
    except Exception:
        return False

def make_token() -> str:
    return secrets.token_hex(24)

_B36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

def base36(n: int) -> str:
    if n == 0:
        return "0"
    out = ""
    while n:
        n, r = divmod(n, 36)
        out = _B36[r] + out
    return out

def make_order_no() -> str:
    rand = "".join(secrets.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") for _ in range(4))
    return f"SK{base36(now_ms())}{rand}"

def parse_specs(raw: str):
    return [s.strip() for s in (raw or "").split("\n") if s.strip()]

def mask_delivery(content):
    if not content:
        return None
    out = []
    for line in content.split("\n"):
        if line == "":
            out.append(line)
        elif len(line) <= 2:
            out.append("••")
        else:
            out.append(line[:2] + "•" * min(len(line) - 2, 14))
    return "\n".join(out)

class ApiError(Exception):
    pass

def product_stats(conn, product_id):
    stock = conn.execute(
        "SELECT COUNT(*) FROM cards WHERE product_id=? AND status='unused'",
        (product_id,)).fetchone()[0]
    row = conn.execute(
        "SELECT COALESCE(SUM(qty),0) FROM orders WHERE product_id=? AND status IN ('paid','delivered')",
        (product_id,)).fetchone()
    return stock, row[0]

def product_out(conn, row, admin=False):
    stock, sold = product_stats(conn, row["id"])
    out = {
        "id": row["id"], "name": row["name"], "category": row["category"],
        "description": row["description"], "monogram": row["monogram"],
        "priceCents": row["price_cents"], "deliveryMode": row["delivery_mode"],
        "deliveryType": row["delivery_type"], "specOptions": parse_specs(row["spec_options"]),
        "status": row["status"], "stock": stock, "sold": sold,
    }
    if admin:
        out["costCents"] = row["cost_cents"]
        out["sortOrder"] = row["sort_order"]
        out["adminNote"] = row["admin_note"]
    return out

def order_out(row):
    return {
        "id": row["id"], "orderNo": row["order_no"], "contactEmail": row["contact_email"],
        "productId": row["product_id"], "productName": row["product_name"], "spec": row["spec"],
        "unitPriceCents": row["unit_price_cents"], "qty": row["qty"],
        "amountCents": row["amount_cents"], "payableCents": row["payable_cents"],
        "status": row["status"], "deliveryMode": row["delivery_mode"],
        "deliveryContent": row["delivery_content"], "buyerNote": row["buyer_note"],
        "payClaim": row["pay_claim"], "payMethod": row["pay_method"],
        "createdAt": iso(row["created_at"]), "paidAt": iso(row["paid_at"]),
    }

def qr_url(conn):
    key = get_setting(conn, "pay_qr_file", "")
    if key and os.path.exists(os.path.join(UPLOAD_DIR, key)):
        return f"/uploads/{key}"
    return None

def settle_order(conn, order, pay_method):
    """结算：卡密类库存足够则自动发货，否则转 paid 待 JIT 履约。与空间版一致。"""
    status, delivery = "paid", None
    if order["delivery_mode"] == "card":
        cards = conn.execute(
            "SELECT * FROM cards WHERE product_id=? AND status='unused' ORDER BY id ASC",
            (order["product_id"],)).fetchall()
        if len(cards) >= order["qty"]:
            picked = cards[:order["qty"]]
            for c in picked:
                conn.execute("UPDATE cards SET status='used', order_id=? WHERE id=?",
                             (order["id"], c["id"]))
            delivery = "\n".join(c["secret"] for c in picked)
            status = "delivered"
    conn.execute(
        "UPDATE orders SET status=?, delivery_content=?, pay_method=?, paid_at=? WHERE id=?",
        (status, delivery, pay_method, now_ms(), order["id"]))
    return conn.execute("SELECT * FROM orders WHERE id=?", (order["id"],)).fetchone()

# ---------------------------------------------------------------- admin auth
def get_admin_passcode(conn):
    v = get_setting(conn, "admin_passcode", "")
    return v if v else None

def require_admin(conn, args):
    token = args.get("_adminToken") or ""
    stored_token = get_setting(conn, "admin_token", "")
    if not stored_token or not token or not hmac.compare_digest(token, stored_token):
        raise ApiError("店主登录已失效，请重新登录")

# ---------------------------------------------------------------- actions
def a_seed_catalog(conn, args):
    n = conn.execute("SELECT COUNT(*) FROM products WHERE status='on_sale'").fetchone()[0]
    return {"seeded": False, "productCount": n}

def a_get_storefront(conn, args):
    rows = conn.execute(
        "SELECT * FROM products WHERE status='on_sale' ORDER BY sort_order ASC, id ASC").fetchall()
    return {
        "shopName": get_setting(conn, "shop_name", "斜杠青年账号发卡站"),
        "announcement": get_setting(conn, "announcement", ""),
        "contact": get_setting(conn, "contact", ""),
        "payMethodName": get_setting(conn, "pay_method_name", "个人收款码"),
        "payQrUrl": qr_url(conn),
        "products": [product_out(conn, r) for r in rows],
    }

def _valid_email(email):
    return isinstance(email, str) and "@" in email and "." in email.split("@")[-1] and len(email) <= 120

def a_register_buyer(conn, args):
    email = (args.get("email") or "").strip().lower()
    password = args.get("password") or ""
    nickname = (args.get("nickname") or "").strip()[:30]
    if not _valid_email(email):
        raise ApiError("邮箱格式不正确")
    if not (6 <= len(password) <= 64):
        raise ApiError("密码需 6–64 位")
    if conn.execute("SELECT id FROM buyers WHERE email=?", (email,)).fetchone():
        return {"ok": False, "buyerId": None, "nickname": "", "token": None,
                "error": "这个邮箱已经注册过，直接登录即可"}
    token = make_token()
    cur = conn.execute(
        "INSERT INTO buyers(email,nickname,password_hash,session_token,created_at) VALUES(?,?,?,?,?)",
        (email, nickname, hash_password(password), token, now_ms()))
    return {"ok": True, "buyerId": cur.lastrowid, "nickname": nickname, "token": token, "error": None}

def a_login_buyer(conn, args):
    email = (args.get("email") or "").strip().lower()
    password = args.get("password") or ""
    buyer = conn.execute("SELECT * FROM buyers WHERE email=?", (email,)).fetchone()
    if not buyer:
        return {"ok": False, "buyerId": None, "nickname": "", "token": None,
                "error": "没有找到这个邮箱的账号，先注册一个"}
    if not check_pbkdf2(password, buyer["password_hash"]):
        return {"ok": False, "buyerId": None, "nickname": "", "token": None, "error": "密码不正确"}
    token = make_token()
    conn.execute("UPDATE buyers SET session_token=? WHERE id=?", (token, buyer["id"]))
    return {"ok": True, "buyerId": buyer["id"], "nickname": buyer["nickname"], "token": token, "error": None}

def a_create_order(conn, args):
    product_id = args.get("productId")
    qty = args.get("qty") or 1
    email = (args.get("contactEmail") or "").strip().lower()
    note = (args.get("buyerNote") or "").strip()[:500]
    spec = (args.get("spec") or "").strip()[:60]
    if not isinstance(product_id, int) or product_id <= 0:
        raise ApiError("商品参数不正确")
    if not isinstance(qty, int) or not (1 <= qty <= 10):
        raise ApiError("数量需在 1–10 之间")
    if not _valid_email(email):
        raise ApiError("请填写正确的联系邮箱")
    product = conn.execute("SELECT * FROM products WHERE id=?", (product_id,)).fetchone()
    if not product or product["status"] != "on_sale":
        raise ApiError("商品不存在或已下架")
    options = parse_specs(product["spec_options"])
    if options and spec not in options:
        raise ApiError("请选择规格（国家/地区）")
    buyer_id = None
    token = args.get("_buyerToken")
    if token:
        b = conn.execute("SELECT id FROM buyers WHERE session_token=?", (token,)).fetchone()
        if b:
            buyer_id = b["id"]
    order_no = make_order_no()
    cur = conn.execute(
        "INSERT INTO orders(order_no,buyer_id,contact_email,product_id,product_name,spec,"
        "unit_price_cents,qty,amount_cents,status,delivery_mode,buyer_note,created_at) "
        "VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?,?)",
        (order_no, buyer_id, email, product["id"], product["name"],
         spec if options else "", product["price_cents"], qty,
         product["price_cents"] * qty, product["delivery_mode"], note, now_ms()))
    oid = cur.lastrowid
    tail = ((oid * 7) % 90) + 5
    conn.execute("UPDATE orders SET payable_cents=? WHERE id=?",
                 (product["price_cents"] * qty + tail, oid))
    return {"order": order_out(conn.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone())}

def _get_order_by_no(conn, order_no):
    return conn.execute("SELECT * FROM orders WHERE order_no=?",
                        ((order_no or "").strip(),)).fetchone()

def a_claim_paid(conn, args):
    order = _get_order_by_no(conn, args.get("orderNo"))
    if not order:
        raise ApiError("订单不存在")
    if order["contact_email"] != (args.get("email") or "").strip().lower():
        raise ApiError("邮箱与订单不匹配")
    if order["status"] == "confirming":
        return {"order": order_out(order)}
    if order["status"] != "pending":
        raise ApiError("这个订单当前状态不能提交付款")
    conn.execute("UPDATE orders SET status='confirming', pay_claim=? WHERE id=?",
                 ((args.get("payClaim") or "").strip()[:200], order["id"]))
    return {"order": order_out(_get_order_by_no(conn, order["order_no"]))}

def a_lookup_order(conn, args):
    order = _get_order_by_no(conn, args.get("orderNo"))
    if not order:
        return {"order": None}
    if order["contact_email"] != (args.get("email") or "").strip().lower():
        return {"order": None}
    return {"order": order_out(order)}

def a_lookup_orders_by_email(conn, args):
    email = (args.get("email") or "").strip().lower()
    rows = conn.execute(
        "SELECT * FROM orders WHERE contact_email=? ORDER BY id DESC LIMIT 50", (email,)).fetchall()
    return {"orders": [{
        "id": r["id"], "orderNo": r["order_no"], "productName": r["product_name"],
        "spec": r["spec"], "qty": r["qty"], "amountCents": r["amount_cents"],
        "status": r["status"], "deliveryMasked": mask_delivery(r["delivery_content"]),
        "createdAt": iso(r["created_at"]),
    } for r in rows]}

def a_get_buyer_orders(conn, args):
    token = args.get("token") or ""
    buyer = conn.execute("SELECT * FROM buyers WHERE session_token=?", (token,)).fetchone()
    if not buyer:
        raise ApiError("登录已失效，请重新登录")
    rows = conn.execute(
        "SELECT * FROM orders WHERE buyer_id=? ORDER BY id DESC LIMIT 100", (buyer["id"],)).fetchall()
    return {"orders": [order_out(r) for r in rows]}

def a_admin_status(conn, args):
    return {"claimed": get_admin_passcode(conn) is not None}

def a_claim_admin(conn, args):
    if get_admin_passcode(conn):
        raise ApiError("店主口令已经设置过了，请直接登录")
    pw = args.get("passcode") or ""
    if not (6 <= len(pw) <= 64):
        raise ApiError("口令需 6–64 位")
    set_setting(conn, "admin_passcode", pw)
    token = make_token()
    set_setting(conn, "admin_token", token)
    return {"ok": True, "token": token}

def a_admin_login(conn, args):
    stored = get_admin_passcode(conn)
    if not stored:
        return {"ok": False, "claimed": False, "token": None}
    if not check_password(args.get("passcode") or "", stored):
        return {"ok": False, "claimed": True, "token": None}
    token = make_token()
    set_setting(conn, "admin_token", token)
    return {"ok": True, "claimed": True, "token": token}

def a_admin_dashboard(conn, args):
    require_admin(conn, args)
    orders = conn.execute("SELECT * FROM orders").fetchall()
    products = conn.execute("SELECT * FROM products").fetchall()
    cost = {p["id"]: (p["cost_cents"] or 0) for p in products}
    revenue = margin = 0
    for o in orders:
        if o["status"] in ("paid", "delivered"):
            revenue += o["amount_cents"]
            margin += o["amount_cents"] - cost.get(o["product_id"], 0) * o["qty"]
    return {
        "revenueCents": revenue, "marginCents": margin, "orderCount": len(orders),
        "pendingCount": sum(1 for o in orders if o["status"] == "pending"),
        "confirmingCount": sum(1 for o in orders if o["status"] == "confirming"),
        "awaitingFulfillCount": sum(1 for o in orders if o["status"] == "paid"),
        "deliveredCount": sum(1 for o in orders if o["status"] == "delivered"),
        "productCount": len(products),
        "unusedCardCount": conn.execute(
            "SELECT COUNT(*) FROM cards WHERE status='unused'").fetchone()[0],
        "buyerCount": conn.execute("SELECT COUNT(*) FROM buyers").fetchone()[0],
    }

def a_admin_list_products(conn, args):
    require_admin(conn, args)
    rows = conn.execute("SELECT * FROM products ORDER BY sort_order ASC, id ASC").fetchall()
    return {"products": [product_out(conn, r, admin=True) for r in rows]}

def a_admin_upsert_product(conn, args):
    require_admin(conn, args)
    pid = args.get("id")
    name = (args.get("name") or "").strip()
    category = (args.get("category") or "").strip()
    if not name or not category:
        raise ApiError("商品名和分类必填")
    price_yuan = args.get("priceYuan")
    if not isinstance(price_yuan, (int, float)) or price_yuan <= 0:
        raise ApiError("价格不正确")
    cost_yuan = args.get("costYuan")
    values = (
        name, category, (args.get("description") or "").strip()[:1000],
        (args.get("monogram") or "数").strip()[:3], int(round(price_yuan * 100)),
        None if cost_yuan is None else int(round(cost_yuan * 100)),
        args.get("deliveryMode") if args.get("deliveryMode") in ("card", "jit") else "jit",
        args.get("deliveryType") if args.get("deliveryType") in ("recharge", "card", "account") else "recharge",
        (args.get("adminNote") or "").strip()[:300],
        "\n".join(parse_specs(args.get("specOptionsText") or "")),
        args.get("status") if args.get("status") in ("on_sale", "off_sale") else "on_sale",
        max(0, min(999, int(args.get("sortOrder") or 0))),
    )
    if pid:
        conn.execute(
            "UPDATE products SET name=?,category=?,description=?,monogram=?,price_cents=?,"
            "cost_cents=?,delivery_mode=?,delivery_type=?,admin_note=?,spec_options=?,status=?,"
            "sort_order=? WHERE id=?", values + (pid,))
        return {"id": pid}
    cur = conn.execute(
        "INSERT INTO products(name,category,description,monogram,price_cents,cost_cents,"
        "delivery_mode,delivery_type,admin_note,spec_options,status,sort_order,created_at) "
        "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", values + (now_ms(),))
    return {"id": cur.lastrowid}

def a_admin_add_cards(conn, args):
    require_admin(conn, args)
    pid = args.get("productId")
    if not conn.execute("SELECT id FROM products WHERE id=?", (pid,)).fetchone():
        raise ApiError("商品不存在")
    lines = [s.strip() for s in (args.get("secretsText") or "").split("\n") if s.strip()]
    if not lines:
        raise ApiError("没有可导入的卡密")
    if len(lines) > 2000:
        raise ApiError("一次最多导入 2000 条")
    for s in lines:
        conn.execute("INSERT INTO cards(product_id,secret,created_at) VALUES(?,?,?)",
                     (pid, s, now_ms()))
    return {"added": len(lines)}

def a_admin_list_orders(conn, args):
    require_admin(conn, args)
    limit = args.get("limit") or 100
    limit = max(1, min(200, int(limit)))
    status = args.get("status") or ""
    if status:
        rows = conn.execute("SELECT * FROM orders WHERE status=? ORDER BY id DESC LIMIT ?",
                            (status, limit)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM orders ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return {"orders": [order_out(r) for r in rows]}

def a_admin_fulfill_order(conn, args):
    require_admin(conn, args)
    order = conn.execute("SELECT * FROM orders WHERE id=?", (args.get("orderId"),)).fetchone()
    if not order:
        raise ApiError("订单不存在")
    if order["status"] != "paid":
        raise ApiError("只有已付款待发货的订单可以履约")
    content = (args.get("deliveryContent") or "").strip()
    if not content:
        raise ApiError("交付内容不能为空")
    conn.execute("UPDATE orders SET status='delivered', delivery_content=? WHERE id=?",
                 (content[:2000], order["id"]))
    return {"ok": True}

def a_admin_confirm_payment(conn, args):
    require_admin(conn, args)
    order = conn.execute("SELECT * FROM orders WHERE id=?", (args.get("orderId"),)).fetchone()
    if not order:
        raise ApiError("订单不存在")
    if order["status"] != "confirming":
        raise ApiError("只有待确认的订单可以确认收款")
    method = get_setting(conn, "pay_method_name", "个人收款码")
    return {"order": order_out(settle_order(conn, order, method))}

def a_admin_reject_payment(conn, args):
    require_admin(conn, args)
    order = conn.execute("SELECT * FROM orders WHERE id=?", (args.get("orderId"),)).fetchone()
    if not order:
        raise ApiError("订单不存在")
    if order["status"] != "confirming":
        raise ApiError("只有待确认的订单可以驳回")
    conn.execute("UPDATE orders SET status='pending', pay_claim='' WHERE id=?", (order["id"],))
    return {"ok": True}

def a_admin_set_order_status(conn, args):
    require_admin(conn, args)
    status = args.get("status")
    if status not in ("cancelled", "refunded"):
        raise ApiError("状态不正确")
    order = conn.execute("SELECT * FROM orders WHERE id=?", (args.get("orderId"),)).fetchone()
    if not order:
        raise ApiError("订单不存在")
    if order["status"] == "delivered" and order["delivery_mode"] == "card":
        conn.execute("UPDATE cards SET status='unused', order_id=NULL WHERE order_id=?",
                     (order["id"],))
    conn.execute("UPDATE orders SET status=? WHERE id=?", (status, order["id"]))
    return {"ok": True}

def a_admin_get_settings(conn, args):
    require_admin(conn, args)
    return {
        "shopName": get_setting(conn, "shop_name", ""),
        "announcement": get_setting(conn, "announcement", ""),
        "contact": get_setting(conn, "contact", ""),
        "payMethodName": get_setting(conn, "pay_method_name", "个人收款码"),
        "payQrUrl": qr_url(conn),
        "paymentProvider": (CONFIG.get("payment") or {}).get("provider", "manual"),
    }

def a_admin_update_settings(conn, args):
    require_admin(conn, args)
    set_setting(conn, "shop_name", (args.get("shopName") or "").strip()[:60])
    set_setting(conn, "announcement", (args.get("announcement") or "").strip()[:300])
    set_setting(conn, "contact", (args.get("contact") or "").strip()[:200])
    set_setting(conn, "pay_method_name",
                (args.get("payMethodName") or "").strip()[:40] or "个人收款码")
    new_pw = (args.get("newPasscode") or "").strip()
    if len(new_pw) >= 6:
        set_setting(conn, "admin_passcode", new_pw)
    return {"ok": True}

_EXT_BY_MIME = {"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif",
                "image/webp": ".webp"}

def a_admin_set_qr_image(conn, args):
    require_admin(conn, args)
    mime = args.get("mimeType") or ""
    if mime not in _EXT_BY_MIME:
        raise ApiError("收款码必须是图片文件（png/jpg/gif/webp）")
    try:
        raw = base64.b64decode(args.get("dataBase64") or "")
    except Exception:
        raise ApiError("图片数据不正确")
    if not raw or len(raw) > 3_000_000:
        raise ApiError("图片为空或超过 3MB")
    fname = "pay-qr" + _EXT_BY_MIME[mime]
    old = get_setting(conn, "pay_qr_file", "")
    if old and old != fname:
        try:
            os.remove(os.path.join(UPLOAD_DIR, old))
        except OSError:
            pass
    with open(os.path.join(UPLOAD_DIR, fname), "wb") as f:
        f.write(raw)
    set_setting(conn, "pay_qr_file", fname)
    return {"ok": True, "url": f"/uploads/{fname}"}

def a_admin_remove_qr_image(conn, args):
    require_admin(conn, args)
    old = get_setting(conn, "pay_qr_file", "")
    if old:
        try:
            os.remove(os.path.join(UPLOAD_DIR, old))
        except OSError:
            pass
    set_setting(conn, "pay_qr_file", "")
    return {"ok": True}

ACTIONS = {
    "seedCatalog": a_seed_catalog,
    "getStorefront": a_get_storefront,
    "registerBuyer": a_register_buyer,
    "loginBuyer": a_login_buyer,
    "createOrder": a_create_order,
    "claimPaid": a_claim_paid,
    "lookupOrder": a_lookup_order,
    "lookupOrdersByEmail": a_lookup_orders_by_email,
    "getBuyerOrders": a_get_buyer_orders,
    "adminStatus": a_admin_status,
    "claimAdmin": a_claim_admin,
    "adminLogin": a_admin_login,
    "adminDashboard": a_admin_dashboard,
    "adminListProducts": a_admin_list_products,
    "adminUpsertProduct": a_admin_upsert_product,
    "adminAddCards": a_admin_add_cards,
    "adminListOrders": a_admin_list_orders,
    "adminFulfillOrder": a_admin_fulfill_order,
    "adminConfirmPayment": a_admin_confirm_payment,
    "adminRejectPayment": a_admin_reject_payment,
    "adminSetOrderStatus": a_admin_set_order_status,
    "adminGetSettings": a_admin_get_settings,
    "adminUpdateSettings": a_admin_update_settings,
    "adminSetQrImage": a_admin_set_qr_image,
    "adminRemoveQrImage": a_admin_remove_qr_image,
}

# ---------------------------------------------------------------- http
_MIME = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".png": "image/png",
         ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
         ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon"}

class Handler(BaseHTTPRequestHandler):
    server_version = "FakazhanLocal/1.0"

    def log_message(self, fmt, *args):  # 安静运行，只打错误
        if args and str(args[0]).startswith("5"):
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_file(self, root, rel):
        path = os.path.normpath(os.path.join(root, rel))
        if not path.startswith(os.path.normpath(root)) or not os.path.isfile(path):
            self._send(404, {"error": "not found"})
            return
        ext = os.path.splitext(path)[1].lower()
        with open(path, "rb") as f:
            self._send(200, f.read(), _MIME.get(ext, "application/octet-stream"))

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/" or path == "/index.html":
            self._serve_file(STATIC_DIR, "index.html")
        elif path.startswith("/static/"):
            self._serve_file(STATIC_DIR, path[len("/static/"):])
        elif path.startswith("/uploads/"):
            self._serve_file(UPLOAD_DIR, path[len("/uploads/"):])
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        if not path.startswith("/api/"):
            self._send(404, {"error": "not found"})
            return
        action = path[len("/api/"):]
        fn = ACTIONS.get(action)
        if not fn:
            self._send(404, {"error": f"unknown action: {action}"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b"{}"
            args = json.loads(raw.decode("utf-8")) if raw else {}
            if not isinstance(args, dict):
                raise ApiError("请求格式不正确")
        except ApiError as e:
            self._send(400, {"error": str(e)})
            return
        except Exception:
            self._send(400, {"error": "请求 JSON 解析失败"})
            return
        # 买家/管理员令牌走请求头，不进参数体
        bt = self.headers.get("X-Buyer-Token")
        if bt:
            args["_buyerToken"] = bt
        at = self.headers.get("X-Admin-Token")
        if at:
            args["_adminToken"] = at
        with _lock:
            conn = db()
            try:
                result = fn(conn, args)
                conn.commit()
                self._send(200, result)
            except ApiError as e:
                conn.rollback()
                self._send(400, {"error": str(e)})
            except Exception as e:
                conn.rollback()
                sys.stderr.write(f"[error] {action}: {e}\n")
                self._send(500, {"error": "服务器内部错误"})
            finally:
                conn.close()

def main():
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"斜杠青年账号发卡站（本地版）已启动：http://localhost:{PORT}/")
    print(f"数据文件：{DB_PATH}（备份整个 data 文件夹即可）")
    print("按 Ctrl+C 停止。")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass

if __name__ == "__main__":
    main()
