; Bộ cài Trade Desk AI (Inno Setup 6). Build bằng packaging\build.bat
; build.bat truyền /DAppVer=<VERSION trong server\updater.py>
#ifndef AppVer
  #define AppVer "0.0.0"
#endif

[Setup]
; giữ AppId của bản cũ (tên cũ Gold Desk): cài đè được lên bản đã cài, không ra hai mục trong Apps & features
AppId={{5CD4B59B-8A9C-4B54-BD98-4C2AC4C1B280}
AppName=Trade Desk AI
AppVersion={#AppVer}
AppPublisher=Trade Desk AI
DefaultDirName={localappdata}\Programs\Trade Desk AI
DefaultGroupName=Trade Desk AI
; không dùng lại thư mục cài của bản cũ (...\Programs\Gold Desk): cài vào thư mục tên mới
UsePreviousAppDir=no
DisableProgramGroupPage=yes
; cài cho người dùng hiện tại, không cần quyền admin
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=Output
; tên cố định để link releases/latest/download/TradeDeskAI-Setup.exe luôn trỏ tới bản mới nhất
OutputBaseFilename=TradeDeskAI-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\TradeDeskAI.exe
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; dọn bản cũ tên Gold Desk (tới 1.3.1): thư mục cài và shortcut
Type: filesandordirs; Name: "{localappdata}\Programs\Gold Desk"
Type: filesandordirs; Name: "{autoprograms}\Gold Desk"
Type: files; Name: "{autodesktop}\Gold Desk.lnk"

[Files]
Source: "dist\TradeDeskAI\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; chuyển cấu hình của bản cũ (%APPDATA%\GoldDesk: .env, luật nhiều khung...) sang thư mục mới; thư mục cũ giữ nguyên
Source: "{userappdata}\GoldDesk\*"; DestDir: "{userappdata}\TradeDeskAI"; Flags: external skipifsourcedoesntexist onlyifdoesntexist recursesubdirs createallsubdirs uninsneveruninstall
; file cấu hình mẫu (không chứa mật khẩu); không ghi đè .env đã có, gỡ cài đặt cũng giữ lại
Source: "..\.env.example"; DestDir: "{userappdata}\TradeDeskAI"; DestName: ".env"; Flags: onlyifdoesntexist uninsneveruninstall

[Icons]
Name: "{group}\Trade Desk AI"; Filename: "{app}\TradeDeskAI.exe"
Name: "{group}\Sửa cấu hình Trade Desk AI (.env)"; Filename: "{sys}\notepad.exe"; Parameters: """{userappdata}\TradeDeskAI\.env"""
Name: "{group}\{cm:UninstallProgram,Trade Desk AI}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Trade Desk AI"; Filename: "{app}\TradeDeskAI.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\TradeDeskAI.exe"; Description: "{cm:LaunchProgram,Trade Desk AI}"; Flags: nowait postinstall skipifsilent
; app tự cập nhật (cài im lặng): mở lại app nhưng không mở thêm tab trình duyệt
Filename: "{app}\TradeDeskAI.exe"; Parameters: "--no-browser"; Flags: nowait; Check: WizardSilent
