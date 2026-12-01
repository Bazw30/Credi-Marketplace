import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Certificación del ecosistema | Credi Marketplace",
  robots: { index: false, follow: false },
};

type GateState = "completed" | "in_progress" | "blocked" | "not_certified" | "certified";

type Gate = {
  id: string;
  title: string;
  area: string;
  state: GateState;
  evidence: string;
  acceptance: string;
};

const gates: Gate[] = [
  {
    id: "inventory",
    title: "Inventario técnico maestro",
    area: "Rutas, APIs, tablas, RPC, migraciones y pruebas",
    state: "completed",
    evidence: "CSV generado y workflow del Registro Maestro aprobado. Es un inventario estático, no certifica el runtime.",
    acceptance: "Revisión manual de dependencias dinámicas, permisos efectivos y journeys por dominio.",
  },
  {
    id: "backups",
    title: "Respaldos de Producción y Preview",
    area: "roles.sql · schema.sql · data.sql",
    state: "blocked",
    evidence: "Todavía no existen seis exportaciones verificadas ni pruebas de restauración. El script local está preparado; el dump CLI excluye esquemas administrados Auth/Storage, que requieren recuperación separada.",
    acceptance: "roles/schema/data con hashes, restore aislado, estrategia validada de Auth administrado/PITR, exportación/restauración de Storage objects y configuración externa."
  },
  {
    id: "migrations",
    title: "Paridad de migraciones Supabase",
    area: "Producción · Preview · repositorio",
    state: "blocked",
    evidence: "Producción 231; Preview 250; 219 compartidas; 12 exclusivas de Producción y 31 exclusivas de Preview. Los 14 archivos históricos que faltaban se recuperaron; 264/264 prefijos locales ahora cubren las 262 versiones remotas.",
    acceptance: "Replay limpio de 264 migraciones en base desechable; comparar schema/RLS/RPC/ACL/Storage de ambos entornos; resolver versiones divergentes y aprobar rollback."
  },
  {
    id: "ci",
    title: "CI integral del commit actual",
    area: "Lint · TypeScript · unit · E2E · build · seguridad",
    state: "in_progress",
    evidence: "Un commit anterior pasó CI, E2E y build; este commit incluye nuevos scripts, documentación y esta interfaz y requiere revalidación.",
    acceptance: "Todos los checks requeridos pasan en el HEAD actual del PR; ningún viaje crítico se omite sin registrarlo como brecha.",
  },
  {
    id: "preview",
    title: "Despliegue de Preview en Vercel",
    area: "Build desplegado y URL de Preview asociada al commit",
    state: "blocked",
    evidence: "Vercel devolvió 'Deployment rate limited — retry in 24 hours'. No hay Preview desplegado del HEAD actual.",
    acceptance: "Vercel debe aceptar el despliegue del commit validado, emitir URL de Preview y pasar smoke tests de rutas, auth y APIs.",
  },
  {
    id: "finance",
    title: "Recorrido financiero de extremo a extremo",
    area: "Checkout · webhook · órdenes · ledger · settlement · payout",
    state: "not_certified",
    evidence: "Hay código y esquema financiero, pero no existe evidencia de una compra sandbox completa reconciliada contra Stripe.",
    acceptance: "Dos actores de prueba; webhook firmado e idempotente; asientos balanceados; reembolso y payout conciliados.",
  },
  {
    id: "live",
    title: "Recorrido Credi LIVE de extremo a extremo",
    area: "Emisión · distribución · chat · webhook · replay",
    state: "not_certified",
    evidence: "La arquitectura LiveKit/Cloudflare Stream y sus propuestas aún deben reconciliarse; no hay una sesión de producción certificada.",
    acceptance: "Host y espectadores reales de prueba; token/ingest/playback; chat; webhooks firmados; replay; recuperación y logs.",
  },
  {
    id: "security",
    title: "Permisos y funciones privilegiadas",
    area: "RLS · SECURITY DEFINER · RPC · Auth",
    state: "in_progress",
    evidence: "El catálogo confirma 6 funciones SECURITY DEFINER públicas ejecutables por authenticated en Producción y 19 en Preview; ninguna permite EXECUTE anónimo. Son 6 compartidas y 13 adicionales en Preview. Producción señala Leaked Password Protection deshabilitado. Se han añadido correcciones locales a KYC, wallet transfer, chat B2B y límites de grupos.",
    acceptance: "Revisar todos los cuerpos y consumidores; pasar pruebas negativas con dos usuarios; validar ACL/search_path y ejecutar migraciones correctivas solo tras backup/restore test."
  },
  {
    id: "privacy",
    title: "Privacidad y controles de datos",
    area: "IP · bitácora · rate limit · RLS · RPC",
    state: "in_progress",
    evidence: "La huella HMAC, la migración para retirar IP histórica y el hardening de auditoría están en la rama; también se corrigió la validación NULL del helper KYC. Nada está aplicado en remoto.",
    acceptance: "Configurar secreto HMAC, restaurar backup, aplicar en entorno aislado, comprobar ausencia de IP en audit/rate-limit y probar RLS/ACL/Storage con dos identidades."
  },
];

const labels: Record<GateState, string> = {
  completed: "Inventariado",
  in_progress: "En ejecución",
  blocked: "Bloqueado",
  not_certified: "No certificado",
  certified: "Certificado",
};

const stateClasses: Record<GateState, string> = {
  completed: "border-sky-200 bg-sky-50 text-sky-800",
  in_progress: "border-amber-200 bg-amber-50 text-amber-800",
  blocked: "border-rose-200 bg-rose-50 text-rose-800",
  not_certified: "border-border bg-muted text-muted-foreground",
  certified: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

export default async function EcosystemReadinessPage() {
  await requireAdmin();

  const ready = gates.every((gate) => gate.state === "certified");
  const certifiedCount = gates.filter((gate) => gate.state === "certified").length;
  const completedCount = gates.filter((gate) => gate.state === "completed" || gate.state === "certified").length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <p className="text-sm font-bold uppercase tracking-wide text-primary">Administración · Control de entrega</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
          Certificación del ecosistema CREDI
        </h1>
        <p className="mt-3 max-w-3xl text-muted-foreground">
          Seguimiento de respaldos, integridad de datos, migraciones, CI y recorridos reales.
          Cada estado debe apoyarse en evidencia verificable; una página, una tabla o una integración configurada no bastan.
        </p>
      </header>

      <section aria-labelledby="readiness-heading" className="mb-8 rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Estado global</p>
            <h2 id="readiness-heading" className="mt-2 text-2xl font-black text-foreground">
              {ready ? "Ecosistema listo" : "Ecosistema en proceso de certificación"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {ready
                ? "Todos los controles obligatorios tienen evidencia de aceptación."
                : "No se puede declarar el ecosistema implementado, integrado ni funcionando en producción mientras existan bloqueos o recorridos sin certificar."}
            </p>
          </div>
          <span className={`inline-flex w-fit items-center rounded-full border px-3 py-1.5 text-sm font-bold ${ready ? stateClasses.certified : stateClasses.blocked}`}>
            {ready ? "CERTIFICADO" : "NO CERTIFICADO"}
          </span>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border p-4">
            <p className="text-2xl font-black tabular-nums text-foreground">{gates.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Controles obligatorios</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-2xl font-black tabular-nums text-foreground">{completedCount}/{gates.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Controles inventariados/completados</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-2xl font-black tabular-nums text-foreground">{certifiedCount}/{gates.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Controles certificados</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="gates-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="gates-heading" className="text-xl font-bold text-foreground">Puertas de aceptación</h2>
            <p className="mt-1 text-sm text-muted-foreground">Un control solo cambia a «Certificado» cuando se adjunta su evidencia de aceptación.</p>
          </div>
          <p className="text-xs text-muted-foreground">Corte de auditoría: 1 de diciembre de 2026</p>
        </div>

        <ol className="grid gap-4 lg:grid-cols-2">
          {gates.map((gate, index) => (
            <li key={gate.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-black text-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h3 className="font-bold text-foreground">{gate.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{gate.area}</p>
                  </div>
                </div>
                <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${stateClasses[gate.state]}`}>
                  {labels[gate.state]}
                </span>
              </div>

              <div className="mt-4 space-y-3 text-sm leading-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Evidencia actual</p>
                  <p className="mt-1 text-foreground">{gate.evidence}</p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Criterio para cerrar</p>
                  <p className="mt-1 text-muted-foreground">{gate.acceptance}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="evidence-heading" className="mt-8 rounded-2xl border border-border p-5">
        <h2 id="evidence-heading" className="font-bold text-foreground">Documentos y evidencia</h2>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a className="font-semibold text-primary underline underline-offset-4" href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/blob/audit/credi-master-gap-register-20261201/docs/audits/2026-12-01-master-gap-register.md" target="_blank" rel="noreferrer">Registro Maestro</a>
          <a className="font-semibold text-primary underline underline-offset-4" href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/blob/audit/credi-master-gap-register-20261201/docs/audits/MASTER_GAP_REGISTER.csv" target="_blank" rel="noreferrer">CSV de rutas y objetos</a>
          <a className="font-semibold text-primary underline underline-offset-4" href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/blob/audit/credi-master-gap-register-20261201/docs/audits/SUPABASE_MIGRATION_DRIFT_2026-12-01.csv" target="_blank" rel="noreferrer">Matriz de divergencia Supabase</a>
          <a className="font-semibold text-primary underline underline-offset-4" href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/blob/audit/credi-master-gap-register-20261201/docs/operations/SUPABASE_BACKUP_AND_DRIFT_RUNBOOK.md" target="_blank" rel="noreferrer">Procedimiento de respaldos</a>
          <a className="font-semibold text-primary underline underline-offset-4" href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/blob/audit/credi-master-gap-register-20261201/docs/operations/SUPABASE_MIGRATION_RECONCILIATION.md" target="_blank" rel="noreferrer">Reconciliación Supabase</a>
          <a className="font-semibold text-primary underline underline-offset-4" href="https://github.com/jhonbaza403/Credi-Marketplace-Afiliados-/blob/audit/credi-master-gap-register-20261201/docs/operations/SUPABASE_SECURITY_DEFINER_REVIEW.md" target="_blank" rel="noreferrer">Revisión RPC privilegiadas</a>
          <Link className="font-semibold text-primary underline underline-offset-4" href="/admin">Volver a Administración</Link>
        </div>
      </section>
    </main>
  );
}
