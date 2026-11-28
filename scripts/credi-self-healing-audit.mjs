import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
const warnings = [];
const required = [
  "package.json",
  "package-lock.json",
  ".nvmrc",
  ".github/workflows/ci.yml",
  ".github/workflows/security.yml",
  ".github/workflows/deploy.yml",
  "docs/SUPABASE_MIGRATIONS_GOVERNANCE.md",
];

for (const file of required) {
  try {
    await readFile(path.join(root, file));
  } catch {
    failures.push(`Required control file missing: ${file}`);
  }
}

let pkg;
let lock;
try {
  pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  lock = JSON.parse(await readFile(path.join(root, "package-lock.json"), "utf8"));
  if (lock.lockfileVersion !== 3) failures.push("npm lockfile must use lockfileVersion 3");
  if (lock.name !== pkg.name || lock.version !== pkg.version) {
    failures.push("package-lock.json identity differs from package.json");
  }
  const rootPackage = lock.packages?.[""];
  if (!rootPackage) failures.push("package-lock.json has no root package entry");
  for (const group of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const expected = pkg[group] ?? {};
    const actual = rootPackage?.[group] ?? {};
    for (const [name, spec] of Object.entries(expected)) {
      if (actual[name] !== spec) failures.push(`Lockfile mismatch: ${group}.${name}`);
    }
    for (const name of Object.keys(actual)) {
      if (!(name in expected)) failures.push(`Unexpected lockfile root dependency: ${group}.${name}`);
    }
  }
} catch (error) {
  failures.push(`Unable to validate npm manifest/lockfile: ${error.message}`);
}

const migrationDir = path.join(root, "supabase", "migrations");
try {
  const files = (await readdir(migrationDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();
  const versions = new Map();
  for (const filename of files) {
    const match = /^(\d+)_([a-z0-9][a-z0-9_-]*)\.sql$/i.exec(filename);
    if (!match) {
      failures.push(`Invalid migration filename: ${filename}`);
      continue;
    }
    const version = match[1];
    if (versions.has(version)) {
      failures.push(`Duplicate migration version ${version}: ${versions.get(version)} and ${filename}`);
    } else {
      versions.set(version, filename);
    }
  }
  if (files.length === 0) failures.push("No SQL migrations found");
  console.log(`Migration filenames: ${files.length}; unique versions: ${versions.size}`);
} catch (error) {
  failures.push(`Unable to inspect migration directory: ${error.message}`);
}

async function walk(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await walk(full));
    else if (entry.isFile() && /\.(yml|yaml|mjs|cjs|js|sh)$/.test(entry.name)) found.push(full);
  }
  return found;
}

// Poka-Yoke: production database mutation commands are forbidden in unattended automation.
// This scanner only reads source; it never invokes Supabase CLI or modifies a database.
for (const folder of [".github/workflows", "scripts"]) {
  try {
    for (const file of await walk(path.join(root, folder))) {
      const content = await readFile(file, "utf8");
      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        const active = line.replace(/#.*$/, "");
        if (/\bsupabase\s+(?:db\s+push|migration\s+repair|db\s+reset)\b/i.test(active)) {
          failures.push(`Unattended DB mutation command in ${path.relative(root, file)}:${index + 1}`);
        }
      });
    }
  } catch (error) {
    failures.push(`Unable to scan ${folder}: ${error.message}`);
  }
}

if (failures.length) {
  console.error("CREDI SELF-HEALING PREFLIGHT: BLOCKED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("CREDI SELF-HEALING PREFLIGHT: PASSED");
  console.log("Manifest/lockfile contract: verified");
  console.log("Migration filename uniqueness: verified");
  console.log("Unattended Supabase mutation guard: verified");
  console.log("Mode: read-only; no production data or remote configuration changed");
}
