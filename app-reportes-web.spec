# -*- mode: python ; coding: utf-8 -*-
#
# app-reportes-web.spec — build de la NUEVA interfaz (React + pywebview).
#
# Es independiente de app-reportes.spec (la app tkinter sigue igual):
#   * entrada: src/app_web.py
#   * incluye la interfaz compilada (frontend/dist) como 'frontend_dist'
#   * pywebview / pythonnet se empaquetan con los hooks de
#     pyinstaller-hooks-contrib (hook-webview, hook-clr, hook-clr_loader)
#   * NO incluye customtkinter
#
# Compilar con:  python build_web.py
# (primero hace 'npm run build' y luego PyInstaller en dist-web/ y build-web/)
import os

SPECPATH_ROOT = os.path.abspath(SPECPATH)
FRONTEND_DIST = os.path.join(SPECPATH_ROOT, "frontend", "dist")
if not os.path.isfile(os.path.join(FRONTEND_DIST, "index.html")):
    raise SystemExit("Falta frontend/dist. Ejecuta 'npm run build' en frontend/ (o usa build_web.py).")

a = Analysis(
    [os.path.join(SPECPATH_ROOT, "src", "app_web.py")],
    pathex=[SPECPATH_ROOT],
    binaries=[],
    datas=[(FRONTEND_DIST, "frontend_dist")],
    hiddenimports=[
        # Igual que la app actual: motores y módulos que pandas usa por nombre.
        "xlsxwriter",
        "xlrd",
        "openpyxl",
        "Levenshtein",
        "rapidfuzz",
        "rapidfuzz.distance",
        "rapidfuzz.distance.Levenshtein",
        # Servicios importados dentro de funciones en src/api/bridge.py.
        "src.services.convenios.convenios_service",
        "src.services.anticipos.anticipos_service",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["customtkinter", "darkdetect"],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="app-reportes-web",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    icon=os.path.join(SPECPATH_ROOT, "src", "icons", "app.ico"),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="app-reportes-web",
)
