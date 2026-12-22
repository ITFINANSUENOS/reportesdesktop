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

APP_VERSION = "2.0.1"
EXCEL_TYPES = ("Archivos de Excel (*.xlsx;*.xlsm;*.xls)",)
# MOTIVO (seguridad): abrir_archivo solo abre reportes, no programas ni scripts.
EXTENSIONES_ABRIBLES = {".xlsx", ".xlsm", ".xls", ".txt", ".csv"}
TXT_TYPES = ("Archivos de texto (*.txt)", "Todos los archivos (*.*)")
TIPOS_DIALOGO = {"excel": EXCEL_TYPES, "txt": TXT_TYPES}


class _Dialogs:
    """Diálogos nativos de pywebview (se reemplaza por uno falso en pruebas)."""

    def __init__(self, window):
        self._window = window

    def open_file(self, file_types=EXCEL_TYPES):
        return _first(self.open_files(False, file_types))

    def open_files(self, multiple=True, file_types=EXCEL_TYPES):
        import webview
        result = self._window.create_file_dialog(
            webview.FileDialog.OPEN, allow_multiple=multiple, file_types=file_types)
        if not result:
            return []
        return [str(r) for r in (result if isinstance(result, (list, tuple)) else [result])]

    def save_file(self, suggested_name, file_types=("Archivo de Excel (*.xlsx)",)):
        import webview
        result = self._window.create_file_dialog(
            webview.FileDialog.SAVE, save_filename=suggested_name, file_types=file_types)
        return _first(result)

    def pick_folder(self):
        import webview
        return _first(self._window.create_file_dialog(webview.FileDialog.FOLDER))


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

    def seleccionar_archivo(self, tipo="excel"):
        """Un archivo del tipo indicado ('excel' o 'txt'). {ruta, nombre} o None."""
        ruta = self._dialogs.open_file(TIPOS_DIALOGO.get(tipo, EXCEL_TYPES))
        return {"ruta": ruta, "nombre": Path(ruta).name} if ruta else None

    def seleccionar_archivos(self, multiple=False):
        """Diálogo nativo (uno o varios). Devuelve [{ruta, nombre, tipo}].

        'tipo' es el tipo de archivo de Base Mensual que la app reconoce por el
        NOMBRE (R91, ANALISIS, SC04...), o None si no lo reconoce: la interfaz
        lo usa para avisar antes de procesar (un archivo no reconocido se omite).
        """
        rutas = self._dialogs.open_files(bool(multiple))
        return [{"ruta": r, "nombre": Path(r).name, "tipo": _tipo_base_mensual(Path(r).name)}
                for r in rutas]

    def abrir_archivo(self, ruta):
        """Abre un reporte generado. Solo Excel/texto: nunca ejecutables."""
        if not ruta or not os.path.isfile(ruta):
            return False
        if Path(ruta).suffix.lower() not in EXTENSIONES_ABRIBLES:
            logger.warning("abrir_archivo rechazado (extensión no permitida): %s", ruta)
            return False
        os.startfile(ruta)  # noqa: S606 - abre el reporte generado
        return True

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
        """Genera el reporte de Convenios (Bancolombia, Efecty, Ecollect y Wompi opcional)."""
        proceso = "convenios"

        def trabajo():
            if not ruta_base or not os.path.exists(ruta_base):
                return {"ok": False, "error": "Selecciona el archivo base de Convenios."}
            from src.services.convenios.convenios_service import ConveniosService
            service = ConveniosService()
            self._emit(proceso, "Iniciando proceso...", 0)
            bancolombia, efecty, ecollect, wompi = service.generate_report(
                ruta_base, lambda msg, pct: self._emit(proceso, msg, pct))

            self._emit(proceso, "Elige dónde guardar el reporte...", 90)
            destino = self._pedir_ruta_guardado(service.config.output_filename)
            if not destino:
                self._emit(proceso, "Guardado cancelado.", 0)
                return {"ok": False, "cancelado": True}

            self._emit(proceso, "Guardando archivo formateado...", 95)
            service.save_report(destino, bancolombia, efecty, ecollect, wompi)
            self._emit(proceso, "Reporte generado.", 100)

            def _resumen(df):
                marcadas = int((df["Observaciones"] != "").sum()) if "Observaciones" in df.columns else 0
                return {"filas": int(len(df)), "en_consultas": marcadas}

            hojas = {
                "Bancolombia": _resumen(bancolombia),
                "Efecty": _resumen(efecty),
                "Ecollect": _resumen(ecollect),
            }
            # Wompi solo aparece si la base trae la hoja PAGOS WOMPI con pagos.
            if not wompi.empty:
                hojas["Wompi"] = _resumen(wompi)
            return {"ok": True, "ruta": destino, "hojas": hojas}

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


    # ------------------------------------------------------------ Base Mensual
    def generar_base_mensual(self, archivos, modo_actualizacion=False, ruta_base_anterior=None,
                             fecha_inicio=None, fecha_fin=None):
        """Reporte Base. 'archivos' = {tipo: [rutas]}; fechas en DD/MM/AAAA (o vacías)."""
        proceso = "base_mensual"

        def trabajo():
            rutas = [r for lista in (archivos or {}).values() for r in (lista or []) if r]
            if not rutas:
                return {"ok": False, "error": "Selecciona al menos un archivo para procesar."}
            if modo_actualizacion and not ruta_base_anterior:
                return {"ok": False, "error": "En modo actualización debes seleccionar el reporte base del mes anterior."}
            from src.services.base.processing_orchestrator_service import ProcessingOrchestratorService
            from src.services.base.file_handler_service import FileHandlerService

            self._emit(proceso, "Iniciando proceso...", 0)
            resultado = ProcessingOrchestratorService(
                progress_callback=lambda msg, pct: self._emit(proceso, msg, pct)
            ).execute_processing(
                file_paths=rutas,
                update_mode=bool(modo_actualizacion),
                base_report_path=ruta_base_anterior or None,
                start_date=fecha_inicio or None,
                end_date=fecha_fin or None,
            )

            self._emit(proceso, "Elige dónde guardar el reporte...", 90)
            destino = self._pedir_ruta_guardado("Reporte_Base.xlsx")
            if not destino:
                self._emit(proceso, "Guardado cancelado.", 0)
                return {"ok": False, "cancelado": True}

            self._emit(proceso, "Guardando archivo...", 95)
            FileHandlerService().save_report_to_excel(destino, resultado)
            self._emit(proceso, "Reporte generado.", 100)
            nombres = {"reporte_final": "Reporte Final", "reporte_negativos": "Negativos",
                       "reporte_correcciones": "Correcciones"}
            hojas = {nombres.get(k, k): {"filas": int(len(df)) if df is not None else 0, "en_consultas": 0}
                     for k, df in resultado.items()}
            return {"ok": True, "ruta": destino, "hojas": hojas}

        return self._run(proceso, trabajo)

    def generar_novedades(self, datos):
        """Reporte Novedades. 'datos' trae las rutas y opciones de la página."""
        proceso = "novedades"
        datos = datos or {}

        def trabajo():
            from src.services.novedades.reporte_general_service import ReporteGeneralNovedadesService
            self._emit(proceso, "Iniciando proceso...", 0)
            servicio = ReporteGeneralNovedadesService(
                progress=lambda msg, pct: self._emit(proceso, msg, pct))
            resultado = servicio.generar(
                rutas_novedades=datos.get("novedades") or [],
                ruta_base=datos.get("base") or "",
                rutas_analisis=datos.get("analisis") or [],
                rutas_r91=datos.get("r91") or [],
                ruta_usuarios=datos.get("usuarios") or [],
                rutas_call_center=datos.get("call_center") or [],
                calcular_nomina=bool(datos.get("calcular_nomina")),
                ruta_nomina=datos.get("nomina") or "",
                pedir_ruta_salida=self._pedir_ruta_guardado,
            )
            if resultado is None:
                self._emit(proceso, "Guardado cancelado.", 0)
                return {"ok": False, "cancelado": True}
            return {"ok": True, "ruta": resultado["ruta"],
                    "hojas": {k: {"filas": int(v), "en_consultas": 0} for k, v in resultado["hojas"].items()}}

        return self._run(proceso, trabajo)


    # ------------------------------------------------------ Centrales de riesgo
    def generar_centrales(self, central, empresa, ruta_plano, ruta_correcciones):
        """Datacrédito o CIFIN para ARPESOD o FINANSUEÑOS.

        Reutiliza el '_procesar' de los controladores actuales (no tocan la
        interfaz salvo la 'vista', que aquí es un adaptador que envía el progreso
        a React). Igual que en la app actual: se pide dónde guardar, se respalda
        el Excel de correcciones (.bak, porque el servicio lo actualiza en sitio)
        y luego se procesa.
        """
        central = (central or "").lower()
        empresa = (empresa or "").lower()
        proceso = f"{central}_{empresa}"

        def trabajo():
            if central not in ("datacredito", "cifin"):
                return {"ok": False, "error": f"Central no válida: {central}"}
            if empresa not in ("arpesod", "finansueños"):
                return {"ok": False, "error": f"Empresa no válida: {empresa}"}
            if not ruta_plano or not ruta_correcciones:
                return {"ok": False, "error": "Selecciona el archivo plano y el archivo de correcciones."}
            for ruta in (ruta_plano, ruta_correcciones):
                if not os.path.isfile(ruta):
                    return {"ok": False, "error": f"No se encontró el archivo: {ruta}"}

            nombre = "Datacredito" if central == "datacredito" else "CIFIN"
            destino = self._pedir_ruta_guardado(f"Reporte_{nombre}_{empresa.upper()}.xlsx")
            if not destino:
                return {"ok": False, "cancelado": True}

            from src.utils.file_utils import backup_file
            respaldo = backup_file(ruta_correcciones)
            self._emit(proceso, f"Iniciando proceso {nombre}...", 5)

            if central == "datacredito":
                from src.controllers.datacredito_controller import DataCreditoController
                controlador = DataCreditoController()
            else:
                from src.controllers.cifin_contoller import CifinController
                controlador = CifinController()
            controlador.set_empresa_actual(empresa)
            controlador._procesar(_VistaProgreso(self, proceso), ruta_plano, ruta_correcciones, destino)

            df = controlador.model.df
            filas = int(len(df)) if df is not None else 0
            self._emit(proceso, "Reporte generado.", 100)
            resultado = {"ok": True, "ruta": destino,
                         "hojas": {"Registros": {"filas": filas, "en_consultas": 0}},
                         "notas": []}
            if respaldo:
                resultado["notas"].append(
                    f"El archivo de correcciones se actualiza; respaldo previo en: {respaldo}")
            if filas == 0:
                resultado["advertencia"] = ("El reporte quedó vacío (0 registros). Revisa que el "
                                            "archivo plano sea el correcto para esta empresa.")
            return resultado

        return self._run(proceso, trabajo)


    # ------------------------------------------------------------- Ecollect
    def _ecollect(self, proceso, ejecutar, faltan=None):
        """Valida, pide la carpeta destino (se crea 'planos-ecollect' dentro) y ejecuta."""
        def trabajo():
            if faltan:
                return {"ok": False, "error": faltan}
            base_dir = self._dialogs.pick_folder()
            if not base_dir:
                return {"ok": False, "cancelado": True}
            from src.services.ecollect.procesos_web_service import EcollectProcesosService
            servicio = EcollectProcesosService(progress=lambda msg, pct: self._emit(proceso, msg, pct))
            self._emit(proceso, "Iniciando proceso...", 0)
            r = ejecutar(servicio, base_dir)
            notas = []
            if "clientes_nuevos" in r:
                notas.append(f"Usuarios encontrados: {r['usuarios_totales']}. Clientes nuevos: {r['clientes_nuevos']}.")
                notas.append("El archivo de usuarios cargados (maestro) se actualizó; respaldo previo en .bak."
                             if r["maestro_actualizado"] else
                             "No hubo clientes nuevos: el maestro no se modificó y solo se generó el plano de cartera.")
            resultado = {"ok": True, "ruta": r["carpeta"], "es_carpeta": True,
                         "hojas": {a["nombre"]: {"filas": int(a["filas"]), "en_consultas": 0} for a in r["archivos"]},
                         "notas": notas}
            if r["advertencias"]:
                resultado["advertencia"] = " ".join(r["advertencias"])
            return resultado
        return self._run(proceso, trabajo)

    def generar_ecollect_clientes(self, vencimientos, ventas, maestro):
        """Planos de clientes: cartera + usuarios nuevos (actualiza el maestro)."""
        faltan = [n for n, v in (("Vencimientos", vencimientos), ("Ventas", ventas),
                                 ("Usuarios cargados", maestro)) if not v]
        return self._ecollect("ecollect_clientes", lambda s, d: s.proceso_clientes(
            list(vencimientos or []), ventas or "", maestro or "", d),
            faltan=("Selecciona: " + ", ".join(faltan) + ".") if faltan else None)

    def generar_ecollect_colaboradores(self, colaboradores):
        """Planos de colaboradores (hojas CARTERA y USUARIOS)."""
        return self._ecollect("ecollect_colaboradores", lambda s, d: s.proceso_colaboradores(colaboradores or "", d),
                              faltan=None if colaboradores else "Selecciona el archivo de Colaboradores.")


class _VistaProgreso:
    """Imita la vista tkinter que esperan los controladores de centrales."""

    def __init__(self, api, proceso):
        self._api, self._proceso, self._pct = api, proceso, 5

    def update_status(self, mensaje):
        self._api._emit(self._proceso, mensaje, self._pct)

    def report_progress(self, porcentaje):
        self._pct = porcentaje
        self._api._emit(self._proceso, "Procesando...", porcentaje)


def _tipo_base_mensual(nombre_archivo):
    """Tipo que Base Mensual detecta por el nombre del archivo (o None)."""
    try:
        from src.models.base_model import configuracion
        from src.services.base.dataloader_service import DataLoaderService
        return DataLoaderService(configuracion)._get_file_type(nombre_archivo)
    except Exception:  # noqa: BLE001 - la detección es solo informativa
        logger.debug("No se pudo detectar el tipo de %s", nombre_archivo, exc_info=True)
        return None


def frontend_entry() -> str:
    """Ruta del index.html compilado (en el .exe va dentro de _internal)."""
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
        return str(base / "frontend_dist" / "index.html")
    return str(Path(__file__).resolve().parents[2] / "frontend" / "dist" / "index.html")
