@echo off
chcp 65001 >nul
title IncaHotels Enterprise PMS - Detencion de Servicios
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-all.ps1" %*
pause
