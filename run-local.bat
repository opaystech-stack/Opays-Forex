@echo off
REM ============================================================
REM  OpaysBiz - Lanceur local (Windows)
REM  Ouvre 3 fenetres independantes : Backend, Service IA, Web.
REM  Ces fenetres restent ouvertes (cmd /k) tant que vous ne les
REM  fermez pas vous-meme.
REM ============================================================
cd /d "%~dp0"

echo.
echo === Demarrage d'OpaysBiz en local ===
echo.

REM --- Backend NestJS (port 3000) ---
start "OpaysBiz - Backend (3000)" cmd /k "cd apps\backend && npm run start:dev"

REM --- Service IA FastAPI (port 8000) ---
start "OpaysBiz - IA (8000)" cmd /k "cd services\ai && call .venv\Scripts\activate.bat && uvicorn app.main:app --reload --port 8000"

REM --- Frontend Next.js (port 3100) ---
start "OpaysBiz - Web (3100)" cmd /k "cd apps\web && npm run dev -- -p 3100"

echo Trois fenetres ont ete ouvertes :
echo   - Backend : http://localhost:3000/health   (docs API : http://localhost:3000/docs)
echo   - IA      : http://localhost:8000/health
echo   - Web     : http://localhost:3100/login
echo.
echo Astuce : si c'est le premier lancement, executez d'abord reset-database.bat
echo          pour creer la base et les comptes de test.
echo.
echo Cette fenetre peut etre fermee ; les 3 services tournent dans leurs propres fenetres.
pause
