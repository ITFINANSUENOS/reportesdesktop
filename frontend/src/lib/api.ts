// Puente con Python (pywebview expone window.pywebview.api).
// En un navegador normal (npm run dev sin pywebview) se usa una simulación,
// para poder diseñar la interfaz sin abrir la app de escritorio.

export type ArchivoSeleccionado = { ruta: string; nombre: string };

export type ResumenHoja = { filas: number; en_consultas: number };

export type ResultadoProceso =
  | { ok: true; ruta: string; hojas: Record<string, ResumenHoja> }
  | { ok: false; cancelado?: boolean; error?: string; log_dir?: string };

export type EventoProgreso = {
  proceso: string;
  mensaje: string;
  porcentaje: number | null;
};

export interface ReportesApi {
  info(): Promise<{ version: string; log_dir: string }>;
  seleccionar_excel(): Promise<ArchivoSeleccionado | null>;
  generar_convenios(ruta: string): Promise<ResultadoProceso>;
  generar_anticipos(ruta: string): Promise<ResultadoProceso>;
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
  abrir_archivo: async () => true,
  abrir_carpeta: async () => true,
};
