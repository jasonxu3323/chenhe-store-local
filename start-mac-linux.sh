#!/bin/bash
cd "$(dirname "$0")"
echo "============================================"
echo "  斜杠青年账号发卡站（公开展示版）本地服务"
echo "  打开浏览器访问 http://localhost:8078/"
echo "  按 Ctrl+C 停止服务"
echo "============================================"
if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server 8078
else
  npx --yes serve -l 8078 .
fi
