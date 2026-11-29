@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "node_modules" (
  echo [1/3] 安装依赖...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :error
)

if not exist "dist\index.html" (
  echo [2/3] 构建前端...
  call npm run build
  if errorlevel 1 goto :error
)

echo [3/3] 启动平台: http://127.0.0.1:3010
start "" http://127.0.0.1:3010
node server/index.js
goto :eof

:error
echo.
echo 启动失败，请检查上面的错误信息。
pause
