@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 斜杠青年账号发卡站（本地版）

where python >nul 2>nul
if %errorlevel%==0 (
  set PY=python
  goto :run
)
where py >nul 2>nul
if %errorlevel%==0 (
  set PY=py -3
  goto :run
)

echo ============================================================
echo  没有找到 Python，本店服务启动不了。
echo.
echo  请先安装 Python 3（免费）：
echo    1. 打开 https://www.python.org/downloads/
echo    2. 下载 Windows 安装包并运行
echo    3. 安装第一屏务必勾选 "Add python.exe to PATH"
echo  装好后重新双击本文件即可。
echo ============================================================
pause
exit /b 1

:run
echo 正在启动发卡站（端口 8079）...
echo 浏览器会自动打开 http://localhost:8079/
echo 关掉这个黑窗口 = 关店，营业时请保持它开着。
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8079/"
%PY% server.py
pause
