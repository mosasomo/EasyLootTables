@echo off
rem Double-click to release: asks for a comment, then bumps the version, pushes, and publishes a GitHub release.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\release.ps1" %*
pause
