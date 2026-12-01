import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Cloud,
  CreditCard,
  Database,
  GitBranch,
  LockKeyhole,
  RadioTower,
  Server,
  ShieldCheck,
} from "lucide-react";

import { requireAdmin } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Estado del Ecosistema | Credi Marketplace",
  robots: { index: false, follow: false },
};

type State = "verified" | "in_progress" | "blocked" | "uncertified" | "finding";

const stateLabels: Record<State, string> = {
  verified: "Verificado",
  in_progress: "En curso",
  blocked: "Bloqueado",
  uncertified: "No certificado",
  finding: "Hallazgo abierto",
};

const stateClasses: Record<State, string> = {
  verified: "border-emerald-200 bg-emerald-50 text-emerald-800",
  in_progress: "border-blue-200 bg-blue-50 text-blue-800",
  blocked: "border-rose-200 bg-rose-50 text-rose-800",
  uncertified: "border-amber-200 bg-amber-50 text-amber-900",
  finding: "border-orange-200 bg-orange-50 text-orange-900",
};

const systems: Array<{
  id: string;
  title: string;
  description: string;
  state: State;
  evidence: string;
  next: string;
  icon: typeof Database;
}> = [
  {
    id: "backup",
    title: "Respaldos y recuperación",
    description: "Exportación lógica de Producción y Preview, cifrado, sumas de verificación y restauración de ensayo.",
    state: "blocked",
    evidence: "No hay todavía seis archivos SQL exportados y verificados. El script de Windows y el workflow están preparados en el PR, no ejecutados con credenciales.",
    next: "Ejecutar el respaldo en un equipo privado, verificar SHA-256 y restaurar en un entorno desechable.",
    icon: Database,
  },
  {
    id: "supabase",
    title: "Supabase · esquema, migraciones y RLS",
    description: "Paridad de Production/Preview, origen de cada migración, funciones, permisos y políticas.",
    state: "blocked",
    evidence: "231 versiones en Producción y 250 en Preview; 12 solo en Producción, 31 solo en Preview y 14 versiones remotas sin SQL local. También difieren funciones y políticas.",
    next: "Recuperar los SQL faltantes y clasificar cada diferencia antes de cualquier migración.",
    icon: Server,
  },
  {
    id: "ci",
    title: "CI · pruebas, seguridad y build",
    description: "Instalación reproducible, lint, TypeScript, unit tests, E2E, build, CodeQL y auditoría de dependencias.",
    state: "blocked",
    evidence: "La auditoría del commit probado reportó una vulnerabilidad alta en ws y una moderada en Next.js. Las últimas ejecuciones asociadas al nuevo head requieren aprobación y no certifican el pipeline completo.",
    next: "Actualizar el árbol de dependencias con lockfile reproducible y repetir el pipeline completo hasta build y E2E verdes.",
    icon: GitBranch,
  },
  {
    id: "payments",
    title: "Pagos, Wallet y liquidaciones",
    description: "Checkout, webhooks, inventario, comisiones, asientos, reembolsos, Stripe Connect y conciliación.",
    state: "uncertified",
    evidence: "El código y los RPC están presentes, pero los proyectos no contienen órdenes ni asignaciones de liquidación para una prueba completa. Las funciones de liquidación también difieren entre entornos.",
    next: "Con esquema y respaldos aceptados, ejecutar la matriz FIN-01 a FIN-14 en Stripe Test Mode y conciliar cada movimiento.",
    icon: CreditCard,
  },
  {
    id: "live",
    title: "Credi LIVE",
    description: "Sala, transporte, emisión, reproducción, chat, moderación, productos y replay.",
    state: "uncertified",
    evidence: "Hay código Cloudflare Stream en main; LiveKit no está integrado en main. No existe evidencia de una emisión real, reproducción, webhook y replay certificados de extremo a extremo.",
    next: "Definir un solo adaptador LiveKit + Cloudflare Stream y completar LIVE-01 a LIVE-12 con host y viewer de prueba.",
    icon: RadioTower,
  },
  {
    id: "privacy",
    title: "Privacidad · direcciones IP",
    description: "Minimización, rate limiting, auditoría y no persistencia de IP sin procesar.",
    state: "finding",
    evidence: "Producción conserva la columna audit_logs.ip_address y el parámetro p_ip_address; hay siete claves de rate limit que coinciden con un patrón IPv4. No se encontraron filas de auditoría con IP no nula en el recuento actual.",
    next: "Verificar backups, aplicar una migración revisada de hash/HMAC y comprobar que las claves antiguas no contienen IP en claro.",
    icon: LockKeyhole,
  },
  {
    id: "deployment",
    title: "Despliegue y proveedores",
    description: "Vercel como plataforma de aplicación, Supabase como backend y proveedores multimedia sin infraestructura duplicada.",
    state: "in_progress",
    evidence: "El último estado Vercel del head consultado sigue en despliegue (pending). El check Supabase Preview se omite porque el PR no está asociado a una rama Supabase. En un commit auditado anterior se observó un check residual Workers Builds de Cloudflare fallido; debe comprobarse y retirarse si sigue conectado.",
    next: "Vincular un Preview Supabase verificable y retirar o aislar el workflow residual de Cloudflare Workers.",
    icon: Cloud,
  },
];

const preparedChanges = [
  "Unificación del webhook Stripe bajo un único procesador idempotente.",
  "Las rutas Stripe heredadas delegan al checkout canónico con validación de orden e importe.",
  "Webhook Cloudflare Stream con verificación de firma, cliente administrativo y registro idempotente.",
  "Pruebas unitarias de firma Cloudflare y plan de certificación financiera/LIVE.",
  "Herramienta Windows para exportar y cifrar respaldos de ambos proyectos.",
];

const proofRules = [
  "Un archivo o una pantalla no prueba que el servicio esté conectado.",
  "Un endpoint HTTP no prueba que el recorrido completo funcione.",
  "Un check omitido, cancelado o que requiere aprobación no cuenta como aprobado.",
  "Un pago solo se certifica con webhook firmado, estado interno correcto y conciliación.",
  "LIVE solo se certifica con emisión real, reproducción, chat y replay comprobados.",
];

export default async function EcosystemReadinessPage() {
  await requireAdmin();

  const verified = systems.filter((item) => item.state === "verified").length;
  const blocked = systems.filter((item) => item.state === "blocked").length;
  const uncertified = systems.filter((item) => item.state === "uncertified").length;
  const findings = systems.filter((item) => item.state === "finding").length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.4fr_0.8fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">
              <CircleAlert className="size-4" aria-hidden="true" />
              Cierre técnico en curso
            </div>
            <p className="mt-5 text-sm font-bold uppercase tracking-[0.16em] text-blue-700">
              Credi Marketplace · Ecosystem Control
            </p>
            <h1 className="mt-2 max-w-3xl text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
              Estado del ecosistema
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">
              Vista central de implementación, integración y pruebas. Cada sistema avanza por
              evidencia verificable; no se marca como operativo solo porque exista código,
              una ruta, una tabla o una pantalla.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <span className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-800">
                <CircleAlert className="size-4" aria-hidden="true" />
                Liberación bloqueada
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
                <Activity className="size-4" aria-hidden="true" />
                Evidencia revisada: 1 dic 2026
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm font-bold text-slate-700">Resumen de aceptación</p>
            <div className="mt-3 flex items-end gap-3">
              <span className="text-5xl font-black tabular-nums text-slate-950">{verified}</span>
              <span className="pb-1 text-sm text-slate-500">de {systems.length} sistemas plenamente certificados</span>
            </div>
            <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200" aria-label="Sistemas plenamente certificados">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(verified / systems.length) * 100}%` }} />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white p-3">
                <p className="text-2xl font-black tabular-nums text-rose-700">{blocked}</p>
                <p className="mt-1 text-xs font-semibold text-slate-600">Bloqueados</p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-2xl font-black tabular-nums text-amber-700">{uncertified}</p>
                <p className="mt-1 text-xs font-semibold text-slate-600">No certificados</p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-2xl font-black tabular-nums text-orange-700">{findings}</p>
                <p className="mt-1 text-xs font-semibold text-slate-600">Hallazgos</p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-5 text-slate-500">
              Este resumen es una instantánea del cierre técnico. No representa telemetría
              en tiempo real de los proveedores.
            </p>
          </div>
        </div>
      </header>

      <section className="mt-8" aria-labelledby="system-status-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-wide text-blue-700">Control por módulos</p>
            <h2 id="system-status-heading" className="mt-1 text-2xl font-black tracking-tight text-slate-950">
              Implementación · integración · certificación
            </h2>
          </div>
          <p className="text-sm text-slate-500">Cada estado tiene evidencia y una próxima acción.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {systems.map((system) => {
            const Icon = system.icon;
            const StatusIcon = system.state === "verified"
              ? CheckCircle2
              : system.state === "in_progress"
                ? CircleDashed
                : CircleAlert;

            return (
              <article key={system.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="rounded-xl bg-slate-100 p-3 text-slate-700">
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-950">{system.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-600">{system.description}</p>
                    </div>
                  </div>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${stateClasses[system.state]}`}>
                    <StatusIcon className="size-3.5" aria-hidden="true" />
                    {stateLabels[system.state]}
                  </span>
                </div>

                <div className="mt-5 rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Evidencia actual</p>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{system.evidence}</p>
                </div>
                <div className="mt-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Siguiente paso para cerrar</p>
                  <p className="mt-1 text-sm leading-6 text-slate-700">{system.next}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-bold text-slate-950">Cambios preparados en la rama de auditoría</h2>
              <p className="mt-1 text-sm text-slate-500">PR #118 · borrador · no desplegado a producción</p>
            </div>
          </div>
          <ul className="mt-5 space-y-3">
            {preparedChanges.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-slate-700">
                <CheckCircle2 className="mt-1 size-4 shrink-0 text-blue-700" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <a
            href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/pull/118"
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-blue-700 underline-offset-4 hover:underline"
          >
            Revisar cambios del PR #118
            <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-950">Reglas para mostrar “listo”</h2>
          <ul className="mt-4 space-y-3">
            {proofRules.map((rule) => (
              <li key={rule} className="flex items-start gap-2.5 text-sm leading-6 text-slate-600">
                <CircleDashed className="mt-1 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="font-bold text-slate-950">Documentación de cierre</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          El detalle de la divergencia, el método de respaldo y los casos de aceptación se mantiene
          en runbooks versionados para que cada cambio tenga trazabilidad.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/admin" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100">
            Volver al centro administrativo
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link href="/admin/quality" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100">
            Centro de calidad
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
