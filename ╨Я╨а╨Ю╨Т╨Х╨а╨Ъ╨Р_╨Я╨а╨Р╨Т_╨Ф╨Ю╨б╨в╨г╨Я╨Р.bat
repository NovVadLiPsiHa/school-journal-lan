@echo off
chcp 65001 >nul
cd /d "%~dp0"
title SchoolJournal - проверка
call npm test
pause
