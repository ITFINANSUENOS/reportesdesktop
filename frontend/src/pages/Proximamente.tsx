import { Hammer } from "lucide-react";

export function Proximamente({ modulo }: { modulo: string }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-line bg-surface px-8 py-20 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-surface-alt text-muted">
        <Hammer className="size-6" />
      </div>
      <h2 className="mt-4 font-display text-lg font-semibold">{modulo} todavía no está en la nueva interfaz</h2>
      <p className="mt-1 max-w-md text-sm text-muted">
        Este prototipo solo incluye Convenios y Anticipos. Mientras tanto, este módulo sigue disponible en la versión
        actual de la aplicación.
      </p>
    </div>
  );
}
