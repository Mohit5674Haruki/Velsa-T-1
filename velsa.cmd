@echo off
setlocal
if not exist "%~dp0dist\src\cli.js" (
  echo Velsa needs a build. From this folder run npm.cmd ci and then npm.cmd run build.
  exit /b 1
)
node "%~dp0dist\src\cli.js" %*
exit /b %errorlevel%
