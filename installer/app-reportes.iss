; ---------------------------------------------------------------------------
; installer/app-reportes.iss
; Instalador de "Reportes Financieros" (Inno Setup).
;
; MOTIVO: el .exe compilado (carpeta dist\app-reportes) se instala formalmente
; en cada PC con accesos directos y desinstalador. Instalación POR USUARIO
; (sin permisos de administrador) en %LOCALAPPDATA%\Programs.
; La app escribe sus logs en %LOCALAPPDATA%\app-reportes\logs, por lo que no
; depende de que esta carpeta sea de solo lectura.
;
; ACTUALIZACIÓN LIMPIA (Opción B):
;   Si el usuario ya tiene instalada una versión MÁS VIEJA, el nuevo instalador
;   desinstala la anterior EN SILENCIO antes de instalar, para no dejar archivos
;   obsoletos dentro de _internal. Si es la MISMA versión, NO desinstala
;   (permite "reparar"). El AppId queda FIJO (si cambiara se crearían dos
;   instalaciones paralelas).
;   Se escribe la versión instalada en el registro (HKCU) para poder comparar.
;   La carpeta {app} solo contiene el .exe + _internal; los logs del usuario
;   viven en %LOCALAPPDATA%\app-reportes\logs y NO se borran al desinstalar.
; ---------------------------------------------------------------------------
#define MyAppName "Reportes Financieros"
; MOTIVO (branding): el área dueña de la app es Cartera (no Financiera).
#define MyAppPublisher "Departamento de Cartera"
#define MyAppExeName "app-reportes.exe"
; MOTIVO: se sube la versión en cada entrega para distinguir instalaciones.
#define MyAppVersion "1.0.1"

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
OutputDir=..\dist\instalador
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
Source: "..\dist\app-reportes\app-reportes.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\app-reportes\_internal\*"; DestDir: "{app}\_internal"; Flags: ignoreversion recursesubdirs createallsubdirs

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

function InitializeSetup(): Boolean;
var
  oldExe: String;
  stored: String;
  res: Integer;
begin
  Result := True;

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
