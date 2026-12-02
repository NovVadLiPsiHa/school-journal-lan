@echo off
chcp 65001 >nul
cd /d "%~dp0"
title SchoolJournal 2.0 - сервер
if not exist node_modules (
  echo Устанавливаю зависимости, это нужно один раз...
  call npm install
)
echo.
echo Запускаю журнал. Не закрывайте это окно, пока работают пользователи.
echo Адрес на этом компьютере: http://localhost:5173
echo.
call npm run dev
pause
