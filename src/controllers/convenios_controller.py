import logging
from tkinter import filedialog, messagebox

# MOTIVO (hilos): el cruce es pesado; corre en un hilo del TaskRunner y la UI
# (estado, diálogos) se canaliza al hilo principal.
from src.utils.task_runner import threaded
from src.services.convenios.convenios_service import ConveniosService

logger = logging.getLogger(__name__)

class ConveniosController:
    def __init__(self, view):
        self.view = view
        self.service = ConveniosService()

    def set_view(self, view):
        """
        Guarda una referencia a la vista para que el controlador 
        pueda comunicarse con ella (ej. para actualizar un mensaje de estado).
        """
        self.view = view    
        
    @threaded("convenios")
    def start_report_generation(self, input_path):
        try:
            # MOTIVO (progreso global): reinicia la barra única al iniciar.
            self.view.update_display("Iniciando proceso...", 0)
            # 1. Llamar al servicio para que genere los datos
            # IMPORTANTE: recibimos 4 DataFrames (Wompi vacío si no hay hoja PAGOS WOMPI)
            df_bancolombia, df_efecty, df_ecollect, df_wompi = self.service.generate_report(
                input_path, 
                self.view.update_display
            )
            
            # 2. Pedir la ruta de guardado
            output_path = filedialog.asksaveasfilename(
                title="Guardar Reporte Financiero como...",
                initialfile=self.service.config.output_filename,
                defaultextension=".xlsx"
            )
            if not output_path:
                self.view.update_display("Guardado cancelado.", 0)
                return

            # 3. Llamar al servicio para que guarde los datos
            self.view.update_display("Guardando archivo formateado...", 95)
            
            # Pasamos los 4 dataframes al método save_report
            self.service.save_report(output_path, df_bancolombia, df_efecty, df_ecollect, df_wompi)
            
            messagebox.showinfo("Éxito", f"Reporte Financiero (Bancolombia, Efecty, Ecollect, Wompi) generado en:\n{output_path}")

        except Exception as e:
            logger.exception("Error en el reporte de Convenios")
            messagebox.showerror("Error", f"Ocurrió un error en el reporte financiero: {str(e)}")
        finally:
            if hasattr(self.view, 'update_status'):
                self.view.update_status("Proceso finalizado.")