@echo off
chcp 65001 >nul
cd /d "%~dp0"
title SchoolJournal - установка зависимостей
echo Устанавливаю новые библиотеки (нужно после обновления)...
call npm install
echo.
echo Готово. Теперь запустите ЗАПУСК.bat
pause
