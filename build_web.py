#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
build_web.py — compila la NUEVA interfaz (React + pywebview).

Uso:
    python build_web.py

Pasos:
    1) npm ci (si falta node_modules) y npm run build en frontend/
    2) PyInstaller con app-reportes-web.spec -> dist-web/app-reportes-web/

No toca dist/ ni build/ (los de la app tkinter, build.py).
"""
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.join(ROOT, "frontend")


def run(cmd, cwd):
    print("Ejecutando:", " ".join(cmd))
    code = subprocess.call(cmd, cwd=cwd)
    if code != 0:
        sys.exit(code)


def main():
    npm = shutil.which("npm")
    if not npm:
        sys.exit("No se encontró npm. Instala Node.js (solo hace falta en la PC que compila).")
    if not os.path.isdir(os.path.join(FRONTEND, "node_modules")):
        run([npm, "ci"], FRONTEND)
    run([npm, "run", "build"], FRONTEND)
    run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
         "--distpath", "dist-web", "--workpath", "build-web", "app-reportes-web.spec"], ROOT)
    print("\nListo: dist-web/app-reportes-web/app-reportes-web.exe")


if __name__ == "__main__":
    main()
