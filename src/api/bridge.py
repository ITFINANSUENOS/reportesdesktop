# src/api/bridge.py
#
# Puente entre la interfaz React y los servicios de reportes.
#
# MOTIVO: en la versión tkinter los controladores mezclaban lógica con widgets
# (StringVar, messagebox, view.update_status...). Aquí la interfaz es una página
# web dentro de una ventana nativa (pywebview), así que:
#   - React llama a estos métodos (pywebview expone los públicos como promesas
#     JS y los ejecuta en un hilo aparte: la ventana nunca se congela).
#   - El progreso se envía a React con eventos (window.__reportesEvent).
#   - Los diálogos de archivos son los nativos de Windows (los de pywebview).
#
# Importante: pywebview publica los atributos y métodos SIN guion bajo, así
# que todo lo interno empieza por "_".
import json
import logging
import os
import subprocess
import sys
import threading
from pathlib import Path

logger = logging.getLogger(__name__)

APP_VERSION = "2.0.0-prototipo"
EXCEL_TYPES = ("Archivos de Excel (*.xlsx;*.xls)",)


class _Dialogs:
    """Diálogos nativos de pywebview (se reemplaza por uno falso en pruebas)."""

    def __init__(self, window):
        self._window = window

    def open_file(self, file_types=EXCEL_TYPES):
        import webview
        result = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=file_types)
        return _first(result)

    def save_file(self, suggested_name, file_types=("Archivo de Excel (*.xlsx)",)):
        import webview
        result = self._window.create_file_dialog(
            webview.FileDialog.SAVE, save_filename=suggested_name, file_types=file_types)
        return _first(result)


def _first(result):
    """pywebview devuelve str, tupla/lista o None según el diálogo y la versión."""
    if not result:
        return None
    if isinstance(result, (list, tuple)):
        return result[0] if result else None
    return str(result)


class ReportesApi:
    """Métodos que React puede llamar: window.pywebview.api.<metodo>(...)."""

    def __init__(self, log_dir=None):
        self._window = None
        self._dialogs = None
        self._log_dir = str(log_dir) if log_dir else ""
        self._busy = set()
        self._lock = threading.Lock()

    # ------------------------------------------------------------ interno
    def _attach(self, window, dialogs=None):
        self._window = window
        self._dialogs = dialogs or _Dialogs(window)

    def _emit(self, proceso, mensaje, porcentaje=None):
        """Envía un evento de progreso a React (no bloquea si falla)."""
        payload = {"proceso": proceso, "mensaje": str(mensaje), "porcentaje": porcentaje}
        logger.info("[%s] %s%s", proceso, mensaje,
                    f" ({porcentaje}%)" if porcentaje is not None else "")
        if self._window is None:
            return
        try:
            self._window.evaluate_js(
                f"window.__reportesEvent && window.__reportesEvent({json.dumps(payload)})")
        except Exception:  # la ventana pudo cerrarse: no romper el proceso
            logger.debug("No se pudo enviar el progreso a la interfaz", exc_info=True)

    def _run(self, proceso, trabajo):
        """Ejecuta un proceso con guard anti doble-ejecución y errores amigables."""
        with self._lock:
            if proceso in self._busy:
                return {"ok": False, "error": "Ya hay un proceso de este tipo en curso."}
            self._busy.add(proceso)
        try:
            return trabajo()
        except Exception as exc:  # noqa: BLE001 - se informa a la interfaz
            logger.exception("Falló el proceso '%s'", proceso)
            self._emit(proceso, f"Error: {exc}", 0)
            return {"ok": False, "error": str(exc), "log_dir": self._log_dir}
        finally:
            with self._lock:
                self._busy.discard(proceso)

    def _pedir_ruta_guardado(self, nombre_sugerido):
        ruta = self._dialogs.save_file(nombre_sugerido)
        if not ruta:
            return None
        if not ruta.lower().endswith(".xlsx"):
            ruta += ".xlsx"
        return ruta

    # ------------------------------------------------------------ generales
    def info(self):
        return {"version": APP_VERSION, "log_dir": self._log_dir}

    def seleccionar_excel(self):
        """Abre el diálogo nativo y devuelve {ruta, nombre} o None si se cancela."""
        ruta = self._dialogs.open_file()
        if not ruta:
            return None
        return {"ruta": ruta, "nombre": Path(ruta).name}

    def abrir_archivo(self, ruta):
        if ruta and os.path.exists(ruta):
            os.startfile(ruta)  # noqa: S606 - abre el Excel generado
            return True
        return False

    def abrir_carpeta(self, ruta):
        if not ruta:
            return False
        ruta = os.path.normpath(ruta)
        if os.path.isfile(ruta):
            subprocess.Popen(["explorer", "/select,", ruta])
            return True
        if os.path.isdir(ruta):
            os.startfile(ruta)  # noqa: S606
            return True
        return False

    # ------------------------------------------------------------ Convenios
    def generar_convenios(self, ruta_base):
        """Genera el reporte de Convenios (Bancolombia, Efecty, Ecollect)."""
        proceso = "convenios"

        def trabajo():
            if not ruta_base or not os.path.exists(ruta_base):
                return {"ok": False, "error": "Selecciona el archivo base de Convenios."}
            from src.services.convenios.convenios_service import ConveniosService
            service = ConveniosService()
            self._emit(proceso, "Iniciando proceso...", 0)
            bancolombia, efecty, ecollect = service.generate_report(
                ruta_base, lambda msg, pct: self._emit(proceso, msg, pct))

            self._emit(proceso, "Elige dónde guardar el reporte...", 90)
            destino = self._pedir_ruta_guardado(service.config.output_filename)
            if not destino:
                self._emit(proceso, "Guardado cancelado.", 0)
                return {"ok": False, "cancelado": True}

            self._emit(proceso, "Guardando archivo formateado...", 95)
            service.save_report(destino, bancolombia, efecty, ecollect)
            self._emit(proceso, "Reporte generado.", 100)

            def _resumen(df):
                marcadas = int((df["Observaciones"] != "").sum()) if "Observaciones" in df.columns else 0
                return {"filas": int(len(df)), "en_consultas": marcadas}

            return {"ok": True, "ruta": destino, "hojas": {
                "Bancolombia": _resumen(bancolombia),
                "Efecty": _resumen(efecty),
                "Ecollect": _resumen(ecollect),
            }}

        return self._run(proceso, trabajo)

    # ------------------------------------------------------------ Anticipos
    def generar_anticipos(self, ruta_base):
        """Genera el reporte de Anticipos (FINANSUEÑOS, ARPESOD, SIN CARTERA)."""
        proceso = "anticipos"

        def trabajo():
            if not ruta_base or not os.path.exists(ruta_base):
                return {"ok": False, "error": "Selecciona el archivo base de Anticipos."}
            from src.services.anticipos.anticipos_service import AnticiposService
            service = AnticiposService()
            self._emit(proceso, "Iniciando proceso...", 0)
            hojas = service.generate_report_data(
                ruta_base, lambda msg, pct: self._emit(proceso, msg, pct))

            self._emit(proceso, "Elige dónde guardar el reporte...", 90)
            destino = self._pedir_ruta_guardado(service.config.output_filename)
            if not destino:
                self._emit(proceso, "Guardado cancelado.", 0)
                return {"ok": False, "cancelado": True}

            service.save_report(destino, hojas, lambda msg, pct: self._emit(proceso, msg, pct))

            def _resumen(df):
                obs = df["OBSERVACIONES"].astype(str) if "OBSERVACIONES" in df.columns else None
                marcadas = int(obs.str.contains("INFORME DE CONSULTAS").sum()) if obs is not None else 0
                return {"filas": int(len(df)), "en_consultas": marcadas}

            return {"ok": True, "ruta": destino,
                    "hojas": {nombre: _resumen(df) for nombre, df in hojas.items()}}

        return self._run(proceso, trabajo)


def frontend_entry() -> str:
    """Ruta del index.html compilado (en el .exe va dentro de _internal)."""
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
        return str(base / "frontend_dist" / "index.html")
    return str(Path(__file__).resolve().parents[2] / "frontend" / "dist" / "index.html")
