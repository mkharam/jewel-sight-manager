@echo off
rem Double click: installs the invoice typer on this shop PC (see install.ps1).
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0install.ps1"
