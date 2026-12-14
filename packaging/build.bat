@echo off
rem Tao bo cai packaging\Output\TradeDeskAI-Setup.exe (phien ban = VERSION trong server\updater.py)
rem Can: .venv da cai requirements.txt + pyinstaller, Node, Inno Setup 6.
cd /d %~dp0..
set ROOT=%CD%

echo [1/4] Build giao dien...
pushd web
call npm install || exit /b 1
call npm run build || exit /b 1
popd

echo [2/4] Tai mo hinh Kronos va Chronos (neu chua co)...
if not exist packaging\models\Kronos-mini\model.safetensors (
  .venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download as d; [d('NeoQuasar/'+n, local_dir='packaging/models/'+n) for n in ('Kronos-mini','Kronos-Tokenizer-2k')]" || exit /b 1
)
if not exist packaging\models\chronos-bolt-small\model.safetensors (
  .venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download as d; d('amazon/chronos-bolt-small', local_dir='packaging/models/chronos-bolt-small')" || exit /b 1
)

echo [3/4] Dong goi TradeDeskAI.exe bang PyInstaller...
.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean --name TradeDeskAI --windowed ^
  --icon "%ROOT%\packaging\icon.ico" ^
  --distpath "%ROOT%\packaging\dist" --workpath "%ROOT%\packaging\build" --specpath "%ROOT%\packaging\build" ^
  --add-data "%ROOT%\web\dist;web\dist" ^
  --add-data "%ROOT%\packaging\models\Kronos-mini;models\Kronos-mini" ^
  --add-data "%ROOT%\packaging\models\Kronos-Tokenizer-2k;models\Kronos-Tokenizer-2k" ^
  --add-data "%ROOT%\packaging\models\chronos-bolt-small;models\chronos-bolt-small" ^
  --add-data "%ROOT%\packaging\icon.ico;." ^
  --collect-submodules uvicorn --collect-submodules pystray --collect-all MetaTrader5 --collect-all smartmoneyconcepts ^
  --collect-all chronos --collect-all accelerate --collect-all kernels ^
  launcher.py || exit /b 1

echo [4/4] Tao bo cai bang Inno Setup...
for /f "tokens=3" %%v in ('findstr /b /c:"VERSION = " server\updater.py') do set VER=%%~v
set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
"%ISCC%" /DAppVer=%VER% packaging\TradeDeskAI.iss || exit /b 1

echo Xong: packaging\Output
