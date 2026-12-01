"use client";

import { useState, type FormEvent } from "react";

import { CREDIT_CONSENT_VERSION, CREDIT_REQUEST_TYPES } from "@/lib/credi-credit/contract";

type StoreOption = {
  id: string;
  store_name: string;
};

const REQUEST_LABELS: Record<(typeof CREDIT_REQUEST_TYPES)[number], string> = {
  working_capital: "Capital de trabajo",
  inventory_financing: "Compra de inventario",
  invoice_financing: "Financiación de facturas",
  equipment_financing: "Equipamiento comercial",
};

export default function CreditRequestForm({ stores }: { stores: StoreOption[] }) {
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [requestType, setRequestType] = useState<(typeof CREDIT_REQUEST_TYPES)[number]>("working_capital");
  const [requestedAmount, setRequestedAmount] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [country, setCountry] = useState("NL");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch("/api/credi-credit/cases", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          storeId,
          requestType,
          requestedAmount: requestedAmount.trim(),
          currency,
          country,
          consentConfirmed,
          consentVersion: CREDIT_CONSENT_VERSION,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        const messages: Record<string, string> = {
          VERIFIED_ACTIVE_BUSINESS_REQUIRED: "Necesitas seleccionar un negocio activo y verificado.",
          RATE_LIMITED: "Has alcanzado el límite temporal de solicitudes.",
          RATE_LIMIT_SERVICE_UNAVAILABLE: "El control de seguridad no está disponible. Inténtalo más tarde.",
          INVALID_CREDIT_REQUEST: "Revisa los datos y la autorización de contacto.",
        };
        throw new Error(messages[result?.code] ?? "No se pudo registrar la solicitud.");
      }

      setMessage("La solicitud quedó registrada para revisión humana. No representa aprobación ni oferta de crédito.");
      setRequestedAmount("");
      setConsentConfirmed(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo completar la solicitud.");
    } finally {
      setBusy(false);
    }
  }

  if (stores.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-xl font-bold text-foreground">Negocio verificado requerido</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Esta etapa admite solicitudes comerciales de tiendas activas y verificadas. No se envían
          solicitudes personales ni se realizan evaluaciones automáticas de solvencia.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm">
      <div>
        <label htmlFor="credit-store" className="mb-2 block text-sm font-semibold text-foreground">Negocio</label>
        <select id="credit-store" required value={storeId} onChange={(event) => setStoreId(event.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-3 text-foreground">
          {stores.map((store) => <option key={store.id} value={store.id}>{store.store_name}</option>)}
        </select>
      </div>

      <div>
        <label htmlFor="credit-type" className="mb-2 block text-sm font-semibold text-foreground">Finalidad comercial</label>
        <select id="credit-type" required value={requestType}
          onChange={(event) => setRequestType(event.target.value as (typeof CREDIT_REQUEST_TYPES)[number])}
          className="w-full rounded-xl border border-border bg-background px-3 py-3 text-foreground">
          {CREDIT_REQUEST_TYPES.map((type) => <option key={type} value={type}>{REQUEST_LABELS[type]}</option>)}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="credit-amount" className="mb-2 block text-sm font-semibold text-foreground">Importe solicitado</label>
          <input id="credit-amount" required inputMode="decimal" autoComplete="off" value={requestedAmount}
            onChange={(event) => setRequestedAmount(event.target.value)} placeholder="2500.00"
            pattern="(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?"
            className="w-full rounded-xl border border-border bg-background px-3 py-3 text-foreground" />
        </div>
        <div>
          <label htmlFor="credit-currency" className="mb-2 block text-sm font-semibold text-foreground">Moneda ISO 4217</label>
          <input id="credit-currency" required maxLength={3} minLength={3} value={currency}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            className="w-full rounded-xl border border-border bg-background px-3 py-3 uppercase text-foreground" />
        </div>
      </div>

      <div>
        <label htmlFor="credit-country" className="mb-2 block text-sm font-semibold text-foreground">País de la actividad comercial (ISO)</label>
        <input id="credit-country" required maxLength={2} minLength={2} value={country}
          onChange={(event) => setCountry(event.target.value.toUpperCase())}
          className="w-full rounded-xl border border-border bg-background px-3 py-3 uppercase text-foreground" />
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-border p-4 text-sm leading-6 text-muted-foreground">
        <input type="checkbox" required checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)}
          className="mt-1 size-4 shrink-0" />
        <span>
          Autorizo que Credi contacte al negocio sobre esta solicitud y confirme los datos comerciales
          necesarios para revisarla. Entiendo que esta autorización no es consentimiento para una
          consulta crediticia externa ni una decisión automatizada.
        </span>
      </label>

      <p className="text-xs leading-5 text-muted-foreground">
        No introduzcas documentos de identidad, números de cuenta, tarjetas ni datos financieros de
        terceros. Esta pantalla solo registra una solicitud preliminar; un revisor humano debe evaluar
        cualquier paso posterior.
      </p>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      <button type="submit" disabled={busy || !consentConfirmed || !storeId}
        className="w-full rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? "Registrando solicitud…" : "Enviar para revisión humana"}
      </button>
    </form>
  );
}
