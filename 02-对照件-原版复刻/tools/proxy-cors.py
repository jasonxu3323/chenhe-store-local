#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
参照组专用 · 本地 CORS 中转（纯标准库，零依赖）

为什么需要它：
    工作台是单文件 HTML，所有请求都从浏览器发出。
    OpenAI 官方接口【不返回浏览器 CORS 头】，页面直连一定被拦。
    这个脚本在本机起一个小中转：浏览器 → 本机 → 上游，
    并且由本机补上 CORS 头回给浏览器，问题即解。

用法：
    python proxy.py --port 8787 --target https://api.openai.com

    然后在工作台「⚙ 渠道配置 → ② 生图模型」里填：
        Base URL : http://127.0.0.1:8787/v1
        模型名    : gpt-image-2
        API Key  : 你的真实 key（会原样透传给上游，脚本不留存）

    ⭐ 注意：target 填【上游根地址，不含 /v1】；
            工作台里填的 base 才带 /v1。

如果用的是国内中转渠道（它本身就给了 CORS 头），
就【不需要】这个脚本，直接把渠道地址填进 Base URL 即可。
"""

import argparse
import http.server
import socketserver
import sys
import urllib.error
import urllib.request

UPSTREAM = ""
TIMEOUT = 600  # 生图慢，给足 10 分钟


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "up8ai-replica-proxy/1.0"

    # ---------- CORS ----------
    def _cors(self):
        origin = self.headers.get("Origin", "*")
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Credentials", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Expose-Headers", "*")
        self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Vary", "Origin")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    # ---------- 转发 ----------
    def _relay(self, method):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None

        url = UPSTREAM.rstrip("/") + self.path
        req = urllib.request.Request(url, data=body, method=method)

        # 透传关键头；Host 交给 urllib 自己算
        for h in ("Content-Type", "Authorization", "Accept", "OpenAI-Beta"):
            v = self.headers.get(h)
            if v:
                req.add_header(h, v)

        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
                raw = resp.read()
                status = resp.status
                ctype = resp.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as e:
            raw = e.read()
            status = e.code
            ctype = e.headers.get("Content-Type", "application/json") if e.headers else "application/json"
            print("  ← 上游 %d %s  %s" % (status, method, self.path), file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            msg = ('{"error":{"message":"proxy 连不上上游：%s"}}' % str(e).replace('"', "'")).encode("utf-8")
            self.send_response(502)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            print("  ✗ %s %s -> %s" % (method, self.path, e), file=sys.stderr)
            return

        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
        print("  ✓ %s %s -> %d (%d bytes)" % (method, self.path, status, len(raw)), file=sys.stderr)

    def do_POST(self):
        self._relay("POST")

    def do_GET(self):
        self._relay("GET")

    def log_message(self, fmt, *args):  # 只留我们自己的打印
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    global UPSTREAM
    ap = argparse.ArgumentParser(description="参照组工作台 · 本地 CORS 中转")
    ap.add_argument("--port", type=int, default=8787, help="本机监听端口，默认 8787")
    ap.add_argument("--host", default="127.0.0.1", help="监听地址，默认 127.0.0.1")
    ap.add_argument("--target", required=True, help="上游根地址，不含 /v1，例如 https://api.openai.com")
    args = ap.parse_args()
    UPSTREAM = args.target.rstrip("/")

    print("=" * 66)
    print("  参照组 · 本地中转已启动")
    print("  浏览器填的 Base URL : http://%s:%d/v1" % (args.host, args.port))
    print("  实际转发到          : %s" % UPSTREAM)
    print("  停止：Ctrl+C")
    print("=" * 66)
    with Server((args.host, args.port), Handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n已停止。")


if __name__ == "__main__":
    main()
