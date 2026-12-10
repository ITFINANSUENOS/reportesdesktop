import { useEffect, useState } from "react";
import { Building2, CalendarRange, HandCoins, ShieldCheck } from "lucide-react";
import { Sidebar, type NavItem } from "./components/Sidebar";
import { ConveniosAnticipos } from "./pages/ConveniosAnticipos";
import { BaseMensual } from "./pages/BaseMensual";
import { Centrales } from "./pages/Centrales";
import { Ecollect } from "./pages/Ecollect";
import { Proximamente } from "./pages/Proximamente";
import { esVistaPrevia, getApi } from "./lib/api";

const NAV: NavItem[] = [
  { key: "convenios", label: "Convenios y Anticipos", icon: HandCoins, disponible: true },
  { key: "base_mensual", label: "Base Mensual", icon: CalendarRange, disponible: true },
  { key: "centrales", label: "Centrales de Riesgo", icon: ShieldCheck, disponible: true },
  { key: "ecollect", label: "Ecollect", icon: Building2, disponible: true },
];

// Páginas ya migradas. Se dejan montadas aunque no estén visibles, para que
// cambiar de módulo no pierda los archivos elegidos ni un proceso en curso.
const PAGINAS: Record<string, () => React.JSX.Element> = {
  convenios: ConveniosAnticipos,
  base_mensual: BaseMensual,
  centrales: Centrales,
  ecollect: Ecollect,
};

const SUBTITULOS: Record<string, string> = {
  convenios: "Genera los reportes de pagos por convenio y de anticipos.",
  base_mensual: "Reporte base y reporte de novedades.",
  centrales: "Datacrédito y CIFIN para Arpesod y Finansueños.",
  ecollect: "Planos de cartera y usuarios para Ecollect.",
};

export default function App() {
  const [activo, setActivo] = useState("convenios");
  const [version, setVersion] = useState("");
  const [preview, setPreview] = useState(false);
  const [visitados, setVisitados] = useState<string[]>(["convenios"]);

  function seleccionar(key: string) {
    setActivo(key);
    setVisitados((v) => (v.includes(key) ? v : [...v, key]));
  }

  useEffect(() => {
    getApi()
      .then((api) => api.info())
      .then((i) => {
        setVersion(i.version);
        setPreview(esVistaPrevia());
      });
  }, []);

  const item = NAV.find((n) => n.key === activo)!;

  return (
    <div className="flex h-full">
      <Sidebar items={NAV} activo={activo} onSelect={seleccionar} version={version} />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-10 py-9">
          <header className="mb-8 flex items-end justify-between">
            <div>
              <h1 className="font-display text-[28px] font-semibold tracking-tight">{item.label}</h1>
              <p className="mt-1 text-sm text-muted">{SUBTITULOS[activo]}</p>
            </div>
            {preview && (
              <span className="rounded-full bg-warn-soft px-3 py-1 text-xs font-medium text-warn">
                Vista previa (datos simulados)
              </span>
            )}
          </header>
          {visitados
            .filter((k) => PAGINAS[k])
            .map((k) => {
              const Pagina = PAGINAS[k];
              return (
                <div key={k} hidden={k !== activo}>
                  <Pagina />
                </div>
              );
            })}
          {!item.disponible && <Proximamente modulo={item.label} />}
        </div>
      </main>
    </div>
  );
}
