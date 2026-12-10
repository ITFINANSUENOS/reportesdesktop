# src/services/ecollect/procesos_web_service.py
#
# Procesos de Ecollect SIN interfaz (los usa la interfaz web React).
#
# MOTIVO: en la app tkinter los dos flujos viven en EcollectController
# (iniciar_proceso_completo / iniciar_proceso_colaboradores), mezclados con
# filedialog y con mensajes de estado. Aquí se replican los MISMOS pasos,
# nombres de archivo y servicios, pero:
#   - la carpeta de destino se recibe ya elegida,
#   - los errores se lanzan como excepciones con el mismo texto,
#   - el avance se informa con un callback,
#   - se devuelve la lista de archivos generados.
# El filtrado/actualización del maestro de clientes se REUTILIZA del
# controlador (_filtrar_y_actualizar_maestro) mediante un adaptador de vista.
#
# IMPORTANTE: mientras convivan las dos interfaces, un cambio de lógica en
# EcollectController debe replicarse aquí.
import logging
import os

import pandas as pd

logger = logging.getLogger(__name__)


class _MainWindowAdapter:
    """Lo que el controlador espera en view.main_window."""

    def __init__(self, progress):
        self._progress = progress
        self._pct = 0

    def update_status(self, mensaje):
        self._progress(mensaje, self._pct)

    def update_progress(self, porcentaje):
        self._pct = porcentaje


class _VistaAdapter:
    def __init__(self, progress):
        self.main_window = _MainWindowAdapter(progress)


class EcollectProcesosService:
    def __init__(self, progress=None):
        self._progress_cb = progress or (lambda msg, pct: None)
        from src.controllers.ecollect_controller import EcollectController
        self._ctrl = EcollectController()
        self._ctrl.set_view(_VistaAdapter(self._progress_cb))

    def _progress(self, mensaje, pct):
        self._ctrl.view.main_window.update_progress(pct)
        self._progress_cb(mensaje, pct)

    @staticmethod
    def _carpeta_salida(base_dir):
        output_folder = os.path.join(base_dir, "planos-ecollect")
        os.makedirs(output_folder, exist_ok=True)
        return output_folder

    # ------------------------------------------------------------ clientes
    def proceso_clientes(self, vencimientos_paths, consulta_path, maestro_path, base_dir):
        if not vencimientos_paths or not consulta_path or not maestro_path:
            raise ValueError("Selecciona todos los archivos: Vencimientos, Ventas y Usuarios cargados.")
        ctrl = self._ctrl
        output_folder = self._carpeta_salida(base_dir)
        hoy = pd.Timestamp.now().strftime('%Y%m%d')
        archivos, advertencias = [], []

        self._progress("Paso 1/4: Procesando plano de cartera...", 25)
        df_cartera = ctrl.ecollect_service.process_vencimientos(vencimientos_paths)
        if df_cartera is None or df_cartera.empty:
            raise ValueError("No se encontraron datos para el plano de cartera.")
        ruta_cartera = os.path.join(output_folder, f"carga_cartera_{hoy}_10791 CLIENTES .txt")
        if not ctrl.plano_service.generar_archivo_plano(df_cartera, ruta_cartera):
            raise ValueError("Error al guardar el archivo de cartera.")
        archivos.append({"nombre": os.path.basename(ruta_cartera), "ruta": ruta_cartera, "filas": len(df_cartera)})

        self._progress("Paso 2/4: Cruzando datos de usuarios...", 50)
        df_usuarios_todos = ctrl.usuarios_service.crear_dataframe_usuarios(list(vencimientos_paths), consulta_path)
        if df_usuarios_todos is None or df_usuarios_todos.empty:
            raise ValueError("No se pudo generar la lista de usuarios.")

        self._progress("Paso 3/4: Filtrando clientes nuevos y actualizando maestro...", 70)
        df_usuarios_nuevos, df_excel_nuevos, total_nuevos = ctrl._filtrar_y_actualizar_maestro(
            df_usuarios_todos, maestro_path)

        if total_nuevos > 0:
            self._progress(f"Paso 4/4: Generando archivos de {total_nuevos} clientes nuevos...", 85)
            ruta_excel = os.path.join(output_folder, f"reporte_nuevos_clientes_{hoy}.xlsx")
            try:
                df_excel_nuevos.to_excel(ruta_excel, index=False)
                archivos.append({"nombre": os.path.basename(ruta_excel), "ruta": ruta_excel,
                                 "filas": len(df_excel_nuevos)})
            except Exception as e:  # igual que la app: no detiene el proceso
                logger.warning("No se pudo guardar el Excel de nuevos clientes: %s", e)
                advertencias.append(f"No se pudo guardar el Excel de nuevos clientes: {e}")

            self._progress("Paso 4/4: Generando plano de usuarios nuevos...", 90)
            ruta_usuarios = os.path.join(output_folder, f"USU10791_{hoy} CLIENTES NUEVOS.txt")
            if not ctrl.plano_service.generar_plano_usuarios(df_usuarios_nuevos, ruta_usuarios):
                raise ValueError("Error al generar el plano de usuarios nuevos.")
            archivos.append({"nombre": os.path.basename(ruta_usuarios), "ruta": ruta_usuarios,
                             "filas": len(df_usuarios_nuevos)})

        self._progress("Proceso de clientes completado.", 100)
        return {"carpeta": output_folder, "archivos": archivos, "advertencias": advertencias,
                "usuarios_totales": len(df_usuarios_todos), "clientes_nuevos": int(total_nuevos),
                "maestro_actualizado": total_nuevos > 0}

    # -------------------------------------------------------- colaboradores
    def proceso_colaboradores(self, colaboradores_path, base_dir):
        if not colaboradores_path:
            raise ValueError("Selecciona el archivo de Colaboradores.")
        ctrl = self._ctrl
        output_folder = self._carpeta_salida(base_dir)
        hoy = pd.Timestamp.now().strftime('%Y%m%d')
        archivos = []

        self._progress("Paso 1/2: Procesando cartera...", 40)
        df_cartera = ctrl.colaboradores_service.process_cartera(colaboradores_path)
        if df_cartera is None or df_cartera.empty:
            raise ValueError("No se encontraron datos en la hoja 'CARTERA'.")
        ruta_cartera = os.path.join(output_folder, f"carga_cartera_{hoy}_10791 COLAB.txt")
        if not ctrl.plano_service.generar_archivo_plano(df_cartera, ruta_cartera):
            raise ValueError("Error al guardar el archivo de cartera.")
        archivos.append({"nombre": os.path.basename(ruta_cartera), "ruta": ruta_cartera, "filas": len(df_cartera)})

        self._progress("Paso 2/2: Procesando usuarios...", 60)
        df_usuarios = ctrl.colaboradores_service.process_usuarios(colaboradores_path)
        if df_usuarios is None or df_usuarios.empty:
            raise ValueError("No se encontraron datos en la hoja 'USUARIOS'.")
        ruta_usuarios = os.path.join(output_folder, f"USU10791_{hoy} COLAB.txt")
        if not ctrl.plano_service.generar_plano_usuarios(df_usuarios, ruta_usuarios):
            raise ValueError("Error al generar el plano de usuarios.")
        archivos.append({"nombre": os.path.basename(ruta_usuarios), "ruta": ruta_usuarios, "filas": len(df_usuarios)})

        self._progress("Proceso de colaboradores completado.", 100)
        return {"carpeta": output_folder, "archivos": archivos, "advertencias": []}
