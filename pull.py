#!/usr/bin/env python3
"""AmzScope 选品工作台 —— 数据拉取器

机制：Sorftime MCP（streamable-http，stateless）→ 去重 → 写 data.js
工作台 index.html 直接 <script src="data.js">，双击即可用，不依赖网络。

用法：
    python pull.py                 # 用文件底部 KEYWORDS 跑默认批次
    python pull.py "dog toys" "yoga mat"     # 临时换词
    python pull.py --pages 2       # 每个词拉几页（20条/页）

徐老师的用法：说一句「换一批：宠物、厨房、车品」，我改 KEYWORDS 重跑即可。
"""
import json
import os
import sys
import time
import urllib.request

MCP_URL = "https://mcp.sorftime.com?key=r2foqxezzgffynfenfbyr0sxtw5pdz09"
MCP_TOOL = "product_search"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.js")

# ── 默认批次：8 个类目 × 关键词（改这里就是换一批） ──
KEYWORDS = [
    "dog toys",
    "kitchen gadgets",
    "home organization",
    "kids toys",
    "art supplies",
    "office desk accessories",
    "yoga mat",
    "car accessories",
]
PAGES = 2
PRICE_MIN = 8
PRICE_MAX = 80
SITE = "US"


def rpc(method, params, rid=1, timeout=120):
    body = json.dumps({"jsonrpc": "2.0", "id": rid, "method": method, "params": params}).encode()
    req = urllib.request.Request(
        MCP_URL, data=body,
        headers={"Content-Type": "application/json",
                 "Accept": "application/json, text/event-stream"},
    )
    # 不走系统代理：国内接口直连
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=timeout) as r:
        raw = r.read().decode("utf-8", "replace")
    # 响应可能是 SSE，取最后一条 data:
    payload = None
    for line in raw.splitlines():
        if line.startswith("data:"):
            payload = line[5:].strip()
    if payload is None:
        payload = raw.strip()
    return json.loads(payload)


def search(keyword, page):
    res = rpc("tools/call", {"name": MCP_TOOL, "arguments": {
        "amz_site": SITE, "keyword": keyword, "page": page,
        "price_range_min": PRICE_MIN, "price_range_max": PRICE_MAX,
    }}, rid=page + 1)
    if "error" in res:
        print("  ! 错误:", res["error"])
        return []
    content = res.get("result", {}).get("content", [])
    if not content:
        return []
    txt = content[0].get("text", "")
    try:
        data = json.loads(txt)
    except Exception:
        print("  ! 解析失败")
        return []
    return data.get("data") or []


def norm(p, kw):
    sub = p.get("sub_category") or []
    sub_name = sub[0][0] if sub and isinstance(sub[0], list) else ""
    cat = p.get("category") or []
    cat_name = cat[0] if cat else ""
    return {
        "asin": p.get("asin", ""),
        "title": (p.get("title") or "").strip(),
        "brand": (p.get("brand") or "").strip(),
        "cat": cat_name,
        "subcat": sub_name,
        "price": p.get("price"),
        "list_price": p.get("list_price"),
        "coupon": p.get("coupon"),
        "msv": p.get("monthly_sales_volume"),
        "msa": p.get("monthly_sales_amount"),
        "ratings": p.get("ratings"),
        "rc": p.get("rating_count"),
        "online": p.get("online_date") or "",
        "variants": p.get("variation_count"),
        "sellers": p.get("seller_count"),
        "buybox": (p.get("buybox_seller") or "").strip(),
        "badges": p.get("badges") or [],
        "a_plus": bool(p.get("a_plus")),
        "video": bool(p.get("has_video")),
        "rank": p.get("subcategory_rank"),
        "kw": kw,
    }


def main():
    argv = sys.argv[1:]
    pages = PAGES
    if "--pages" in argv:
        i = argv.index("--pages")
        pages = int(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    words = argv or KEYWORDS

    print(f"站点 {SITE} | 关键词 {len(words)} 个 × {pages} 页 | 价格 ${PRICE_MIN}-{PRICE_MAX}")
    seen, rows = {}, []
    for kw in words:
        for pg in range(1, pages + 1):
            try:
                items = search(kw, pg)
            except Exception as e:
                print(f"  [{kw} p{pg}] 请求异常: {e}")
                continue
            new = 0
            for it in items:
                rec = norm(it, kw)
                if not rec["asin"] or rec["asin"] in seen:
                    continue
                seen[rec["asin"]] = 1
                rows.append(rec)
                new += 1
            print(f"  [{kw} p{pg}] 收 {len(items)} 条，新增 {new}")
            time.sleep(1.2)

    payload = {
        "meta": {
            "site": SITE,
            "pulled_at": time.strftime("%Y-%m-%d %H:%M"),
            "keywords": words,
            "price_range": [PRICE_MIN, PRICE_MAX],
            "count": len(rows),
        },
        "products": rows,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("// 由 pull.py 生成，请勿手改。数据源：Sorftime（Amazon " + SITE + "）\n")
        f.write("window.AMZ_DATA = ")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"✓ 去重后 {len(rows)} 个商品 → {OUT}")


if __name__ == "__main__":
    main()
