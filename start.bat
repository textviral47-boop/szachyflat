@echo off
cd /d "%~dp0"
py -3 serve.py || python serve.py || (echo Nie znaleziono Pythona 3 - zainstaluj go z python.org & pause)
