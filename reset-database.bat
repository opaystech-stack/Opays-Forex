@echo off
REM ============================================================
REM  OpaysBiz - Reinitialisation de la base locale (Windows)
REM  Supprime la base SQLite de dev puis relance le seed
REM  (tenant plateforme + tenant demo + comptes de test).
REM ============================================================
cd /d "%~dp0apps\backend"

echo.
echo === Reinitialisation de la base locale OpaysBiz ===
echo.

if exist opaysbiz.dev.sqlite (
  del /f /q opaysbiz.dev.sqlite
  echo Ancienne base supprimee.
) else (
  echo Aucune base existante ^(premiere initialisation^).
)

echo.
echo Execution du seed...
call npm run seed

echo.
echo === Termine ===
echo Comptes de test (connexion par telephone) :
echo   Super Admin   : +243990000000 / Admin@2024
echo   Proprietaire  : +243810000001 / Patron@2024
echo   Caissier      : +243810000002 / Caisse@2024
echo.
echo Important : arretez le backend AVANT de relancer ce script
echo            (sinon le fichier SQLite est verrouille).
echo.
pause
