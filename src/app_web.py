# src/app_web.py
#
# Punto de entrada de la NUEVA interfaz (React dentro de una ventana nativa
# con pywebview / WebView2). La app tkinter (src/app.py) sigue intacta.
#
# Uso en desarrollo:
#   1) cd frontend && npm run build        -> genera frontend/dist
#      python src/app_web.py
#   2) Con recarga en caliente:
#      cd frontend && npm run dev          (en otra terminal)
#      set REPORTES_DEV_URL=http://localhost:5173 && python src/app_web.py
#   REPORTES_DEBUG=1 abre las herramientas de desarrollador (F12).
import os
import sys
from pathlib import Path

if not getattr(sys, "frozen", False):
    _ROOT = Path(__file__).resolve().parent.parent
    if str(_ROOT) not in sys.path:
        sys.path.insert(0, str(_ROOT))

from src.utils.logging_setup import init_logging  # noqa: E402

LOG_DIR = init_logging()

import logging  # noqa: E402

import webview  # noqa: E402

from src.api.bridge import ReportesApi, frontend_entry  # noqa: E402

logger = logging.getLogger(__name__)


def main():
    api = ReportesApi(log_dir=LOG_DIR)
    url = os.environ.get("REPORTES_DEV_URL") or frontend_entry()
    if not url.startswith("http") and not os.path.exists(url):
        raise FileNotFoundError(
            f"No se encontró la interfaz compilada en {url}. Ejecuta 'npm run build' en frontend/.")

    window = webview.create_window(
        "Reportes Financieros",
        url,
        js_api=api,
        width=1280,
        height=820,
        min_size=(1024, 680),
        background_color="#F6F7FB",
    )
    api._attach(window)
    logger.info("Abriendo interfaz web desde %s", url)
    # http_server=True: sirve dist/ por HTTP local (los <script type=module>
    # no cargan desde file://).
    webview.start(http_server=True, debug=os.environ.get("REPORTES_DEBUG") == "1",
                  gui="edgechromium")
    logger.info("Aplicación web finalizada")


if __name__ == "__main__":
    main()
