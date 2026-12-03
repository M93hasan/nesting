@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Install-Serula.ps1"
if errorlevel 1 (echo Kurulum basarisiz. & pause & exit /b 1)
