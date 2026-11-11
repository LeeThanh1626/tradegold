; Bộ cài Gold Desk (Inno Setup 6). Build bằng packaging\build.bat
#define AppVer "1.1.0"

[Setup]
AppId={{5CD4B59B-8A9C-4B54-BD98-4C2AC4C1B280}
AppName=Gold Desk
AppVersion={#AppVer}
AppPublisher=Gold Desk
DefaultDirName={localappdata}\Programs\Gold Desk
DefaultGroupName=Gold Desk
DisableProgramGroupPage=yes
; cài cho người dùng hiện tại, không cần quyền admin
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=Output
OutputBaseFilename=GoldDesk-Setup-{#AppVer}
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\GoldDesk.exe
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "dist\GoldDesk\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; file cấu hình mẫu (không chứa mật khẩu); không ghi đè .env đã có, gỡ cài đặt cũng giữ lại
Source: "..\.env.example"; DestDir: "{userappdata}\GoldDesk"; DestName: ".env"; Flags: onlyifdoesntexist uninsneveruninstall

[Icons]
Name: "{group}\Gold Desk"; Filename: "{app}\GoldDesk.exe"
Name: "{group}\Sửa cấu hình Gold Desk (.env)"; Filename: "{sys}\notepad.exe"; Parameters: """{userappdata}\GoldDesk\.env"""
Name: "{group}\{cm:UninstallProgram,Gold Desk}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Gold Desk"; Filename: "{app}\GoldDesk.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\GoldDesk.exe"; Description: "{cm:LaunchProgram,Gold Desk}"; Flags: nowait postinstall skipifsilent
