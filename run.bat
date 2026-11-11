@echo off
cd /d %~dp0
if not exist web\dist (
  echo Dang build giao dien...
  pushd web && call npm install && call npm run build && popd
)
echo Mo trinh duyet: http://127.0.0.1:8000
rem Cho server san sang (toi da 30 giay) roi moi mo trinh duyet, de khong gap trang "khong ket noi duoc"
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 100;$i++){try{(New-Object Net.Sockets.TcpClient('127.0.0.1',8000)).Close();Start-Process 'http://127.0.0.1:8000';break}catch{Start-Sleep -Milliseconds 300}}"
.venv\Scripts\python.exe -m uvicorn server.app:app --host 127.0.0.1 --port 8000
