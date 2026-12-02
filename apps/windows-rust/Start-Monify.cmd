@echo off
setlocal
pushd "%~dp0"
"runtime\node.exe" launch.mjs
if errorlevel 1 pause
popd
