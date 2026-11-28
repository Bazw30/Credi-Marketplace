import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];

const contracts = [
  {
    file: "src/app/api/wallet/route.ts",
    required: [
      "IDEMPOTENCY_KEY_REQUIRED",
      "p_idempotency_key: idempotencyKey",
      "request.headers.get('Idempotency-Key')",
    ],
    forbidden: [
      "?? requestId",
    ],
    description: "wallet API requires caller-stable idempotency",
  },
  {
    file: "src/app/ecosistema-avanzado/page.tsx",
    required: [
      "transferIntentRef",
      "crypto.randomUUID()",
      "'Idempotency-Key':idempotencyKey",
      "idempotency_key:idempotencyKey",
    ],
    forbidden: [],
    description: "wallet UI reuses the key for retries of an unchanged payload",
  },
  {
    file: "src/app/ecosistema-avanzado/page.tsx",
    required: [
      "'/api/payments/rails'",
      "order_id:orderId",
      "idempotency_key:idempotencyKey",
      "paymentIntentRef",
    ],
    forbidden: [
      "'/api/payments/orchestrator',{method:'POST'",
    ],
    description: "Advanced Commerce uses the order-backed payment rail and stable idempotency",
  },
  {
    file: "src/components/checkout/PaymentRailPanel.tsx",
    required: [
      "intentRef",
      "crypto.randomUUID()",
      "'Idempotency-Key': key",
    ],
    forbidden: [],
    description: "Checkout payment panel preserves its idempotency key for retries",
  },
  {
    file: "src/app/api/payments/rails/route.ts",
    required: [
      "isSameOrigin(request)",
      "distributedRateLimit",
      "INVALID_PAYMENT_METHOD",
      "IDEMPOTENCY_KEY_REUSED",
    ],
    forbidden: [],
    description: "Payment rails enforce CSRF, rate limiting, method validation and idempotency binding",
  },
  {
    file: "src/app/api/billing/checkout/route.ts",
    required: [
      "isSameOrigin(request)",
      "distributedRateLimit",
      "idempotency_key",
      "idempotencyKey);",
    ],
    forbidden: [],
    description: "Subscription checkout applies CSRF, rate limiting and Stripe idempotency",
  },
  {
    file: "src/app/pricing/page.tsx",
    required: [
      'name="idempotency_key"',
      "randomUUID()",
    ],
    forbidden: [],
    description: "Pricing form supplies a fresh idempotency key for each rendered checkout form",
  },
  {
    file: "src/lib/billing/stripe.ts",
    required: [
      "idempotencyKey?: string",
      "'Idempotency-Key': idempotencyKey",
    ],
    forbidden: [],
    description: "Billing Stripe client forwards idempotency keys to Stripe",
  },
  {
    file: "src/app/account/verificacion/page.tsx",
    required: [
      "documentType: type",
      "10 * 1024 * 1024",
      "máximo 10 MB",
    ],
    forbidden: [
      "20 * 1024 * 1024",
      "máximo 20 MB",
    ],
    description: "KYC UI matches the private upload function and bucket contract",
  },
  {
    file: "scripts/backup-supabase-projects.ps1",
    required: [
      '"db", "dump"',
      '"--role-only"',
      '"--data-only"',
      "Get-FileHash",
    ],
    forbidden: [
      "db push",
      "migration repair",
      "db reset",
    ],
    description: "SQL backup script is export-only and writes SHA-256 manifests",
  },
  {
    file: "scripts/backup-supabase-storage.ps1",
    required: [
      "aws s3 sync",
      "aws s3api head-object",
      "Get-FileHash",
      "AWS_SECRET_ACCESS_KEY",
    ],
    forbidden: [
      "aws s3 rm",
      "aws s3api delete",
      "--delete",
    ],
    description: "Storage backup downloads objects and does not delete remote data",
  },
  {
    file: "src/app/api/health/live/route.ts",
    required: [
      'check: "liveness"',
      "status: 200",
    ],
    forbidden: [
      "createClient(",
      "supabase.from(",
    ],
    description: "Liveness probe is dependency-free and does not fail when a downstream service is unavailable",
  },
  {
    file: "src/app/api/health/ready/route.ts",
    required: [
      "readinessCheck(request)",
      "requestIdFrom(request)",
    ],
    forbidden: [],
    description: "Readiness probe delegates to the dependency-aware health contract",
  },
  {
    file: "scripts/credi-production-health-monitor.mjs",
    required: [
      'parsed.pathname !== "/api/health/ready"',
      "checks.database === \"operational\"",
    ],
    forbidden: [],
    description: "Production monitor is restricted to the readiness endpoint",
  },
  {
    file: "supabase/migrations/20261128230000_fix_wallet_transfer_rpc_security_definer.sql",
    required: [
      "SECURITY DEFINER",
      "SET search_path = ''",
      "SELECT private.wallet_transfer($1, $2, $3, $4)",
      "REVOKE ALL ON FUNCTION private.wallet_transfer",
      "WALLET_TRANSFER_PUBLIC_WRAPPER_CONTRACT_FAILED",
    ],
    forbidden: [],
    description: "wallet transfer candidate has a locked-down definer wrapper and assertions",
  },
];

for (const contract of contracts) {
  let content;
  try {
    content = await readFile(path.join(root, contract.file), "utf8");
  } catch (error) {
    failures.push(`${contract.file}: unreadable (${error.message})`);
    continue;
  }

  for (const token of contract.required) {
    if (!content.includes(token)) failures.push(`${contract.file}: missing required contract token: ${token}`);
  }
  for (const token of contract.forbidden) {
    if (content.includes(token)) failures.push(`${contract.file}: forbidden contract token found: ${token}`);
  }
  console.log(`${failures.length ? "CHECKED" : "CHECKED"}: ${contract.description}`);
}

if (failures.length) {
  console.error("CREDI RUNTIME CONTRACT AUDIT: BLOCKED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("CREDI RUNTIME CONTRACT AUDIT: PASSED");
  console.log("Mode: static source assertions only; no network, secrets, or database mutations.");
}
