@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not exist "dist\src\cli.js" goto install
if not exist "node_modules\string-width\package.json" goto install
if not exist "node_modules\jose\package.json" goto install
if not exist "node_modules\eventsource-parser\package.json" goto install
node -e "process.exit(Number(process.versions.node.split('.')[0])>=26?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Velsa needs Node.js 26 or newer on PATH. Install it and reopen your terminal.
  popd
  exit /b 1
)
node "dist\src\cli.js" %*
set "result=%errorlevel%"
popd
exit /b %result%

:install
echo Velsa needs a build. In this folder run npm.cmd ci and then npm.cmd run build.
popd
exit /b 1
