import { useState, type ReactNode } from "react";
import { Info, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getApi, type ArchivoTipado, type ResultadoProceso } from "../lib/api";
import { CampoArchivo } from "../components/Campos";
import { BotonGenerar, useProceso, VistaEstado } from "../components/Proceso";

export function Ecollect() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ProcesoClientes />
        <ProcesoColaboradores />
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-5 py-4 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" />
        <p>
          Al generar, eliges una carpeta y los planos se guardan dentro de una subcarpeta{" "}
          <b className="text-ink">planos-ecollect</b>. El proceso de clientes{" "}
          <b className="text-ink">agrega los clientes nuevos al archivo de usuarios cargados</b> (antes se guarda una
          copia .bak).
        </p>
      </div>
    </div>
  );
}

function ProcesoClientes() {
  const [vencimientos, setVencimientos] = useState<ArchivoTipado[]>([]);
  const [ventas, setVentas] = useState<ArchivoTipado[]>([]);
  const [maestro, setMaestro] = useState<ArchivoTipado[]>([]);
  const proceso = useProceso("ecollect_clientes");
  const listo = vencimientos.length > 0 && ventas.length > 0 && maestro.length > 0;

  return (
    <TarjetaProceso
      titulo="Planos de clientes"
      descripcion="Plano de cartera y plano de usuarios con los clientes nuevos."
      icon={Users}
      boton="Generar planos de clientes"
      listo={listo}
      proceso={proceso}
      llamada={async () =>
        (await getApi()).generar_ecollect_clientes(
          vencimientos.map((a) => a.ruta),
          ventas[0].ruta,
          maestro[0].ruta,
        )
      }
    >
      <CampoArchivo
        etiqueta="Vencimientos"
        multiple
        requerido
        archivos={vencimientos}
        onChange={cambio(setVencimientos, proceso.reiniciar)}
        disabled={proceso.procesando}
      />
      <CampoArchivo
        etiqueta="Ventas (CRTMPCONSULTA1)"
        requerido
        archivos={ventas}
        onChange={cambio(setVentas, proceso.reiniciar)}
        disabled={proceso.procesando}
      />
      <CampoArchivo
        etiqueta="Usuarios cargados (maestro)"
        requerido
        archivos={maestro}
        onChange={cambio(setMaestro, proceso.reiniciar)}
        disabled={proceso.procesando}
      />
    </TarjetaProceso>
  );
}

function ProcesoColaboradores() {
  const [archivo, setArchivo] = useState<ArchivoTipado[]>([]);
  const proceso = useProceso("ecollect_colaboradores");

  return (
    <TarjetaProceso
      titulo="Planos de colaboradores"
      descripcion="Plano de cartera y de usuarios desde las hojas CARTERA y USUARIOS."
      icon={UserRound}
      boton="Generar planos de colaboradores"
      listo={archivo.length > 0}
      proceso={proceso}
      llamada={async () => (await getApi()).generar_ecollect_colaboradores(archivo[0].ruta)}
    >
      <CampoArchivo
        etiqueta="Archivo de colaboradores"
        requerido
        archivos={archivo}
        onChange={cambio(setArchivo, proceso.reiniciar)}
        disabled={proceso.procesando}
      />
    </TarjetaProceso>
  );
}

function cambio(set: (l: ArchivoTipado[]) => void, reiniciar: () => void) {
  return (l: ArchivoTipado[]) => {
    set(l);
    reiniciar();
  };
}

function TarjetaProceso({
  titulo,
  descripcion,
  icon: Icon,
  boton,
  listo,
  proceso,
  llamada,
  children,
}: {
  titulo: string;
  descripcion: string;
  icon: LucideIcon;
  boton: string;
  listo: boolean;
  proceso: ReturnType<typeof useProceso>;
  llamada: () => Promise<ResultadoProceso>;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <header className="mb-5 flex items-start gap-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Icon className="size-5" />
        </div>
        <div>
          <h2 className="font-display text-lg font-semibold">{titulo}</h2>
          <p className="mt-0.5 text-sm text-muted">{descripcion}</p>
        </div>
      </header>
      {children}
      <div className="mt-5 flex flex-col">
        <BotonGenerar onClick={() => proceso.ejecutar(llamada)} disabled={!listo} procesando={proceso.procesando}>
          {boton}
        </BotonGenerar>
      </div>
      <div className="mt-5 min-h-[100px]">
        <VistaEstado estado={proceso.estado} />
      </div>
    </section>
  );
}
