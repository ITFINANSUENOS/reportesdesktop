// Estado de un proceso largo (progreso en vivo, resultado, error, cancelado).
// Lo comparten todas las páginas para que se vean y se comporten igual.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, CheckCircle2, ExternalLink, FolderOpen, Loader2, Play } from "lucide-react";
import { getApi, onProgreso, type ResultadoProceso } from "../lib/api";

export type EstadoProceso =
  | { tipo: "inactivo" }
  | { tipo: "procesando"; mensaje: string; porcentaje: number }
  | { tipo: "listo"; resultado: Extract<ResultadoProceso, { ok: true }> }
  | { tipo: "error"; mensaje: string; logDir?: string }
  | { tipo: "cancelado" };

/** Estado + suscripción al progreso que Python envía para 'proceso'. */
export function useProceso(proceso: string) {
  const [estado, setEstado] = useState<EstadoProceso>({ tipo: "inactivo" });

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

  const ejecutar = useCallback(async (llamada: () => Promise<ResultadoProceso>) => {
    setEstado({ tipo: "procesando", mensaje: "Iniciando proceso...", porcentaje: 0 });
    try {
      const r = await llamada();
      if (r.ok) setEstado({ tipo: "listo", resultado: r });
      else if (r.cancelado) setEstado({ tipo: "cancelado" });
      else setEstado({ tipo: "error", mensaje: r.error ?? "Error desconocido.", logDir: r.log_dir });
    } catch (err) {
      setEstado({ tipo: "error", mensaje: String(err) });
    }
  }, []);

  const error = useCallback((mensaje: string) => setEstado({ tipo: "error", mensaje }), []);
  const reiniciar = useCallback(() => setEstado({ tipo: "inactivo" }), []);

  return { estado, procesando: estado.tipo === "procesando", ejecutar, error, reiniciar };
}

export function BotonGenerar({
  onClick,
  disabled,
  procesando,
  children = "Generar reporte",
}: {
  onClick: () => void;
  disabled?: boolean;
  procesando: boolean;
  children?: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || procesando}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-accent/30 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-line disabled:text-muted disabled:shadow-none"
    >
      {procesando ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
      {procesando ? "Generando..." : children}
    </button>
  );
}

export function VistaEstado({ estado }: { estado: EstadoProceso }) {
  switch (estado.tipo) {
    case "procesando":
      return <Progreso mensaje={estado.mensaje} porcentaje={estado.porcentaje} />;
    case "listo":
      return <Resultado resultado={estado.resultado} />;
    case "cancelado":
      return <Aviso tono="warn" titulo="Guardado cancelado" texto="No se guardó ningún archivo. Puedes generarlo de nuevo." />;
    case "error":
      return (
        <Aviso
          tono="bad"
          titulo="No se pudo generar el reporte"
          texto={estado.mensaje}
          pie={estado.logDir ? `Detalle técnico en: ${estado.logDir}` : undefined}
        />
      );
    default:
      return null;
  }
}

function Progreso({ mensaje, porcentaje }: { mensaje: string; porcentaje: number }) {
  return (
    <div>
      <div className="mb-2 flex justify-between gap-4 text-xs">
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

const formato = new Intl.NumberFormat("es-CO");

function Resultado({ resultado }: { resultado: Extract<ResultadoProceso, { ok: true }> }) {
  const hojas = Object.entries(resultado.hojas);
  const abrir = (fn: "abrir_archivo" | "abrir_carpeta") => getApi().then((api) => api[fn](resultado.ruta));
  return (
    <div className="rounded-xl border border-ok/25 bg-ok-soft/60 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-ok">
        <CheckCircle2 className="size-4" /> {resultado.es_carpeta ? "Archivos generados" : "Reporte generado"}
      </div>
      <p className="selectable mt-1 truncate text-xs text-muted" title={resultado.ruta}>
        {resultado.ruta}
      </p>
      {resultado.es_carpeta ? (
        <ul className="mt-3 divide-y divide-line/70 rounded-lg bg-surface">
          {hojas.map(([nombre, r]) => (
            <li key={nombre} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
              <span className="selectable truncate font-medium" title={nombre}>
                {nombre}
              </span>
              <span className="shrink-0 tabular-nums text-muted">{formato.format(r.filas)} registros</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
          {hojas.map(([nombre, r]) => (
            <div key={nombre} className="rounded-lg bg-surface px-3 py-2">
              <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted" title={nombre}>
                {nombre.replaceAll("_", " ")}
              </p>
              <p className="font-display text-lg font-semibold tabular-nums">{formato.format(r.filas)}</p>
              <p className="text-[11px] text-muted">{r.en_consultas > 0 ? `${r.en_consultas} en consultas` : "filas"}</p>
            </div>
          ))}
        </div>
      )}
      {resultado.advertencia && (
        <p className="selectable mt-3 flex gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
          <AlertTriangle className="mt-px size-3.5 shrink-0" /> {resultado.advertencia}
        </p>
      )}
      {resultado.notas?.map((n) => (
        <p key={n} className="selectable mt-2 text-[11px] text-muted">
          {n}
        </p>
      ))}
      <div className="mt-3 flex gap-2">
        {resultado.es_carpeta ? (
          <BotonSecundario icon={FolderOpen} onClick={() => abrir("abrir_carpeta")}>
            Abrir carpeta
          </BotonSecundario>
        ) : (
          <>
            <BotonSecundario icon={ExternalLink} onClick={() => abrir("abrir_archivo")}>
              Abrir reporte
            </BotonSecundario>
            <BotonSecundario icon={FolderOpen} onClick={() => abrir("abrir_carpeta")}>
              Mostrar en carpeta
            </BotonSecundario>
          </>
        )}
      </div>
    </div>
  );
}

export function BotonSecundario({
  icon: Icon,
  onClick,
  disabled,
  children,
}: {
  icon?: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-50"
    >
      {Icon && <Icon className="size-3.5" />} {children}
    </button>
  );
}

export function Aviso({
  tono,
  titulo,
  texto,
  pie,
}: {
  tono: "bad" | "warn";
  titulo: string;
  texto: ReactNode;
  pie?: string;
}) {
  const estilos = tono === "bad" ? "border-bad/25 bg-bad-soft/70 text-bad" : "border-warn/25 bg-warn-soft/70 text-warn";
  return (
    <div className={`rounded-xl border p-4 ${estilos}`}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="size-4" /> {titulo}
      </div>
      <div className="selectable mt-1 text-sm text-ink">{texto}</div>
      {pie && <p className="selectable mt-2 text-xs text-muted">{pie}</p>}
    </div>
  );
}
