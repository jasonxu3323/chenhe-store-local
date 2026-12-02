#!/bin/sh
# 斜杠青年账号发卡站（本地版）— Mac / Linux 启动脚本
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "没有找到 python3，请先安装 Python 3 后再运行本脚本。"
  exit 1
fi
echo "正在启动发卡站：http://localhost:8079/ （Ctrl+C 停止）"
( sleep 2; (command -v xdg-open >/dev/null 2>&1 && xdg-open http://localhost:8079/) || (command -v open >/dev/null 2>&1 && open http://localhost:8079/) ) &
exec python3 server.py
