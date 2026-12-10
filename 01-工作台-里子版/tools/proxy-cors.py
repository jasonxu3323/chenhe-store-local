#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
轻量生图工作台 · 本地 API 转发（可选，只在浏览器直连被跨域拦住时才需要）

为什么需要它：
    浏览器里的页面直连第三方 API 时，如果对方没开 CORS，fetch 会被拦。
    本脚本在本机起一个小中转，把请求原样转发到上游，并补上 CORS 头。

用法：
    1) 起服务（上游换成你要用的地址）：
         python proxy.py --upstream https://open.bigmodel.cn/api/paas/v4
         python proxy.py --upstream https://dashscope.aliyuncs.com/compatible-mode/v1 --port 8770
    2) 打开「轻量工作台.html」→ 右上角「⚙ 导入 API」→ Base URL 改成：
         http://127.0.0.1:8770
       接口路径保持 /chat/completions、/images/generations 不变。
    3) 用完 Ctrl+C 关掉。

⭐ 推荐用法（key 不进浏览器）：把 key 交给本脚本，页面里就不用粘了
         python proxy.py --upstream https://dashscope.aliyuncs.com/compatible-mode/v1 --key-file ../../.secrets/dashscope.key
    页面「⚙ 导入 API」里 Base URL 填 http://127.0.0.1:8770，**key 留空**即可 —— 本脚本会自动补上。

安全说明：
    - 只监听 127.0.0.1（本机回环），局域网里别的机器访问不到。
    - 只做转发，不落盘、不打印 key。Authorization 头原样透传；
      若页面没带 Authorization 而本脚本有 --key / --key-file，才由本脚本补上。
    - 不修改返回内容。
"""
import argparse
import http.server
import os
import socketserver
import sys
import urllib.error
import urllib.request

UPSTREAM = ""
KEY = ""          # 页面没带 Authorization 时由此处兜底（key 不进浏览器）
FORWARD_HEADERS = ("authorization", "content-type", "accept")


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _proxy(self, method):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        url = UPSTREAM.rstrip("/") + self.path
        req = urllib.request.Request(url, data=body, method=method)
        sent_auth = False
        for k, v in self.headers.items():
            if k.lower() in FORWARD_HEADERS:
                req.add_header(k, v)
                if k.lower() == "authorization":
                    sent_auth = True
        if KEY and not sent_auth:                 # 页面没给 key → 用本机兜底的
            req.add_header("Authorization", "Bearer " + KEY)
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = r.read()
                self.send_response(r.status)
                self._cors()
                self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                print("  %s %s -> %s (%d bytes)" % (method, self.path, r.status, len(data)))
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            print("  %s %s -> HTTP %s %s" % (method, self.path, e.code, data[:160]))
        except Exception as e:  # noqa: BLE001
            msg = ("proxy error: %s" % e).encode("utf-8")
            self.send_response(502)
            self._cors()
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            print("  ! %s %s -> %s" % (method, self.path, e))

    def do_GET(self):
        self._proxy("GET")

    def do_POST(self):
        self._proxy("POST")

    def log_message(self, *a):
        pass  # 静音默认日志，只看上面自己打的


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    global UPSTREAM, KEY
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream", default="https://open.bigmodel.cn/api/paas/v4",
                    help="上游 API 的 Base URL")
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--key", default="", help="可选：直接给 key（页面里就不用粘了）")
    ap.add_argument("--key-file", default="", help="可选：从文件读 key（一行纯文本）")
    a = ap.parse_args()
    UPSTREAM = a.upstream
    if a.key_file:
        if not os.path.exists(a.key_file):
            print("读不到 key 文件：%s" % a.key_file)
            sys.exit(1)
        KEY = open(a.key_file, encoding="utf-8").read().strip()
    elif a.key:
        KEY = a.key.strip()

    print("轻量生图工作台 · 本地转发")
    print("  监听   http://127.0.0.1:%d" % a.port)
    print("  上游   %s" % UPSTREAM)
    print("  key    %s" % ("已注入（页面不用粘）" if KEY else "未注入（用页面里填的 key）"))
    print("  把工作台的 Base URL 改成上面那个地址即可；Ctrl+C 退出。\n")
    try:
        with Server(("127.0.0.1", a.port), Handler) as httpd:
            httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")
    except OSError as e:
        print("起不来：%s（端口可能被占用，换个 --port）" % e)
        sys.exit(1)


if __name__ == "__main__":
    main()
