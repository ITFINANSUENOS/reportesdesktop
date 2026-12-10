; ---------------------------------------------------------------------------
; installer/app-reportes-web.iss
; Instalador 2.x de "Reportes Financieros": NUEVA interfaz (React + pywebview).
;
; Es el sucesor de app-reportes.iss (1.x, tkinter), que queda sin cambios.
; Usa el MISMO AppId y la MISMA carpeta de instalación, así que al instalar la
; 2.0.0 en una PC con la 1.x, la lógica de "actualización limpia" desinstala
; la 1.x en silencio y deja solo la nueva (accesos directos incluidos).
;
; Diferencias con la 1.x:
;   * origen: dist-web\app-reportes-web (lo genera build_web.py)
;   * ejecutable: app-reportes-web.exe
;   * requiere Microsoft Edge WebView2 Runtime (viene con Windows 11 y con
;     Edge actualizado en Windows 10). Si falta, se avisa antes de instalar.
; Los logs siguen en %LOCALAPPDATA%\app-reportes\logs y no se borran.
; ---------------------------------------------------------------------------
#define MyAppName "Reportes Financieros"
#define MyAppPublisher "Departamento de Cartera"
#define MyAppExeName "app-reportes-web.exe"
#define MyAppVersion "2.0.0"

[Setup]
; AppId FIJO: si cambiara se crearían dos instalaciones paralelas.
; MOTIVO (fix): en Inno Setup "{{" escapa una llave literal "{" y "}" sola ya
; es literal (no se escapa). La forma correcta de un AppId es "{{GUID}" (una
; sola llave de cierre); la versión con "}}" al final generaba un AppId
; corrupto ("{...}}", con doble llave de cierre), rompiendo la comparación de
; instalación previa que esta misma sección de actualización limpia depende.
AppId={{8C3F6E2A-1B4D-4A9E-8F5C-2A7D9B41C6E0}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\Reportes Financieros
DefaultGroupName={#MyAppName}
; Instalación para el usuario actual: no pide administrador (pero se permite
; elegir "todos los usuarios" si el usuario sí tiene permisos).
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\dist-web\instalador
OutputBaseFilename=ReportesFinancieros-setup-{#MyAppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
SetupIconFile=..\src\icons\app.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Registry]
; Guardamos la versión instalada para poder decidir en el futuro si hay que
; desinstalar antes de instalar (actualización limpia) o solo reparar.
Root: HKCU; Subkey: "Software\Reportes Financieros"; ValueType: string; \
  ValueName: "Version"; ValueData: "{#MyAppVersion}"; Flags: uninsdeletekey

[Tasks]
Name: "desktopicon"; Description: "Crear acceso directo en el Escritorio"; GroupDescription: "Accesos directos:"; Flags: checkedonce

[Files]
; Carpeta autocontenida del .exe (todas las librerías deben viajar juntas).
Source: "..\dist-web\app-reportes-web\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist-web\app-reportes-web\_internal\*"; DestDir: "{app}\_internal"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Iniciar {#MyAppName}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; MOTIVO: al desinstalar se borra TODA la carpeta de la app ({app} solo contiene
; el .exe + _internal) para no dejar residuos de versiones anteriores. Los logs
; del usuario están en %LOCALAPPDATA%\app-reportes\logs (fuera de {app}).
Type: filesandordirs; Name: "{app}"

[Code]
// ---------------------------------------------------------------------------
// Lógica de "actualización limpia" (Opción B).
// ---------------------------------------------------------------------------
const
  CurVersionKey = 'Software\Reportes Financieros';

// Ruta del desinstalador de una instalación previa (carpeta fija por usuario).
function OldUninstallerPath(): String;
begin
  Result := ExpandConstant('{localappdata}\Programs\Reportes Financieros\unins000.exe');
end;

// Lee la versión almacenada por una instalación previa ('' si no existe).
function GetStoredVersion(): String;
begin
  Result := '';
  if not RegQueryStringValue(HKEY_CURRENT_USER, CurVersionKey, 'Version', Result) then
    Result := '';
end;

// Compara versiones "1.2.3" por segmentos. Devuelve -1 si a<b, 0 si a=b, 1 si a>b.
function CompareVersions(a, b: String): Integer;
var
  pa, pb: Integer;
  segA, segB: Integer;
  restA, restB: String;
begin
  Result := 0;
  restA := a;
  restB := b;
  while (restA <> '') or (restB <> '') do
  begin
    pa := Pos('.', restA);
    pb := Pos('.', restB);
    if pa = 0 then pa := Length(restA) + 1;
    if pb = 0 then pb := Length(restB) + 1;
    segA := StrToIntDef(Copy(restA, 1, pa - 1), 0);
    segB := StrToIntDef(Copy(restB, 1, pb - 1), 0);
    if segA < segB then begin Result := -1; Exit; end;
    if segA > segB then begin Result := 1; Exit; end;
    if pa > Length(restA) then restA := '' else restA := Copy(restA, pa + 1, Length(restA));
    if pb > Length(restB) then restB := '' else restB := Copy(restB, pb + 1, Length(restB));
  end;
end;

// MOTIVO: la interfaz nueva se dibuja con Microsoft Edge WebView2. Viene con
// Windows 11 y con Edge actualizado; si no está, la app no abriría.
function WebView2Instalado(): Boolean;
var
  v: String;
begin
  Result :=
    (RegQueryStringValue(HKEY_LOCAL_MACHINE, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', v) and (v <> '') and (v <> '0.0.0.0'))
    or (RegQueryStringValue(HKEY_LOCAL_MACHINE, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', v) and (v <> '') and (v <> '0.0.0.0'))
    or (RegQueryStringValue(HKEY_CURRENT_USER, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', v) and (v <> '') and (v <> '0.0.0.0'));
end;

function InitializeSetup(): Boolean;
var
  oldExe: String;
  stored: String;
  res: Integer;
begin
  Result := True;

  if not WebView2Instalado() then
  begin
    if MsgBox('Esta versión necesita "Microsoft Edge WebView2 Runtime", que no se encontró en este equipo.' + #13#10#13#10
            + 'Descárgalo gratis de Microsoft (busca "WebView2 Runtime", versión Evergreen) e instálalo; '
            + 'luego vuelve a ejecutar este instalador.' + #13#10#13#10
            + '¿Deseas continuar de todas formas?', mbConfirmation, MB_YESNO) = IDNO then
    begin
      Result := False;
      Exit;
    end;
  end;

  oldExe := OldUninstallerPath();
  if not FileExists(oldExe) then Exit; // No hay instalación previa.

  stored := GetStoredVersion();

  // MOTIVO: solo desinstalamos si la versión previa es MÁS VIEJA que la nueva.
  // Si es la misma o mayor, no desinstalamos (permite reparar / no degrada a
  // la fuerza). 'stored' vacío corresponde a instaladores muy viejos sin el
  // registro de versión -> se trata como más vieja y se actualiza limpio.
  if (stored <> '') and (CompareVersions(stored, '{#MyAppVersion}') >= 0) then
    Exit;

  // Desinstala la versión anterior en silencio y espera a que termine.
  if Exec(oldExe, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '',
          SW_HIDE, ewWaitUntilTerminated, res) = False then
  begin
    MsgBox('No se pudo actualizar la versión anterior automáticamente. '
         + 'Cierra la app e inténtalo de nuevo.', mbError, MB_OK);
    Result := False;
    Exit;
  end;

  // MOTIVO: si el desinstalador anterior dejó la carpeta con residuos (archivos
  // no registrados de versiones viejas), la borramos por completo para que la
  // instalación nueva quede 100 % limpia. {localappdata} NO borra los logs del
  // usuario, que viven en %LOCALAPPDATA%\app-reportes\logs.
  DelTree(ExpandConstant('{localappdata}\Programs\Reportes Financieros'), True, True, True);
end;
