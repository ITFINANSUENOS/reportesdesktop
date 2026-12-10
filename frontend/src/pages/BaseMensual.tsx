import { useState } from "react";
import { FileStack, FileText } from "lucide-react";
import { getApi, type ArchivoTipado } from "../lib/api";
import { CampoArchivo, Interruptor, Tarjeta } from "../components/Campos";
import { Aviso, BotonGenerar, useProceso, VistaEstado } from "../components/Proceso";

type Pestana = "base" | "novedades";

export function BaseMensual() {
  const [pestana, setPestana] = useState<Pestana>("base");
  const pestanas: { key: Pestana; label: string; icon: typeof FileText }[] = [
    { key: "base", label: "Reporte Base", icon: FileStack },
    { key: "novedades", label: "Reporte Novedades", icon: FileText },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div className="inline-flex self-start rounded-xl border border-line bg-surface p-1 shadow-sm">
        {pestanas.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setPestana(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              pestana === key ? "bg-accent text-white shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>
      {/* Las dos pestañas siguen montadas: cambiar de pestaña no pierde archivos ni el progreso. */}
      <div hidden={pestana !== "base"}>
        <ReporteBase />
      </div>
      <div hidden={pestana !== "novedades"}>
        <ReporteNovedades />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Reporte Base
const GRUPOS: { titulo: string; tipos: { key: string; label: string; multiple?: boolean }[] }[] = [
  {
    titulo: "Reportes de cartera",
    tipos: [
      { key: "ANALISIS", label: "Análisis de Cartera (ARP y FNS)", multiple: true },
      { key: "R91", label: "Reportes R91 (ARP y FS)", multiple: true },
      { key: "VENCIMIENTOS", label: "Vencimientos (ARP y FNS)", multiple: true },
      { key: "R03", label: "Reportes R03 (Codeudores)", multiple: true },
    ],
  },
  {
    titulo: "Desembolsos y ventas",
    tipos: [
      { key: "SC04", label: "Desembolsos Arpesod (SC04)" },
      { key: "FNZ001", label: "Desembolsos Finansueños (FNZ001)" },
      { key: "CRTMPCONSULTA1", label: "Reporte de ventas CRTMPCONSULTA1" },
    ],
  },
  {
    titulo: "Datos complementarios",
    tipos: [
      { key: "FNZ003", label: "Saldos FNZ003" },
      { key: "MATRIZ_CARTERA", label: "Matriz de Cartera" },
      { key: "METAS_FRANJAS", label: "Metas por Franjas" },
      { key: "ASESORES", label: "Asesores Activos" },
    ],
  },
];
const TOTAL_TIPOS = GRUPOS.reduce((n, g) => n + g.tipos.length, 0);

/** La app clasifica cada archivo por su NOMBRE: se avisa si no coincide con la casilla. */
function avisoTipo(esperado: string) {
  return (a: ArchivoTipado) => {
    if (a.tipo === esperado) return null;
    if (!a.tipo) return `"${a.nombre}": la app no reconoce este nombre y omitirá el archivo.`;
    return `"${a.nombre}": por su nombre, la app lo procesará como ${a.tipo}, no como ${esperado}.`;
  };
}

/** 'AAAA-MM-DD' (input date) → 'DD/MM/AAAA' (formato que espera el servicio). */
const aDMY = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

function ReporteBase() {
  const [archivos, setArchivos] = useState<Record<string, ArchivoTipado[]>>({});
  const [modoActualizacion, setModoActualizacion] = useState(false);
  const [baseAnterior, setBaseAnterior] = useState<ArchivoTipado[]>([]);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const { estado, procesando, ejecutar, error, reiniciar } = useProceso("base_mensual");

  const todos = Object.values(archivos).flat();
  // Se cuenta lo que la app REALMENTE procesará (tipo detectado por nombre), no las casillas.
  const cargados = new Set(todos.map((a) => a.tipo).filter(Boolean)).size;
  const omitidos = todos.filter((a) => !a.tipo).length;

  function cambiar(key: string, lista: ArchivoTipado[]) {
    setArchivos((prev) => ({ ...prev, [key]: lista }));
    reiniciar();
  }

  function generar() {
    if (!todos.length) return error("Selecciona al menos un archivo para procesar.");
    if (!cargados) return error("Ninguno de los archivos tiene un nombre que la app reconozca.");
    if (modoActualizacion && !baseAnterior.length)
      return error("En modo actualización debes seleccionar el reporte base del mes anterior.");
    if (!!desde !== !!hasta) return error("Para filtrar por fechas indica la fecha de inicio y la de fin.");
    if (desde && hasta && desde > hasta) return error("La fecha de inicio es posterior a la fecha de fin.");
    const rutas = Object.fromEntries(Object.entries(archivos).map(([k, l]) => [k, l.map((a) => a.ruta)]));
    ejecutar(async () =>
      (await getApi()).generar_base_mensual(
        rutas,
        modoActualizacion,
        modoActualizacion ? baseAnterior[0].ruta : null,
        aDMY(desde) || null,
        aDMY(hasta) || null,
      ),
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-6">
        {GRUPOS.map((g) => (
          <Tarjeta
            key={g.titulo}
            titulo={g.titulo}
            extra={
              <span className="text-xs text-muted">
                {g.tipos.filter((t) => archivos[t.key]?.length).length} de {g.tipos.length}
              </span>
            }
          >
            {g.tipos.map((t) => (
              <CampoArchivo
                key={t.key}
                etiqueta={t.label}
                multiple={t.multiple}
                archivos={archivos[t.key] ?? []}
                onChange={(l) => cambiar(t.key, l)}
                disabled={procesando}
                avisoDe={avisoTipo(t.key)}
              />
            ))}
          </Tarjeta>
        ))}
      </div>

      {/* Columna derecha: opciones y acción (queda fija al hacer scroll). */}
      <div className="flex flex-col gap-6 xl:sticky xl:top-6 xl:self-start">
        <Tarjeta titulo="Opciones">
          <Interruptor
            activo={modoActualizacion}
            onChange={(v) => {
              setModoActualizacion(v);
              reiniciar();
            }}
            disabled={procesando}
            etiqueta="Modo actualización rápida"
            ayuda="Usa el reporte base del mes anterior."
          />
          {modoActualizacion && (
            <div className="mt-4">
              <CampoArchivo
                etiqueta="Reporte base del mes anterior"
                requerido
                archivos={baseAnterior}
                onChange={setBaseAnterior}
                disabled={procesando}
              />
            </div>
          )}
          <div className="mt-5 border-t border-line/70 pt-4">
            <p className="text-sm font-medium">Rango de fechas</p>
            <p className="mb-3 text-xs text-muted">Opcional. Filtra por fecha de la cuota vigente.</p>
            <div className="grid grid-cols-2 gap-3">
              <CampoFecha etiqueta="Desde" valor={desde} onChange={setDesde} disabled={procesando} />
              <CampoFecha etiqueta="Hasta" valor={hasta} onChange={setHasta} disabled={procesando} />
            </div>
          </div>
        </Tarjeta>

        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted">Tipos de archivo reconocidos</span>
            <span className="font-display text-lg font-semibold tabular-nums">
              {cargados} <span className="text-sm font-normal text-muted">/ {TOTAL_TIPOS}</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt">
            <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${(cargados / TOTAL_TIPOS) * 100}%` }} />
          </div>
          {omitidos > 0 && (
            <Aviso
              tono="warn"
              titulo={`${omitidos} archivo(s) se omitirán`}
              texto="Su nombre no corresponde a ningún tipo conocido. Revisa los avisos en amarillo."
            />
          )}
          <BotonGenerar onClick={generar} disabled={!todos.length} procesando={procesando}>
            Procesar base mensual
          </BotonGenerar>
          <VistaEstado estado={estado} />
        </section>
      </div>
    </div>
  );
}

function CampoFecha({
  etiqueta,
  valor,
  onChange,
  disabled,
}: {
  etiqueta: string;
  valor: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted">{etiqueta}</span>
      <input
        type="date"
        value={valor}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60"
      />
    </label>
  );
}

// ----------------------------------------------------------- Reporte Novedades
type Novedades = {
  base: ArchivoTipado[];
  novedades: ArchivoTipado[];
  analisis: ArchivoTipado[];
  r91: ArchivoTipado[];
  usuarios: ArchivoTipado[];
  call_center: ArchivoTipado[];
  nomina: ArchivoTipado[];
};

const CAMPOS_NOVEDADES: { key: keyof Novedades; label: string; multiple?: boolean; requerido?: boolean }[] = [
  { key: "base", label: "Reporte Base Mensual", requerido: true },
  { key: "novedades", label: "Novedades", multiple: true, requerido: true },
  { key: "analisis", label: "Análisis", multiple: true, requerido: true },
  { key: "r91", label: "Recaudos (R91)", multiple: true, requerido: true },
  { key: "usuarios", label: "Usuarios", multiple: true, requerido: true },
  { key: "call_center", label: "Call Center", multiple: true },
];

function ReporteNovedades() {
  const [d, setD] = useState<Novedades>({
    base: [],
    novedades: [],
    analisis: [],
    r91: [],
    usuarios: [],
    call_center: [],
    nomina: [],
  });
  const [calcularNomina, setCalcularNomina] = useState(false);
  const { estado, procesando, ejecutar, reiniciar } = useProceso("novedades");

  const faltantes = CAMPOS_NOVEDADES.filter((c) => c.requerido && !d[c.key].length).map((c) => c.label);
  if (calcularNomina && !d.nomina.length) faltantes.push("Nómina");

  function cambiar(key: keyof Novedades, lista: ArchivoTipado[]) {
    setD((prev) => ({ ...prev, [key]: lista }));
    reiniciar();
  }

  const rutas = (l: ArchivoTipado[]) => l.map((a) => a.ruta);

  function generar() {
    ejecutar(async () =>
      (await getApi()).generar_novedades({
        base: d.base[0]?.ruta ?? "",
        novedades: rutas(d.novedades),
        analisis: rutas(d.analisis),
        r91: rutas(d.r91),
        usuarios: rutas(d.usuarios),
        call_center: rutas(d.call_center),
        calcular_nomina: calcularNomina,
        nomina: d.nomina[0]?.ruta ?? "",
      }),
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-6">
        <Tarjeta titulo="Archivos de entrada" extra={<span className="text-xs text-muted">* obligatorio</span>}>
          {CAMPOS_NOVEDADES.map((c) => (
            <CampoArchivo
              key={c.key}
              etiqueta={c.label}
              multiple={c.multiple}
              requerido={c.requerido}
              archivos={d[c.key]}
              onChange={(l) => cambiar(c.key, l)}
              disabled={procesando}
            />
          ))}
        </Tarjeta>
        <Tarjeta titulo="Nómina">
          <Interruptor
            activo={calcularNomina}
            onChange={(v) => {
              setCalcularNomina(v);
              reiniciar();
            }}
            disabled={procesando}
            etiqueta="Calcular nómina"
            ayuda="Agrega la hoja Reporte_Pagos con comisiones de gestores y cobradores."
          />
          {calcularNomina && (
            <div className="mt-4">
              <CampoArchivo
                etiqueta="Archivo de nómina"
                requerido
                archivos={d.nomina}
                onChange={(l) => cambiar("nomina", l)}
                disabled={procesando}
              />
            </div>
          )}
        </Tarjeta>
      </div>

      <section className="flex flex-col gap-4 self-start rounded-2xl border border-line bg-surface p-6 shadow-sm xl:sticky xl:top-6">
        <h2 className="font-display text-base font-semibold">Generar reporte</h2>
        {faltantes.length ? (
          <p className="text-sm text-muted">
            Falta: <span className="text-ink">{faltantes.join(", ")}</span>.
          </p>
        ) : (
          <p className="text-sm text-ok">Todos los archivos obligatorios están cargados.</p>
        )}
        <BotonGenerar onClick={generar} disabled={faltantes.length > 0} procesando={procesando}>
          Procesar y generar reporte
        </BotonGenerar>
        <VistaEstado estado={estado} />
      </section>
    </div>
  );
}
