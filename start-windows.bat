@echo off
chcp 65001 >nul
cd /d %~dp0
echo ============================================
echo   斜杠青年账号发卡站（公开展示版）本地服务
echo   打开浏览器访问 http://localhost:8078/
echo   关闭此窗口即停止服务
echo ============================================
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 8078
) else (
  echo 未找到 Python，改用 npx 方式启动...
  npx --yes serve -l 8078 .
)
pause
