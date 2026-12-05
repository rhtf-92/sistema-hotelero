@echo off
chcp 65001 >nul
title IncaHotels Enterprise PMS - Inicializador de Servicios
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-all.ps1" %*
pause
