# src/utils/logging_setup.py
#
# Sistema de logs de la aplicación.
#
# MOTIVO: antes la app usaba ~250 print() y en el .exe ("--windowed") no hay
# consola, así que esos mensajes se perdían (o, peor, sys.stdout era None y un
# print podía romper un hilo). Ahora todo el código usa el módulo estándar
# `logging` (logger = logging.getLogger(__name__)) y aquí se configura UNA vez:
#
#   - %LOCALAPPDATA%/app-reportes/logs/app.log      -> todo (INFO+), rotativo.
#   - %LOCALAPPDATA%/app-reportes/logs/errores.log  -> solo errores (ERROR+).
#   - Consola (solo en desarrollo, cuando existe).
#
# Además se capturan las excepciones no controladas (hilo principal, hilos
# worker y callbacks de tkinter) para que siempre quede el traceback.
import logging
import os
import sys
import threading
from logging.handlers import RotatingFileHandler
from pathlib import Path

LOG_FORMAT = "%(asctime)s %(levelname)-8s [%(threadName)s] %(name)s: %(message)s"
_MAX_BYTES = 5 * 1024 * 1024  # 5 MB por archivo
_BACKUPS = 5

logger = logging.getLogger(__name__)
_CONFIGURED_DIR = None


def default_log_dir() -> Path:
    """Carpeta de logs: %LOCALAPPDATA%/app-reportes/logs (o junto al .exe si no existe)."""
    local = os.environ.get("LOCALAPPDATA")
    if local:
        return Path(local) / "app-reportes" / "logs"
    return Path.cwd() / "app-reportes" / "logs"


def _file_handler(path: Path, level: int) -> logging.Handler:
    handler = RotatingFileHandler(path, maxBytes=_MAX_BYTES, backupCount=_BACKUPS,
                                  encoding="utf-8", delay=True)
    handler.setLevel(level)
    handler.setFormatter(logging.Formatter(LOG_FORMAT))
    return handler


def init_logging(log_dir=None, level=logging.INFO) -> Path:
    """
    Configura el logging de toda la app. Es idempotente: llamarlo de nuevo no
    duplica handlers.

    - Desarrollo (hay consola): log a archivo + consola en UTF-8.
    - Empaquetado --windowed (sys.stdout es None): log a archivo y se redirige
      stdout/stderr a un archivo para que ningún print de terceros rompa la app.
    """
    global _CONFIGURED_DIR
    log_dir = Path(log_dir) if log_dir else default_log_dir()
    if _CONFIGURED_DIR == log_dir:
        return log_dir
    log_dir.mkdir(parents=True, exist_ok=True)

    windowed = sys.stdout is None or sys.stderr is None
    if windowed:
        # Salida de librerías de terceros (o warnings) que no usan logging.
        stray = open(log_dir / "salida.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = stray
        sys.stderr = stray
    else:
        # La consola de Windows puede ser cp1252 y un mensaje con emoji
        # lanzaría UnicodeEncodeError: se fuerza UTF-8 con sustitución.
        for stream in (sys.stdout, sys.stderr):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except (AttributeError, ValueError):
                pass

    root = logging.getLogger()
    for h in list(root.handlers):
        root.removeHandler(h)
        h.close()
    root.setLevel(level)
    root.addHandler(_file_handler(log_dir / "app.log", level))
    root.addHandler(_file_handler(log_dir / "errores.log", logging.ERROR))
    if not windowed:
        console = logging.StreamHandler(sys.stderr)
        console.setLevel(level)
        console.setFormatter(logging.Formatter("%(levelname)-8s %(name)s: %(message)s"))
        root.addHandler(console)

    # Librerías ruidosas: solo avisos.
    for noisy in ("PIL", "matplotlib", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    logging.captureWarnings(True)

    # Excepciones no controladas en el hilo principal.
    def _excepthook(exc_type, exc_value, exc_tb):
        if issubclass(exc_type, KeyboardInterrupt):
            sys.__excepthook__(exc_type, exc_value, exc_tb)
            return
        logger.critical("Excepción no controlada", exc_info=(exc_type, exc_value, exc_tb))

    # Excepciones no controladas en hilos.
    def _thread_excepthook(args):
        if issubclass(args.exc_type, SystemExit):
            return
        logger.critical("Excepción no controlada en el hilo %s",
                        getattr(args.thread, "name", "?"),
                        exc_info=(args.exc_type, args.exc_value, args.exc_traceback))

    sys.excepthook = _excepthook
    threading.excepthook = _thread_excepthook

    _CONFIGURED_DIR = log_dir
    logger.info("Logging iniciado. Carpeta de logs: %s", log_dir)
    return log_dir


def install_tk_exception_logger(root) -> None:
    """Registra en el log los errores de callbacks de tkinter (botones, after...).

    MOTIVO: tkinter atrapa esas excepciones y solo las imprime en stderr, así
    que en el .exe se perdían.
    """
    def _report(exc_type, exc_value, exc_tb):
        logger.error("Error en un callback de la interfaz",
                     exc_info=(exc_type, exc_value, exc_tb))

    root.report_callback_exception = _report


def log_exception_to_file(log_dir, exc: Exception) -> str:
    """Registra una excepción en el log y devuelve la carpeta (para mostrarla al usuario)."""
    logger.error("Error inesperado", exc_info=(type(exc), exc, exc.__traceback__))
    return str(Path(log_dir) if log_dir else (_CONFIGURED_DIR or default_log_dir()))
