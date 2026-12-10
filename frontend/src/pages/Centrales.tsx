import { useState } from "react";
import { Info, Landmark, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getApi, type ArchivoTipado } from "../lib/api";
import { CampoArchivo } from "../components/Campos";
import { BotonGenerar, useProceso, VistaEstado } from "../components/Proceso";

type Empresa = "arpesod" | "finansueños";
type Central = "datacredito" | "cifin";

const EMPRESAS: { key: Empresa; label: string }[] = [
  { key: "arpesod", label: "ARPESOD" },
  { key: "finansueños", label: "FINANSUEÑOS" },
];

export function Centrales() {
  const [empresa, setEmpresa] = useState<Empresa>("arpesod");
  return (
    <div className="flex flex-col gap-6">
      <div className="inline-flex self-start rounded-xl border border-line bg-surface p-1 shadow-sm">
        {EMPRESAS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setEmpresa(key)}
            className={`rounded-lg px-5 py-2 text-sm font-medium transition-colors ${
              empresa === key ? "bg-accent text-white shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Ambas empresas quedan montadas: cambiar de pestaña no pierde archivos ni progreso. */}
      {EMPRESAS.map(({ key }) => (
        <div key={key} hidden={key !== empresa} className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <TarjetaCentral
            central="datacredito"
            empresa={key}
            titulo="Datacrédito"
            descripcion="Valida y corrige el plano de Datacrédito con el archivo de correcciones."
            icon={ShieldCheck}
          />
          <TarjetaCentral
            central="cifin"
            empresa={key}
            titulo="CIFIN"
            descripcion="Valida y corrige el plano de CIFIN con el archivo de correcciones."
            icon={Landmark}
          />
        </div>
      ))}

      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-5 py-4 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" />
        <p>
          El proceso <b className="text-ink">actualiza el archivo de correcciones</b>. Antes de procesar se guarda una
          copia con extensión <b className="text-ink">.bak</b> junto al original.
        </p>
      </div>
    </div>
  );
}

function TarjetaCentral({
  central,
  empresa,
  titulo,
  descripcion,
  icon: Icon,
}: {
  central: Central;
  empresa: Empresa;
  titulo: string;
  descripcion: string;
  icon: LucideIcon;
}) {
  const [plano, setPlano] = useState<ArchivoTipado[]>([]);
  const [correcciones, setCorrecciones] = useState<ArchivoTipado[]>([]);
  const { estado, procesando, ejecutar, reiniciar } = useProceso(`${central}_${empresa}`);
  const listo = plano.length > 0 && correcciones.length > 0;

  function cambiar(set: (l: ArchivoTipado[]) => void) {
    return (l: ArchivoTipado[]) => {
      set(l);
      reiniciar();
    };
  }

  function generar() {
    ejecutar(async () => (await getApi()).generar_centrales(central, empresa, plano[0].ruta, correcciones[0].ruta));
  }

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

      <CampoArchivo
        etiqueta="Archivo plano (.txt)"
        formato="txt"
        requerido
        archivos={plano}
        onChange={cambiar(setPlano)}
        disabled={procesando}
      />
      <CampoArchivo
        etiqueta="Archivo de correcciones (.xlsx)"
        requerido
        archivos={correcciones}
        onChange={cambiar(setCorrecciones)}
        disabled={procesando}
      />

      <div className="mt-5 flex flex-col">
        <BotonGenerar onClick={generar} disabled={!listo} procesando={procesando}>
          Generar reporte {titulo}
        </BotonGenerar>
      </div>
      <div className="mt-5 min-h-[100px]">
        <VistaEstado estado={estado} />
      </div>
    </section>
  );
}
