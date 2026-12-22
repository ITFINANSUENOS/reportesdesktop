import { HandCoins, Landmark, Info } from "lucide-react";
import { ReportCard } from "../components/ReportCard";

export function ConveniosAnticipos() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ReportCard
          proceso="convenios"
          titulo="Convenios"
          descripcion="Cruza los pagos de Bancolombia, Efecty, Ecollect y Wompi con la cartera."
          icon={Landmark}
          hojasRequeridas={["CARTERA", "PAGOS BANCOLOMBIA", "PAGOS EFECTY", "PAGOS ECOLLECT", "..."]}
        />
        <ReportCard
          proceso="anticipos"
          titulo="Anticipos"
          descripcion="Clasifica los anticipos ONLINE según la cartera de cada empresa."
          icon={HandCoins}
          hojasRequeridas={["ONLINE", "CARTERA"]}
        />
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-5 py-4 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" />
        <p>
          Si el Excel base trae la hoja <b className="text-ink">CONSULTAS</b>, los pagos cuya cédula aparece en el informe
          de consultas se marcan con la nota <i>"CEDULA ESTA EN EL INFORME DE CONSULTAS"</i>. Si trae la hoja{" "}
          <b className="text-ink">PAGOS WOMPI</b> (mismas columnas que PAGOS EFECTY), el reporte incluye la hoja Wompi.
        </p>
      </div>
    </div>
  );
}
