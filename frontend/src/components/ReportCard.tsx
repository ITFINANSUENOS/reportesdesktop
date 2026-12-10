import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { getApi, type ArchivoSeleccionado } from "../lib/api";
import { BotonGenerar, useProceso, VistaEstado } from "./Proceso";

type Props = {
  proceso: "convenios" | "anticipos";
  titulo: string;
  descripcion: string;
  icon: LucideIcon;
  hojasRequeridas: string[];
};

export function ReportCard({ proceso, titulo, descripcion, icon: Icon, hojasRequeridas }: Props) {
  const [archivo, setArchivo] = useState<ArchivoSeleccionado | null>(null);
  const { estado, procesando, ejecutar, reiniciar } = useProceso(proceso);

  async function elegirArchivo() {
    const api = await getApi();
    const elegido = await api.seleccionar_excel();
    if (elegido) {
      setArchivo(elegido);
      reiniciar();
    }
  }

  function generar() {
    if (!archivo) return;
    ejecutar(async () => {
      const api = await getApi();
      return proceso === "convenios" ? api.generar_convenios(archivo.ruta) : api.generar_anticipos(archivo.ruta);
    });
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

      <div className="mt-4 flex flex-col">
        <BotonGenerar onClick={generar} disabled={!archivo} procesando={procesando} />
      </div>

      <div className="mt-5 min-h-[120px]">
        <VistaEstado estado={estado} />
      </div>
    </section>
  );
}
