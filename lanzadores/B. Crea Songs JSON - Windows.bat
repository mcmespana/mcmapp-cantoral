@echo off
cd /d "%~dp0"
powershell -NoExit -ExecutionPolicy Bypass ^
  -Command "py -3 ..\scripts\crear_songs_json.py; Write-Host ''; Pause"