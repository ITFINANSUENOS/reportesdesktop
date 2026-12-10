# src/services/novedades/reporte_general_service.py
#
# Reporte General de Novedades SIN interfaz (lo usa la interfaz web React).
#
# MOTIVO: en la app tkinter toda esta orquestación vive dentro de
# NovedadesAnalisisController.procesar_archivos, mezclada con messagebox y
# filedialog. Aquí se replica el MISMO flujo paso a paso, pero:
#   - los errores se lanzan como excepciones (la interfaz decide cómo mostrarlos),
#   - el avance se informa con un callback,
#   - la ruta de salida la pide un callback (diálogo nativo de pywebview).
# Las funciones auxiliares (cargar/unir archivos, escribir la hoja de franjas)
# se REUTILIZAN del controlador para no duplicarlas.
#
# IMPORTANTE: mientras convivan las dos interfaces, un cambio de lógica en
# NovedadesAnalisisController.procesar_archivos debe replicarse aquí. Cuando se
# retire tkinter, este servicio queda como única fuente.
import datetime
import logging

import pandas as pd

from src.models.novedad_model import configuracion
from src.services.novedades.analisis_service import AnalisisService
from src.services.novedades.call_centers_service import CallCenterService
from src.services.novedades.franjas_service import ReporteFranjasService
from src.services.novedades.nomina_services import NominaService
from src.services.novedades.novedades_service import NovedadesService
from src.services.novedades.pagos_service import PagosService
from src.services.novedades.recaudo_service import RecaudoR91Service

logger = logging.getLogger(__name__)

ORDEN_COLUMNAS_ANALISIS = [
    'Empresa', 'Credito', 'Fecha_Desembolso', 'Factura_Venta', 'Fecha_Facturada',
    'Nombre_Producto', 'Cantidad_Producto', 'Obsequio', 'Cantidad_Obsequio',
    'Cedula_Cliente', 'Nombre_Cliente', 'Correo', 'Celular', 'Direccion', 'Barrio',
    'Nombre_Ciudad', 'Zona', 'Cobrador', 'Telefono_Cobrador', 'Zona_Cobro',
    'Call_Center_Apoyo', 'Nombre_Call_Center', 'Telefono_Call_Center', 'Regional_Cobro',
    'Gestor', 'Telefono_Gestor', 'Jefe_ventas', 'Celular_Jefe_Ventas', 'Codigo_Vendedor', 'Cedula_Vendedor',
    'Nombre_Vendedor', 'Celular_Vendedor', 'Vendedor_Activo', 'Zona_Venta', 'Lider_Zona', 'Celular_Lider_Zona', 'Codigo_Centro_Costos',
    'Regional_Venta', 'Codeudor1', 'Nombre_Codeudor1', 'Telefono_Codeudor1',
    'Ciudad_Codeudor1', 'Codeudor2', 'Nombre_Codeudor2', 'Telefono_Codeudor2',
    'Ciudad_Codeudor2', 'Valor_Desembolso', 'Total_Cuotas', 'Valor_Cuota',
    'Dias_Atraso', 'Franja_Meta', 'Franja_Cartera', 'Saldo_Capital', 'Saldo_Interes_Corriente',
    'Saldo_Avales', 'Meta_Intereses', 'Meta_General', 'Meta_Saldo', 'Meta_%', 'Meta_$',
    'Meta_T.R_%', 'Meta_T.R_$', 'Cuotas_Pagadas', 'Cuota_Vigente',
    'Fecha_Cuota_Vigente', 'Valor_Cuota_Vigente', 'Fecha_Cuota_Atraso',
    'Primera_Cuota_Mora', 'Fecha_Ultimo_Pago_Inicial', 'Rango_Ultimo_pago_Inicial',
    'Valor_Cuota_Atraso', 'Valor_Vencido', 'Fecha_Ultima_Novedad', 'Cantidad_Novedades', 'Fecha_Ultimo_pago', 'Rango_Ultimo_pago', 'Dias_Atraso_Final',
    'Franja_Meta_Final', 'Franja_Cartera_Final', 'Rodamiento', 'Rodamiento_Cartera',
    'Recaudo_Anticipado', 'Recaudo_Meta', 'Total_Recaudo', 'Total_Recaudo_Sin_Anti'
]
ORDEN_COLUMNAS_DETALLE = [
    'Empresa', 'Cedula_Cliente', 'Nombre_Cliente', 'Fecha_Novedad', 'Usuario_Novedad', 'Nombre_Usuario',
    'Telefono_Cliente', 'Celular_Cliente', 'Cargo_Usuario', 'Celular_Corporativo', 'Codigo_Novedad', 'Tipo_Novedad',
    'Novedad', 'Fecha_Compromiso', 'Valor'
]


class ReporteGeneralNovedadesService:
    def __init__(self, progress=None):
        self._progress = progress or (lambda msg, pct: None)
        # Reutiliza los auxiliares del controlador (no tocan la interfaz).
        from src.controllers.novedades_controller import NovedadesAnalisisController
        self._aux = NovedadesAnalisisController()

    def generar(self, rutas_novedades, ruta_base, rutas_analisis, rutas_r91, ruta_usuarios,
                rutas_call_center, calcular_nomina, ruta_nomina, pedir_ruta_salida):
        """Genera el reporte. Devuelve {'ruta', 'hojas'} o None si se canceló el guardado."""
        faltantes = [nombre for nombre, valor in (
            ("Reporte Base", ruta_base),
            ("Novedades", rutas_novedades),
            ("Análisis", rutas_analisis),
            ("R91", rutas_r91),
            ("Usuarios", ruta_usuarios),
        ) if not valor]
        if faltantes:
            raise ValueError("Debes seleccionar los siguientes archivos: " + ", ".join(faltantes) + ".")

        datos_nomina = None
        if calcular_nomina:
            if not ruta_nomina:
                raise ValueError("Seleccionaste 'Calcular nómina' pero no cargaste el archivo de nómina.")
            self._progress("Procesando archivo de nómina...", 5)
            errores = []
            datos_nomina = NominaService().procesar_archivo_nomina(ruta_nomina, on_error=errores.append)
            if datos_nomina is None:
                raise ValueError(errores[0] if errores else "No se pudo procesar el archivo de nómina.")

        # --- Cargar archivos ---
        self._progress("Cargando reporte base...", 10)
        df_base = self._aux._cargar_reporte_base(ruta_base, configuracion)
        if df_base is None or df_base.empty:
            raise ValueError("No se pudo cargar el reporte base correctamente.")

        self._progress("Cargando novedades, análisis, R91 y usuarios...", 20)
        df_novedades_unido = self._aux._cargar_y_unir_archivos(rutas_novedades, "NOVEDADES")
        df_analisis_unido = self._aux._cargar_y_unir_archivos(rutas_analisis, "ANALISIS")
        df_r91_unido = self._aux._cargar_y_unir_archivos(rutas_r91, "R91")
        df_usuarios_unido = self._aux._cargar_y_unir_archivos(ruta_usuarios, "USUARIOS")

        # --- Limpieza de llaves ---
        self._progress("Estandarizando llaves de cruce...", 30)
        if 'Cedula_Cliente' in df_base.columns:
            df_base['Cedula_Cliente'] = df_base['Cedula_Cliente'].astype(str).str.strip()
        if 'Cedula_Cliente' in df_novedades_unido.columns:
            df_novedades_unido['Cedula_Cliente'] = df_novedades_unido['Cedula_Cliente'].astype(str).str.strip()
        if not df_analisis_unido.empty:
            df_analisis_unido['Credito'] = df_analisis_unido['Tipo_Credito'].astype(str) + '-' + df_analisis_unido['Numero_Credito'].astype(str)
            df_analisis_unido['Credito'] = df_analisis_unido['Credito'].str.strip()
        if not df_r91_unido.empty:
            df_r91_unido['Credito'] = df_r91_unido['Tipo_Credito'].astype(str) + '-' + df_r91_unido['Numero_Credito'].astype(str)
            df_r91_unido['Credito'] = df_r91_unido['Credito'].str.strip()
        if 'Usuario_Novedad' in df_novedades_unido.columns:
            df_novedades_unido['Usuario_Novedad'] = df_novedades_unido['Usuario_Novedad'].astype(str).str.strip().str.lower()
        if not df_usuarios_unido.empty:
            df_usuarios_unido['Usuario_Novedad'] = df_usuarios_unido['Usuario_Novedad'].astype(str).str.strip().str.lower()

        # --- Novedades, rodamiento y recaudos ---
        self._progress("Aplicando novedades...", 40)
        df_base_enriquecido, df_novedades_detallado = NovedadesService(configuracion).aplicar_novedades(
            df_base, df_novedades_unido)
        df_novedades_detallado = pd.merge(df_novedades_detallado, df_usuarios_unido,
                                          on='Usuario_Novedad', how='left')
        for col in ['Usuario_Novedad', 'Nombre_Usuario', 'Cargo_Usuario']:
            if col in df_novedades_detallado.columns:
                df_novedades_detallado[col] = df_novedades_detallado[col].astype(str).str.upper()

        self._progress("Calculando rodamiento y recaudos...", 55)
        df_con_rodamiento = AnalisisService(configuracion).calcular_rodamiento(df_base_enriquecido, df_analisis_unido)
        df_recaudos = RecaudoR91Service().procesar_recaudos(df_r91_unido)
        df_final = pd.merge(df_con_rodamiento, df_recaudos, on='Credito', how='left')

        # --- Formateo final ---
        for col in ['Recaudo_Anticipado', 'Recaudo_Meta', 'Total_Recaudo']:
            if col in df_final.columns:
                df_final[col] = pd.to_numeric(df_final[col], errors='coerce').fillna(0)
        for col in ['Fecha_Desembolso', 'Fecha_Facturada', 'Fecha_Ultimo_pago']:
            if col in df_final.columns:
                df_final[col] = pd.to_datetime(df_final[col], errors='coerce').dt.date
        for col in ['Fecha_Cuota_Vigente', 'Fecha_Cuota_Atraso']:
            if col in df_final.columns:
                df_final[col] = df_final[col].apply(
                    lambda x: x.date() if isinstance(x, (pd.Timestamp, datetime.datetime)) else x)

        df_final = df_final[[c for c in ORDEN_COLUMNAS_ANALISIS if c in df_final.columns]]
        df_novedades_detallado = df_novedades_detallado[
            [c for c in ORDEN_COLUMNAS_DETALLE if c in df_novedades_detallado.columns]]

        # --- Reportes derivados ---
        self._progress("Generando reportes de franjas, pagos y call center...", 70)
        df_reporte_franjas = ReporteFranjasService().generar_reporte(df_final)
        df_reporte_pagos = PagosService().generar_reporte_pagos(df_final, datos_nomina)
        call_center = CallCenterService()
        df_reporte_call_centers = call_center.generar_reporte_call_center(df_final)
        df_reporte_llamadas = call_center.generar_reporte_llamadas(rutas_call_center, configuracion)
        df_reporte_mensajes = call_center.generar_reporte_mensajes(rutas_call_center, configuracion)

        # --- Guardar ---
        self._progress("Elige dónde guardar el reporte...", 90)
        ruta_salida = pedir_ruta_salida("Reporte_General.xlsx")
        if not ruta_salida:
            return None

        self._progress("Guardando el archivo Excel...", 95)
        hojas = {}
        with pd.ExcelWriter(ruta_salida, engine='openpyxl') as writer:
            df_final.to_excel(writer, sheet_name='Analisis_de_Cartera', index=False)
            hojas['Analisis_de_Cartera'] = len(df_final)
            df_novedades_detallado.to_excel(writer, sheet_name='Detalle_Novedades', index=False)
            hojas['Detalle_Novedades'] = len(df_novedades_detallado)
            self._aux._escribir_y_formatear_franjas(writer, df_reporte_franjas, 'Reporte_Franjas')
            hojas['Reporte_Franjas'] = len(df_reporte_franjas)
            if df_reporte_pagos is not None and not df_reporte_pagos.empty:
                self._aux._escribir_y_formatear_franjas(writer, df_reporte_pagos, 'Reporte_Pagos')
                hojas['Reporte_Pagos'] = len(df_reporte_pagos)
            for nombre, df in (('Reporte_Call_Centers', df_reporte_call_centers),
                               ('Reporte_Llamadas', df_reporte_llamadas),
                               ('Reporte_Mensajes', df_reporte_mensajes)):
                if df is not None and not df.empty:
                    df.to_excel(writer, sheet_name=nombre, index=False)
                    hojas[nombre] = len(df)

        self._progress("Reporte generado.", 100)
        return {"ruta": ruta_salida, "hojas": hojas}
