import { useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  Play,
  Upload,
} from "lucide-react";
import {
  getApi,
  onProgreso,
  type ArchivoSeleccionado,
  type ResultadoProceso,
} from "../lib/api";

type Estado =
  | { tipo: "inactivo" }
  | { tipo: "procesando"; mensaje: string; porcentaje: number }
  | { tipo: "listo"; resultado: Extract<ResultadoProceso, { ok: true }> }
  | { tipo: "error"; mensaje: string; logDir?: string }
  | { tipo: "cancelado" };

type Props = {
  proceso: "convenios" | "anticipos";
  titulo: string;
  descripcion: string;
  icon: LucideIcon;
  hojasRequeridas: string[];
};

export function ReportCard({ proceso, titulo, descripcion, icon: Icon, hojasRequeridas }: Props) {
  const [archivo, setArchivo] = useState<ArchivoSeleccionado | null>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "inactivo" });
  const procesando = estado.tipo === "procesando";

  // Progreso enviado por Python mientras corre el proceso.
  useEffect(
    () =>
      onProgreso((e) => {
        if (e.proceso !== proceso) return;
        setEstado((prev) =>
          prev.tipo === "procesando"
            ? { tipo: "procesando", mensaje: e.mensaje, porcentaje: e.porcentaje ?? prev.porcentaje }
            : prev,
        );
      }),
    [proceso],
  );

  async function elegirArchivo() {
    const api = await getApi();
    const elegido = await api.seleccionar_excel();
    if (elegido) {
      setArchivo(elegido);
      setEstado({ tipo: "inactivo" });
    }
  }

  async function generar() {
    if (!archivo) return;
    setEstado({ tipo: "procesando", mensaje: "Iniciando proceso...", porcentaje: 0 });
    const api = await getApi();
    const r =
      proceso === "convenios"
        ? await api.generar_convenios(archivo.ruta)
        : await api.generar_anticipos(archivo.ruta);
    if (r.ok) setEstado({ tipo: "listo", resultado: r });
    else if (r.cancelado) setEstado({ tipo: "cancelado" });
    else setEstado({ tipo: "error", mensaje: r.error ?? "Error desconocido.", logDir: r.log_dir });
  }

  return (
    <section className="flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <header className="flex items-start gap-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Icon className="size-5" />
        </div>
        <div>
          <h2 className="font-display text-lg font-semibold">{titulo}</h2>
          <p className="mt-0.5 text-sm text-muted">{descripcion}</p>
        </div>
      </header>

      {/* Selector de archivo */}
      <button
        onClick={elegirArchivo}
        disabled={procesando}
        className={[
          "mt-6 flex items-center gap-4 rounded-xl border-2 border-dashed px-5 py-4 text-left transition-colors",
          archivo
            ? "border-accent/40 bg-accent-soft/40 hover:border-accent"
            : "border-line bg-surface-alt hover:border-accent/50 hover:bg-accent-soft/30",
          "disabled:cursor-not-allowed disabled:opacity-60",
        ].join(" ")}
      >
        {archivo ? (
          <FileSpreadsheet className="size-8 shrink-0 text-ok" />
        ) : (
          <Upload className="size-8 shrink-0 text-muted" />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{archivo ? archivo.nombre : "Seleccionar archivo base (.xlsx)"}</p>
          <p className="truncate text-xs text-muted">
            {archivo ? "Clic para cambiar el archivo" : `Hojas: ${hojasRequeridas.join(", ")}`}
          </p>
        </div>
      </button>

      <button
        onClick={generar}
        disabled={!archivo || procesando}
        className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-accent/30 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-line disabled:text-muted disabled:shadow-none"
      >
        {procesando ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
        {procesando ? "Generando..." : "Generar reporte"}
      </button>

      <div className="mt-5 min-h-[120px]">
        {estado.tipo === "procesando" && <Progreso mensaje={estado.mensaje} porcentaje={estado.porcentaje} />}
        {estado.tipo === "listo" && <Resultado resultado={estado.resultado} />}
        {estado.tipo === "cancelado" && (
          <Aviso tono="warn" titulo="Guardado cancelado" texto="No se guardó ningún archivo. Puedes generarlo de nuevo." />
        )}
        {estado.tipo === "error" && (
          <Aviso
            tono="bad"
            titulo="No se pudo generar el reporte"
            texto={estado.mensaje}
            pie={estado.logDir ? `Detalle técnico en: ${estado.logDir}` : undefined}
          />
        )}
      </div>
    </section>
  );
}

function Progreso({ mensaje, porcentaje }: { mensaje: string; porcentaje: number }) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-xs">
        <span className="truncate text-muted">{mensaje}</span>
        <span className="font-semibold tabular-nums text-accent">{Math.round(porcentaje)}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-alt">
        <div
          className="progress-active h-full rounded-full bg-accent transition-[width] duration-500"
          style={{ width: `${Math.max(4, porcentaje)}%` }}
        />
      </div>
    </div>
  );
}

function Resultado({ resultado }: { resultado: Extract<ResultadoProceso, { ok: true }> }) {
  const [api, setApi] = useState<Awaited<ReturnType<typeof getApi>> | null>(null);
  useEffect(() => {
    getApi().then(setApi);
  }, []);
  const hojas = Object.entries(resultado.hojas);
  return (
    <div className="rounded-xl border border-ok/25 bg-ok-soft/60 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-ok">
        <CheckCircle2 className="size-4" /> Reporte generado
      </div>
      <p className="selectable mt-1 truncate text-xs text-muted" title={resultado.ruta}>
        {resultado.ruta}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {hojas.map(([nombre, r]) => (
          <div key={nombre} className="rounded-lg bg-surface px-3 py-2">
            <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted">{nombre}</p>
            <p className="font-display text-lg font-semibold tabular-nums">{r.filas}</p>
            <p className="text-[11px] text-muted">
              {r.en_consultas > 0 ? `${r.en_consultas} en consultas` : "filas"}
            </p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <BotonSecundario icon={ExternalLink} onClick={() => api?.abrir_archivo(resultado.ruta)}>
          Abrir reporte
        </BotonSecundario>
        <BotonSecundario icon={FolderOpen} onClick={() => api?.abrir_carpeta(resultado.ruta)}>
          Mostrar en carpeta
        </BotonSecundario>
      </div>
    </div>
  );
}

function BotonSecundario({
  icon: Icon,
  onClick,
  children,
}: {
  icon: LucideIcon;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-alt"
    >
      <Icon className="size-3.5" /> {children}
    </button>
  );
}

function Aviso({ tono, titulo, texto, pie }: { tono: "bad" | "warn"; titulo: string; texto: string; pie?: string }) {
  const estilos = tono === "bad" ? "border-bad/25 bg-bad-soft/70 text-bad" : "border-warn/25 bg-warn-soft/70 text-warn";
  return (
    <div className={`rounded-xl border p-4 ${estilos}`}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="size-4" /> {titulo}
      </div>
      <p className="selectable mt-1 text-sm text-ink">{texto}</p>
      {pie && <p className="selectable mt-2 text-xs text-muted">{pie}</p>}
    </div>
  );
}
