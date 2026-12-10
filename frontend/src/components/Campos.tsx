// Piezas de formulario compartidas: casilla de archivo(s), interruptor y tarjeta.
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, X } from "lucide-react";
import { getApi, type ArchivoTipado } from "../lib/api";
import { BotonSecundario } from "./Proceso";

export function Tarjeta({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <header className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-display text-base font-semibold">{titulo}</h2>
        {extra}
      </header>
      {children}
    </section>
  );
}

type CampoArchivoProps = {
  etiqueta: string;
  archivos: ArchivoTipado[];
  onChange: (archivos: ArchivoTipado[]) => void;
  multiple?: boolean;
  requerido?: boolean;
  disabled?: boolean;
  /** 'txt' abre el diálogo filtrando archivos de texto (por defecto, Excel). */
  formato?: "excel" | "txt";
  /** Aviso por archivo (por ejemplo, nombre no reconocido). */
  avisoDe?: (a: ArchivoTipado) => string | null;
};

export function CampoArchivo({
  etiqueta,
  archivos,
  onChange,
  multiple,
  requerido,
  disabled,
  formato = "excel",
  avisoDe,
}: CampoArchivoProps) {
  const avisos = avisoDe ? archivos.map(avisoDe).filter((a): a is string => !!a) : [];
  const cargado = archivos.length > 0;

  async function elegir() {
    const api = await getApi();
    if (formato === "txt") {
      const elegido = await api.seleccionar_archivo("txt");
      if (elegido) onChange([{ ...elegido, tipo: null }]);
      return;
    }
    const elegidos = await api.seleccionar_archivos(!!multiple);
    if (elegidos.length) onChange(elegidos);
  }

  return (
    <div className="border-b border-line/70 py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex items-center gap-3">
        {cargado ? (
          avisos.length ? (
            <AlertTriangle className="size-4.5 shrink-0 text-warn" />
          ) : (
            <CheckCircle2 className="size-4.5 shrink-0 text-ok" />
          )
        ) : (
          <CircleDashed className={`size-4.5 shrink-0 ${requerido ? "text-bad/70" : "text-muted/60"}`} />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {etiqueta}
            {requerido && <span className="ml-1 text-bad">*</span>}
            {multiple && <span className="ml-2 text-[11px] font-normal text-muted">(uno o varios)</span>}
          </p>
          <p className="truncate text-xs text-muted" title={archivos.map((a) => a.nombre).join("\n")}>
            {cargado
              ? archivos.length === 1
                ? archivos[0].nombre
                : `${archivos.length} archivos: ${archivos.map((a) => a.nombre).join(", ")}`
              : "Sin seleccionar"}
          </p>
        </div>
        {cargado && (
          <button
            onClick={() => onChange([])}
            disabled={disabled}
            title="Quitar"
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-alt hover:text-bad disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        )}
        <BotonSecundario onClick={elegir} disabled={disabled}>
          {cargado ? "Cambiar" : "Seleccionar"}
        </BotonSecundario>
      </div>
      {avisos.length > 0 && (
        <ul className="mt-2 ml-7.5 space-y-0.5 text-xs text-warn">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Interruptor({
  activo,
  onChange,
  etiqueta,
  ayuda,
  disabled,
}: {
  activo: boolean;
  onChange: (v: boolean) => void;
  etiqueta: string;
  ayuda?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <button
        role="switch"
        aria-checked={activo}
        disabled={disabled}
        onClick={() => onChange(!activo)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${activo ? "bg-accent" : "bg-line"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${
            activo ? "translate-x-4" : ""
          }`}
        />
      </button>
      <span>
        <span className="block text-sm font-medium">{etiqueta}</span>
        {ayuda && <span className="block text-xs text-muted">{ayuda}</span>}
      </span>
    </label>
  );
}
