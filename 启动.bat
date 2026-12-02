@echo off
rem Doubao Account Manager launcher (ASCII only - cmd breaks on CJK comments)
cd /d %~dp0
set ELECTRON_RUN_AS_NODE=
set NODE_OPTIONS=
if not exist node_modules (
  echo First run: installing dependencies, please wait...
  set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
  call "C:\Users\Administrator\.workbuddy\binaries\node\versions\22.22.2-6\npm.cmd" install --no-audit --no-fund
)
call "C:\Users\Administrator\.workbuddy\binaries\node\versions\22.22.2-6\npm.cmd" start
