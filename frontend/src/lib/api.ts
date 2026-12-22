// Puente con Python (pywebview expone window.pywebview.api).
// En un navegador normal (npm run dev sin pywebview) se usa una simulación,
// para poder diseñar la interfaz sin abrir la app de escritorio.

export type ArchivoSeleccionado = { ruta: string; nombre: string };

/** 'tipo' = tipo de Base Mensual que la app reconoce por el NOMBRE (null si no lo reconoce). */
export type ArchivoTipado = ArchivoSeleccionado & { tipo: string | null };

export type DatosNovedades = {
  base: string;
  novedades: string[];
  analisis: string[];
  r91: string[];
  usuarios: string[];
  call_center: string[];
  calcular_nomina: boolean;
  nomina: string;
};

export type ResumenHoja = { filas: number; en_consultas: number };

export type ResultadoProceso =
  | { ok: true; ruta: string; hojas: Record<string, ResumenHoja>; notas?: string[]; advertencia?: string; es_carpeta?: boolean }
  | { ok: false; cancelado?: boolean; error?: string; log_dir?: string };

export type EventoProgreso = {
  proceso: string;
  mensaje: string;
  porcentaje: number | null;
};

export interface ReportesApi {
  info(): Promise<{ version: string; log_dir: string }>;
  seleccionar_excel(): Promise<ArchivoSeleccionado | null>;
  seleccionar_archivo(tipo: "excel" | "txt"): Promise<ArchivoSeleccionado | null>;
  seleccionar_archivos(multiple: boolean): Promise<ArchivoTipado[]>;
  generar_convenios(ruta: string): Promise<ResultadoProceso>;
  generar_anticipos(ruta: string): Promise<ResultadoProceso>;
  generar_base_mensual(
    archivos: Record<string, string[]>,
    modo_actualizacion: boolean,
    ruta_base_anterior: string | null,
    fecha_inicio: string | null,
    fecha_fin: string | null,
  ): Promise<ResultadoProceso>;
  generar_novedades(datos: DatosNovedades): Promise<ResultadoProceso>;
  generar_centrales(
    central: "datacredito" | "cifin",
    empresa: "arpesod" | "finansueños",
    ruta_plano: string,
    ruta_correcciones: string,
  ): Promise<ResultadoProceso>;
  generar_ecollect_clientes(vencimientos: string[], ventas: string, maestro: string): Promise<ResultadoProceso>;
  generar_ecollect_colaboradores(colaboradores: string): Promise<ResultadoProceso>;
  abrir_archivo(ruta: string): Promise<boolean>;
  abrir_carpeta(ruta: string): Promise<boolean>;
}

declare global {
  interface Window {
    pywebview?: { api: ReportesApi };
    __reportesEvent?: (e: EventoProgreso) => void;
  }
}

const listeners = new Set<(e: EventoProgreso) => void>();
window.__reportesEvent = (e) => listeners.forEach((fn) => fn(e));

export function onProgreso(fn: (e: EventoProgreso) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let apiPromise: Promise<ReportesApi> | null = null;

/** Espera a que pywebview inyecte la API (o usa la simulación tras 1,5 s). */
export function getApi(): Promise<ReportesApi> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve) => {
    if (window.pywebview?.api) return resolve(window.pywebview.api);
    const timer = setTimeout(() => resolve(mockApi), 1500);
    window.addEventListener("pywebviewready", () => {
      clearTimeout(timer);
      resolve(window.pywebview!.api);
    });
  });
  return apiPromise;
}

export const esVistaPrevia = () => !window.pywebview;

// ---------------------------------------------------------------- simulación
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function simularProceso(proceso: string, hojas: Record<string, ResumenHoja>): Promise<ResultadoProceso> {
  const pasos: [string, number][] = [
    ["Cargando y filtrando datos...", 10],
    ["Preparando datos...", 30],
    ["Procesando pagos...", 60],
    ["Guardando archivo formateado...", 95],
    ["Reporte generado.", 100],
  ];
  for (const [mensaje, porcentaje] of pasos) {
    window.__reportesEvent?.({ proceso, mensaje, porcentaje });
    await esperar(450);
  }
  return { ok: true, ruta: `C:\\Reportes\\reporte_${proceso}.xlsx`, hojas };
}

const mockApi: ReportesApi = {
  info: async () => ({ version: "vista previa", log_dir: "" }),
  seleccionar_excel: async () => ({ ruta: "C:\\Datos\\BASE GENERAL.xlsx", nombre: "BASE GENERAL.xlsx" }),
  generar_convenios: (r) =>
    r
      ? simularProceso("convenios", {
          Bancolombia: { filas: 95, en_consultas: 7 },
          Efecty: { filas: 109, en_consultas: 2 },
          Ecollect: { filas: 0, en_consultas: 0 },
          Wompi: { filas: 31, en_consultas: 1 },
        })
      : Promise.resolve({ ok: false, error: "Selecciona el archivo base." }),
  generar_anticipos: (r) =>
    r
      ? simularProceso("anticipos", {
          "FINANSUEÑOS": { filas: 42, en_consultas: 3 },
          ARPESOD: { filas: 57, en_consultas: 1 },
          "SIN CARTERA": { filas: 8, en_consultas: 0 },
        })
      : Promise.resolve({ ok: false, error: "Selecciona el archivo base." }),
  seleccionar_archivos: async (multiple) => {
    const ejemplos = ["R91 ARPESOD.xlsx", "R91 FINANSUENOS.xlsx", "ANALISIS ARP.xlsx"];
    const nombres = multiple ? ejemplos.slice(0, 2) : [ejemplos[0]];
    return nombres.map((nombre) => ({ ruta: `C:\\Datos\\${nombre}`, nombre, tipo: tipoSimulado(nombre) }));
  },
  generar_base_mensual: (archivos) =>
    Object.values(archivos).some((l) => l.length)
      ? simularProceso("base_mensual", {
          "Reporte Final": { filas: 48210, en_consultas: 0 },
          Negativos: { filas: 37, en_consultas: 0 },
          Correcciones: { filas: 112, en_consultas: 0 },
        })
      : Promise.resolve({ ok: false, error: "Selecciona al menos un archivo para procesar." }),
  generar_novedades: () =>
    simularProceso("novedades", {
      Analisis_de_Cartera: { filas: 48210, en_consultas: 0 },
      Detalle_Novedades: { filas: 9314, en_consultas: 0 },
      Reporte_Franjas: { filas: 64, en_consultas: 0 },
    }),
  seleccionar_archivo: async (tipo) => {
    const nombre = tipo === "txt" ? "PLANO_NOVIEMBRE.txt" : "Correcciones.xlsx";
    return { ruta: `C:\\Datos\\${nombre}`, nombre };
  },
  generar_centrales: async (central, empresa) => {
    const r = await simularProceso(`${central}_${empresa}`, { Registros: { filas: 23418, en_consultas: 0 } });
    return r.ok ? { ...r, notas: ["El archivo de correcciones se actualiza; respaldo previo en: C:\\Datos\\Correcciones.xlsx.bak"] } : r;
  },
  generar_ecollect_clientes: async () => {
    const r = await simularProceso("ecollect_clientes", {
      "carga_cartera_20261210_10791 CLIENTES .txt": { filas: 18342, en_consultas: 0 },
      "reporte_nuevos_clientes_20261210.xlsx": { filas: 214, en_consultas: 0 },
      "USU10791_20261210 CLIENTES NUEVOS.txt": { filas: 214, en_consultas: 0 },
    });
    return r.ok
      ? {
          ...r,
          ruta: "C:\\Reportes\\planos-ecollect",
          es_carpeta: true,
          notas: [
            "Usuarios encontrados: 9120. Clientes nuevos: 214.",
            "El archivo de usuarios cargados (maestro) se actualizó; respaldo previo en .bak.",
          ],
        }
      : r;
  },
  generar_ecollect_colaboradores: async () => {
    const r = await simularProceso("ecollect_colaboradores", {
      "carga_cartera_20261210_10791 COLAB.txt": { filas: 86, en_consultas: 0 },
      "USU10791_20261210 COLAB.txt": { filas: 41, en_consultas: 0 },
    });
    return r.ok ? { ...r, ruta: "C:\\Reportes\\planos-ecollect", es_carpeta: true } : r;
  },
  abrir_archivo: async () => true,
  abrir_carpeta: async () => true,
};

function tipoSimulado(nombre: string): string | null {
  const n = nombre.toUpperCase();
  for (const t of ["R91", "ANALISIS", "VENCIMIENTOS", "R03", "SC04", "FNZ001", "FNZ003", "CRTMPCONSULTA1"])
    if (n.includes(t)) return t;
  return null;
}
