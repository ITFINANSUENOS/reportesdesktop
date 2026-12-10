import type { LucideIcon } from "lucide-react";
import { BarChart3 } from "lucide-react";

export type NavItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  disponible: boolean;
};

type Props = {
  items: NavItem[];
  activo: string;
  onSelect: (key: string) => void;
  version: string;
};

export function Sidebar({ items, activo, onSelect, version }: Props) {
  return (
    <aside className="flex w-64 shrink-0 flex-col bg-sidebar text-sidebar-text">
      <div className="flex items-center gap-3 px-6 pb-8 pt-7">
        <div className="grid size-10 place-items-center rounded-xl bg-accent shadow-lg shadow-accent/30">
          <BarChart3 className="size-5 text-white" />
        </div>
        <div>
          <p className="font-display text-[15px] font-semibold leading-tight">Reportes Financieros</p>
          <p className="text-xs text-sidebar-dim">Departamento de Cartera</p>
        </div>
      </div>

      <p className="px-6 pb-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-dim">Módulos</p>
      <nav className="flex flex-col gap-1 px-3">
        {items.map(({ key, label, icon: Icon, disponible }) => {
          const seleccionado = key === activo;
          return (
            <button
              key={key}
              onClick={() => onSelect(key)}
              className={[
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors",
                seleccionado
                  ? "bg-sidebar-active font-medium text-white"
                  : "text-sidebar-text/85 hover:bg-sidebar-hover",
              ].join(" ")}
            >
              <Icon className={`size-[18px] ${seleccionado ? "text-white" : "text-sidebar-dim group-hover:text-sidebar-text"}`} />
              <span className="flex-1">{label}</span>
              {!disponible && (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-sidebar-dim">
                  Pronto
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto px-6 py-5 text-[11px] text-sidebar-dim">Versión {version}</div>
    </aside>
  );
}
