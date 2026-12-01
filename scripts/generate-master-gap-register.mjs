import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const APP = path.join(ROOT, "src", "app");
const API = path.join(APP, "api");
const MIGRATIONS = path.join(ROOT, "supabase", "migrations");
const OUT_DIR = path.join(ROOT, "docs", "audits");
const CSV_OUT = path.join(OUT_DIR, "MASTER_GAP_REGISTER.csv");
const MD_OUT = path.join(OUT_DIR, "MASTER_GAP_REGISTER.generated.md");

const MODULES = [
  "Identity & Access",
  "Marketplace & Catalog",
  "Orders & Inventory",
  "Payments, Wallet & Settlement",
  "Affiliate Growth",
  "B2B & Negotiation",
  "Credi LIVE & Chat",
  "Social & Marketing",
  "CREDI INTELLIGENCE",
  "CREDI-CREDIT AI",
  "CREDI-SUPPLY AI",
  "CREDI-CATALOG AI",
  "CREDI-FLEX AI",
  "CREDI-LOCKER",
  "CREDI-ESCROW",
  "Compliance & KYC/KYB",
  "Taxation",
  "Reputation & Trust",
  "Developer Platform",
  "Jobs & Services",
  "Notifications & Support",
  "Observability & Security",
  "Platform / Shared",
];

const OWNER = {
  "Identity & Access": "Security owner + Platform Engineering",
  "Marketplace & Catalog": "Marketplace product owner + Engineering",
  "Orders & Inventory": "Commerce domain owner",
  "Payments, Wallet & Settlement": "Finance/Payments owner + Security",
  "Affiliate Growth": "Growth product owner",
  "B2B & Negotiation": "B2B product owner",
  "Credi LIVE & Chat": "Realtime/Media owner",
  "Social & Marketing": "Growth/Trust owner",
  "CREDI INTELLIGENCE": "AI governance owner + Platform Engineering",
  "CREDI-CREDIT AI": "Credit product owner + Compliance/Legal + Human reviewer",
  "CREDI-SUPPLY AI": "Supply product owner + Procurement/Compliance",
  "CREDI-CATALOG AI": "Catalog product owner",
  "CREDI-FLEX AI": "Logistics operations owner",
  "CREDI-LOCKER": "Logistics operations owner",
  "CREDI-ESCROW": "Finance/Legal owner",
  "Compliance & KYC/KYB": "Compliance officer + Security",
  "Taxation": "Tax/Finance owner + Local tax counsel",
  "Reputation & Trust": "Trust & Safety owner",
  "Developer Platform": "Developer platform owner + Security",
  "Jobs & Services": "Services product owner",
  "Notifications & Support": "Customer operations owner",
  "Observability & Security": "Security/SRE owner",
  "Platform / Shared": "Platform Engineering",
};

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const ignored = new Set([".git", "node_modules", ".next", ".turbo", ".vercel", "coverage", "playwright-report", "test-results", "dist", "build"]);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && ignored.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function moduleFor(value) {
  const p = String(value).toLowerCase();
  if (/credi[-_/ ]credit|credi_credit/.test(p)) return "CREDI-CREDIT AI";
  if (/affiliate|commission/.test(p)) return "Affiliate Growth";
  if (/supply|supplier|abastecimiento|proveedor/.test(p)) return "CREDI-SUPPLY AI";
  if (/catalog|product-publisher|product-assistant/.test(p)) return "CREDI-CATALOG AI";
  if (/credi[-_/ ]flex|credi_flex/.test(p)) return "CREDI-FLEX AI";
  if (/locker|casillero/.test(p)) return "CREDI-LOCKER";
  if (/escrow/.test(p)) return "CREDI-ESCROW";
  if (/live|stream|chat|media/.test(p)) return "Credi LIVE & Chat";
  if (/b2b|rfq|negotiat|mayorista/.test(p)) return "B2B & Negotiation";
  if (/payment|billing|checkout|wallet|settlement|refund|payout/.test(p)) return "Payments, Wallet & Settlement";
  if (/tax|vat|invoice/.test(p)) return "Taxation";
  if (/kyc|kyb|compliance|aml|sanction/.test(p)) return "Compliance & KYC/KYB";
  if (/social|marketing|campaign|publish|feed|story|reel|advert/.test(p)) return "Social & Marketing";
  if (/intelligence|\/ai\/|agents|agentic|automation|risk/.test(p)) return "CREDI INTELLIGENCE";
  if (/rating|reputation|trust/.test(p)) return "Reputation & Trust";
  if (/developer|oauth|sdk|openapi/.test(p)) return "Developer Platform";
  if (/jobs|employment|service|professional/.test(p)) return "Jobs & Services";
  if (/notification|support|quality|ticket/.test(p)) return "Notifications & Support";
  if (/security|auth|profile|passkey|session|permission|role/.test(p)) return "Identity & Access";
  if (/order|inventory|stock|cart/.test(p)) return "Orders & Inventory";
  if (/marketplace|product|catalog|store|seller|search/.test(p)) return "Marketplace & Catalog";
  if (/health|operation|audit|observability|logging|metrics|telemetry/.test(p)) return "Observability & Security";
  if (/legal|terms|privacy|cookie|jurisdiction|config|layout|navigation|route|shared/.test(p)) return "Platform / Shared";
  return "Platform / Shared";
}

function routePath(file, root, prefix) {
  let value = path.relative(root, path.dirname(file)).split(path.sep).join("/");
  if (value === ".") value = "";
  value = value.split("/").filter((part) => !(part.startsWith("(") && part.endsWith(")"))).join("/");
  value = value.replace(/\[([^\]]+)\]/g, ":$1");
  return prefix + (value ? "/" + value : "");
}

function unique(values) {
  return [...new Set(values.filter(Boolean))].sort();
}

function csvCell(value) {
  return '"' + String(value ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ") + '"';
}

function sqlObjects(sql) {
  const tables = [];
  const functions = [];
  const policies = [];
  const grants = [];
  const tablePattern = /\b(?:create\s+table\s+(?:if\s+not\s+exists\s+)?|alter\s+table\s+(?:only\s+)?)([a-z_][\w]*\.[a-z_][\w]*|[a-z_][\w]*)/gi;
  const functionPattern = /\bcreate\s+(?:or\s+replace\s+)?function\s+([a-z_][\w]*\.[a-z_][\w]*|[a-z_][\w]*)\s*\(/gi;
  const policyPattern = /\bcreate\s+policy\s+([a-z_][\w]*)\s+on\s+([a-z_][\w]*\.[a-z_][\w]*|[a-z_][\w]*)/gi;
  const grantPattern = /\b(?:grant|revoke)\s+[^;]+;/gi;
  for (const match of sql.matchAll(tablePattern)) tables.push(match[1].toLowerCase());
  for (const match of sql.matchAll(functionPattern)) functions.push(match[1].toLowerCase());
  for (const match of sql.matchAll(policyPattern)) policies.push(match[1] + " ON " + match[2].toLowerCase());
  for (const match of sql.matchAll(grantPattern)) grants.push(match[0].replace(/\s+/g, " ").trim());
  return {
    tables: unique(tables),
    functions: unique(functions),
    policies: unique(policies),
    grants: unique(grants),
  };
}

const allFiles = walk(ROOT).map(rel);
const apiFiles = walk(API).filter((file) => /\/route\.(ts|js)$/.test(file)).map(rel);
const pageFiles = walk(APP).filter((file) => /\/page\.(tsx|jsx|ts|js)$/.test(file)).map(rel);
const migrationFiles = walk(MIGRATIONS).filter((file) => /\.sql$/i.test(file)).map(rel);
const testFiles = allFiles.filter((file) =>
  /(^|\/)(tests?|__tests__)\//i.test(file) ||
  /\.((test|spec)\.(ts|tsx|js|jsx|sql))$/i.test(file)
);
const componentFiles = allFiles.filter((file) => /^src\/components\/.*\.(tsx|ts|jsx|js)$/.test(file));
const serviceFiles = allFiles.filter((file) =>
  /^(src\/(lib|services|features|config|context|hooks)\/|supabase\/functions\/)/.test(file) &&
  /\.(tsx?|jsx?)$/.test(file)
);
const workflowFiles = allFiles.filter((file) => /^\.github\/workflows\/.*\.ya?ml$/.test(file));

const migrationObjects = new Map();
const tableToMigrations = new Map();
const rpcToMigrations = new Map();
for (const file of migrationFiles) {
  const full = path.join(ROOT, file);
  const objects = sqlObjects(fs.readFileSync(full, "utf8"));
  migrationObjects.set(file, objects);
  for (const table of objects.tables) {
    if (!tableToMigrations.has(table)) tableToMigrations.set(table, []);
    tableToMigrations.get(table).push(file);
  }
  for (const fn of objects.functions) {
    if (!rpcToMigrations.has(fn)) rpcToMigrations.set(fn, []);
    rpcToMigrations.get(fn).push(file);
  }
}

const rows = [];
const moduleSummaries = new Map(MODULES.map((name) => [name, {
  apis: [], pages: [], tables: new Set(), rpcs: new Set(), migrations: new Set(), tests: new Set(), components: new Set(),
}]));

for (const file of apiFiles) {
  const pathValue = routePath(file, "src/app/api", "/api");
  const source = fs.readFileSync(path.join(ROOT, file), "utf8");
  const mod = moduleFor(pathValue + " " + file);
  const methods = unique([...source.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((m) => m[1]));
  const tables = unique([...source.matchAll(/\.from\(\s*["']([a-z_][\w]*)["']\s*\)/gi)].map((m) => m[1].toLowerCase()));
  const rpcs = unique([...source.matchAll(/\.rpc\(\s*["']([a-z_][\w]*)["']/gi)].map((m) => m[1].toLowerCase()));
  const relatedMigrations = unique([
    ...tables.flatMap((name) => tableToMigrations.get("public." + name) ?? []),
    ...tables.flatMap((name) => tableToMigrations.get(name) ?? []),
    ...rpcs.flatMap((name) => rpcToMigrations.get("public." + name) ?? []),
    ...rpcs.flatMap((name) => rpcToMigrations.get("private." + name) ?? []),
    ...rpcs.flatMap((name) => rpcToMigrations.get(name) ?? []),
  ]);
  const auth = /auth\.getUser\(|requireAuth\(|requireAdmin\(|getUser\(\)/i.test(source);
  const authorization = /role|permission|ownership|owner_id|vendor_id|buyer_id|seller_id|scope/i.test(source);
  const validation = /safeParse\(|\.parse\(|zod|schema/i.test(source);
  const rateLimit = /rateLimit\(|distributedRateLimit\(|consume_api_rate_limit/i.test(source);
  const idempotency = /idempotency/i.test(source);
  const signature = /constructEvent|signature|webhook.*secret|verify.*webhook/i.test(source);
  const s = moduleSummaries.get(mod);
  s.apis.push(pathValue);
  tables.forEach((v) => s.tables.add(v));
  rpcs.forEach((v) => s.rpcs.add(v));
  relatedMigrations.forEach((v) => s.migrations.add(v));
  rows.push({
    module: mod, type: "API_ROUTE", method: methods.join("|"), path: file, status: "INVENTORIED_NOT_RUNTIME_CERTIFIED",
    tables: tables.join(";"), rpcs: rpcs.join(";"), migrations: relatedMigrations.join(";"),
    security: ["auth:" + (auth ? "signal" : "not-detected"), "authorization:" + (authorization ? "signal" : "not-detected"),
      "validation:" + (validation ? "signal" : "not-detected"), "rate_limit:" + (rateLimit ? "signal" : "not-detected"),
      "idempotency:" + (idempotency ? "signal" : "not-detected"), "webhook_signature:" + (signature ? "signal" : "not-detected")].join(";"),
    tests: testFiles.filter((t) => moduleFor(t) === mod).join(";"),
    integrations: unique(["Stripe", "Coinbase", "Supabase", "OpenAI", "Gemini", "Cloudflare Stream", "LiveKit", "Twilio"]
      .filter((name) => source.toLowerCase().includes(name.toLowerCase().replace(" ", "")) ||
        (name === "Cloudflare Stream" && /cloudflare/.test(source.toLowerCase())))).join(";"),
    dependencies: "Static imports and route runtime; inspect import graph for exact transitive dependencies",
    evidence: "Source path + branch commit; static references only, no runtime evidence",
    owner: OWNER[mod], acceptance: "E2E: auth/ownership + validation + negative authorization + integration state + logs; no skip",
  });
}

for (const file of pageFiles) {
  const route = routePath(file, "src/app", "");
  const mod = moduleFor(route + " " + file);
  const s = moduleSummaries.get(mod);
  s.pages.push(route || "/");
  rows.push({
    module: mod, type: "UI_PAGE", method: "RENDER", path: file, status: "INVENTORIED_NOT_VISUAL_OR_E2E_CERTIFIED",
    tables: "", rpcs: "", migrations: "", security: "Server page/client boundary must be reviewed",
    tests: testFiles.filter((t) => moduleFor(t) === mod).join(";"), integrations: "",
    dependencies: "Next.js App Router, React, session/RBAC and imported UI components",
    evidence: "Page source path + branch commit; render behavior not executed",
    owner: OWNER[mod], acceptance: "Authenticated/anonymous rendering, empty/error/loading states, keyboard/mobile accessibility, live API behavior",
  });
}

for (const file of migrationFiles) {
  const objects = migrationObjects.get(file);
  const mod = moduleFor(file + " " + objects.tables.join(" ") + " " + objects.functions.join(" "));
  const s = moduleSummaries.get(mod);
  objects.tables.forEach((v) => s.tables.add(v.replace(/^public\./, "")));
  objects.functions.forEach((v) => s.rpcs.add(v));
  s.migrations.add(file);
  rows.push({
    module: mod, type: "SQL_MIGRATION", method: "DDL/ACL", path: file, status: "LOCAL_FILE_REMOTE_APPLICATION_UNVERIFIED",
    tables: objects.tables.join(";"), rpcs: objects.functions.join(";"),
    migrations: file, security: "policies=" + objects.policies.length + "; grants/revokes=" + objects.grants.length,
    tests: testFiles.filter((t) => moduleFor(t) === mod).join(";"), integrations: "Supabase Postgres / auth / extensions as referenced",
    dependencies: "Earlier migrations, extension availability, referenced tables/functions/types and grants",
    evidence: "SQL source path + parsed DDL/ACL; remote apply status not verified",
    owner: OWNER[mod], acceptance: "Fresh DB replay + production/preview history parity + RLS/ACL catalog verification + rollback plan",
  });
}

for (const file of testFiles) {
  const mod = moduleFor(file);
  moduleSummaries.get(mod).tests.add(file);
  rows.push({
    module: mod, type: "TEST_FILE", method: "TEST", path: file, status: "TEST_FILE_PRESENT_EXECUTION_AND_COVERAGE_UNVERIFIED",
    tables: "", rpcs: "", migrations: "", security: "Review assertions, skip conditions, fixture isolation, two-principal authorization",
    tests: file, integrations: "", dependencies: "Runner/fixtures inferred from test path and imports",
    evidence: "Test file exists; pass/fail/skip state must be attached from CI run",
    owner: OWNER[mod],
    acceptance: "Executed in CI with evidence; critical cases not skipped; negative authorization and failure-path assertions",
  });
}

for (const file of componentFiles) {
  const mod = moduleFor(file);
  moduleSummaries.get(mod).components.add(file);
  rows.push({
    module: mod, type: "UI_COMPONENT", method: "RENDER/INTERACTION", path: file, status: "COMPONENT_PRESENT_BEHAVIOR_NOT_CERTIFIED",
    tables: "", rpcs: "", migrations: "", security: "Check server/client boundary, sensitive props, authorization in server API",
    tests: testFiles.filter((t) => moduleFor(t) === mod).join(";"), integrations: "",
    dependencies: "React component imports, hooks, UI primitives and shared types",
    evidence: "Component path + branch commit; visual behavior not executed",
    owner: OWNER[mod], acceptance: "Component tests + route E2E + responsive/accessibility/error states",
  });
}

for (const file of serviceFiles) {
  const mod = moduleFor(file);
  rows.push({
    module: mod, type: file.startsWith("supabase/functions/") ? "SUPABASE_FUNCTION" : "DOMAIN_SERVICE_OR_CONFIG",
    method: "INTERNAL", path: file, status: "CODE_PRESENT_CONTRACT_AND_RUNTIME_LINK_UNVERIFIED",
    tables: "", rpcs: "", migrations: "", security: "Review privilege boundary, service-role usage, secret scope and error handling",
    tests: testFiles.filter((t) => moduleFor(t) === mod).join(";"), integrations: "",
    dependencies: "Imported internal modules and SDKs; environment variables scanned separately",
    evidence: "Service/function path + branch commit; provider connection not proven",
    owner: OWNER[mod], acceptance: "Contract tests + integration test + deployment/secret check + trace evidence",
  });
}

for (const file of workflowFiles) {
  rows.push({
    module: "Platform / Shared", type: "CI_WORKFLOW", method: "GITHUB_ACTIONS", path: file,
    status: "WORKFLOW_PRESENT_JOB_RESULTS_AND_DEPLOYMENT_LINK_UNVERIFIED",
    tables: "", rpcs: "", migrations: "", security: "Review permissions, secrets, environment gates, artifact provenance",
    tests: "", integrations: "GitHub Actions; deployment targets as configured",
    dependencies: "Actions versions, runner, repository permissions and environment secrets",
    evidence: "Workflow source path; job execution and deployed artifact must be attached",
    owner: OWNER["Platform / Shared"], acceptance: "Required jobs green; preview evidence; production deploy tied to reviewed commit",
  });
}

// Explicitly inventory every remaining file so binary/assets/types/configs are not hidden.
const representedPaths = new Set(rows.map((row) => row.path));
for (const file of allFiles) {
  if (representedPaths.has(file)) continue;
  const mod = moduleFor(file);
  rows.push({
    module: mod,
    type: "OTHER_REPOSITORY_FILE",
    method: "FILE",
    path: file,
    status: "INVENTORIED_FILE_CONTENT_OR_RUNTIME_PURPOSE_NOT_REVIEWED",
    tables: "",
    rpcs: "",
    migrations: "",
    security: "Classify as asset, type, config, generated file, or runtime dependency during manual review",
    tests: "",
    integrations: "",
    owner: OWNER[mod],
    acceptance: "Confirm the file is referenced, current, safe, and has an owner; remove or document orphaned/dead assets",
  });
}
rows.sort((a, b) => a.module.localeCompare(b.module) || a.type.localeCompare(b.type) || a.path.localeCompare(b.path));
const columns = ["module","type","method","path","status","tables","rpcs","migrations","security","tests","integrations","dependencies","owner","acceptance","evidence"];
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(CSV_OUT, [columns.join(","), ...rows.map((row) => columns.map((col) => csvCell(row[col])).join(","))].join("\n") + "\n");

const summaryLines = [
  "# Registro Maestro CREDI — inventario generado",
  "",
  "Este archivo se genera localmente con scripts/generate-master-gap-register.mjs. Es un inventario estático, no una certificación de runtime.",
  "",
  "| Artefacto | Cantidad |",
  "|---|---:|",
  "| API Route Handlers | " + apiFiles.length + " |",
  "| Páginas App Router | " + pageFiles.length + " |",
  "| Migraciones SQL locales | " + migrationFiles.length + " |",
  "| Archivos de prueba detectados | " + testFiles.length + " |",
  "| Componentes UI | " + componentFiles.length + " |",
  "| Servicios / librerías / configuración / Edge Functions | " + serviceFiles.length + " |",
  "| Workflows CI/CD | " + workflowFiles.length + " |",
  "| Filas del registro CSV | " + rows.length + " |",
  "",
  "## Relación por dominio",
  "",
  "| Módulo | APIs | Páginas | Tablas referenciadas/DDL | RPC referenciadas/DDL | Migraciones relacionadas | Pruebas | Responsable propuesto |",
  "|---|---:|---:|---:|---:|---:|---:|---|",
];
for (const name of MODULES) {
  const s = moduleSummaries.get(name);
  summaryLines.push("| " + name + " | " + s.apis.length + " | " + s.pages.length + " | " +
    s.tables.size + " | " + s.rpcs.size + " | " + s.migrations.size + " | " +
    s.tests.size + " | " + OWNER[name] + " |");
}
summaryLines.push(
  "",
  "## Límites del análisis",
  "",
  "- La relación SQL se extrae mediante expresiones regulares de DDL y llamadas Supabase visibles. SQL dinámico, funciones invocadas por texto, dependencias indirectas y políticas generadas por procedimientos pueden requerir revisión manual.",
  "- Una coincidencia de auth/role/validation/rate-limit es solo una señal de código. No prueba autorización correcta, aislamiento entre usuarios ni ejecución de RLS.",
  "- Las migraciones listadas son archivos del repositorio. La presencia local no prueba que Producción o Preview las hayan aplicado.",
  "- Los tests cuentan como artefactos; el registro no afirma que hayan pasado. Los casos con test.skip/skip condicional deben registrarse como no ejecutados.",
  "- Las integraciones deben verificarse con credenciales de entorno, webhooks reales de prueba, logs del proveedor y journeys E2E. Un paquete o variable de entorno no basta.",
  "- Revisa manualmente todas las filas con status *_UNVERIFIED antes de cambiar el estado a CERTIFIED.",
  "",
  "CSV maestro: docs/audits/MASTER_GAP_REGISTER.csv",
  ""
);
fs.writeFileSync(MD_OUT, summaryLines.join("\n"));
console.log("Master gap register generated:", rows.length, "rows");
