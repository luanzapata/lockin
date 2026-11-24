@echo off
rem Abre o Lock IN: liga o servidor local e abre o navegador.
rem Deixe a janela aberta enquanto usa o app; para sair, feche a janela.
title Lock IN
cd /d "%~dp0"
node --import ./servidor/carregador.mjs servidor/iniciar.ts
if errorlevel 1 (
  echo.
  echo O Lock IN nao conseguiu abrir. Veja a mensagem acima.
  pause
)
