import { z } from "zod";

export const CREDIT_CONSENT_VERSION = "credi-business-credit-intake-v1";

export const CREDIT_REQUEST_TYPES = [
  "working_capital",
  "inventory_financing",
  "invoice_financing",
  "equipment_financing",
] as const;

export const creditRequestSchema = z.object({
  storeId: z.string().uuid(),
  requestType: z.enum(CREDIT_REQUEST_TYPES),
  requestedAmount: z
    .string()
    .trim()
    .regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/, "Importe no válido.")
    .refine((value) => Number(value) > 0, "El importe debe ser mayor que cero."),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, "Moneda no válida."),
  country: z.string().trim().regex(/^[A-Z]{2}$/, "País no válido."),
  consentConfirmed: z.literal(true),
  consentVersion: z.literal(CREDIT_CONSENT_VERSION),
}).strict();

export type CreditRequestInput = z.infer<typeof creditRequestSchema>;
