import Link from "next/link";

import CreditRequestForm from "@/components/credi-credit/CreditRequestForm";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Credi Credit | Credi Marketplace",
  description: "Solicitud comercial preliminar sujeta a revisión humana.",
  robots: { index: false, follow: false },
};

export default async function CrediCreditPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="text-3xl font-bold text-foreground">Credi Credit</h1>
        <p className="mt-4 text-muted-foreground">Inicia sesión con una cuenta comercial para consultar la solicitud de crédito empresarial.</p>
        <Link href="/login?next=%2Fcredi-credit" className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">
          Iniciar sesión
        </Link>
      </main>
    );
  }

  const { data: stores } = await supabase
    .from("stores")
    .select("id,store_name")
    .eq("vendor_id", user.id)
    .eq("is_active", true)
    .eq("is_verified", true)
    .order("store_name", { ascending: true });

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <header className="mb-8 max-w-3xl">
        <p className="text-sm font-bold uppercase tracking-wider text-primary">CREDI INTELLIGENCE · MÓDULO CREDITICIO</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-foreground sm:text-4xl">Credi Credit</h1>
        <p className="mt-4 text-base leading-7 text-muted-foreground">
          Registra una necesidad de financiación comercial asociada a un negocio activo y verificado.
          Esta primera etapa recoge la solicitud y la envía a revisión humana; no calcula puntuaciones,
          no aprueba ni rechaza créditos y no desembolsa fondos.
        </p>
      </header>

      <CreditRequestForm stores={stores ?? []} />

      <section className="mt-8 rounded-2xl border border-border bg-muted/30 p-5">
        <h2 className="font-bold text-foreground">Alcance de esta versión</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Se registran el negocio, la finalidad, el importe, la moneda, la jurisdicción y la autorización
          de contacto. No se conectan burós de crédito, bancos ni modelos de scoring. Cualquier evaluación,
          decisión o contrato requiere un flujo separado, revisión humana y validación legal aplicable.
        </p>
      </section>
    </main>
  );
}
