import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const expectedProjects = {
  production: "fusnmvmveqdzmzohhlzm",
  preview: "yjxybhpubxhblfyfzlmk",
};
const expectedFiles = ["roles.sql", "schema.sql", "data.sql"];

function fail(message) {
  throw new Error(message);
}

async function verifyProject(root, project, expectedRef) {
  const folder = path.join(root, project);
  const manifestPath = path.join(folder, "manifest.json");
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    fail(`${project}: cannot read manifest.json (${error.message})`);
  }

  if (manifest.project !== project) fail(`${project}: manifest project label mismatch`);
  if (manifest.project_ref !== expectedRef) fail(`${project}: project_ref mismatch`);
  if (!Array.isArray(manifest.files)) fail(`${project}: manifest.files must be an array`);

  const entries = new Map();
  for (const entry of manifest.files) {
    if (!entry || typeof entry.name !== "string" || /[\\/]/.test(entry.name) || entry.name === "." || entry.name === "..") {
      fail(`${project}: unsafe or invalid manifest filename`);
    }
    if (entries.has(entry.name)) fail(`${project}: duplicate manifest entry ${entry.name}`);
    entries.set(entry.name, entry);
  }

  for (const name of expectedFiles) {
    const entry = entries.get(name);
    if (!entry) fail(`${project}: missing manifest entry ${name}`);
    if (!Number.isSafeInteger(entry.bytes) || entry.bytes <= 0) {
      fail(`${project}/${name}: invalid byte count`);
    }
    if (typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
      fail(`${project}/${name}: invalid SHA-256 format`);
    }

    const filePath = path.join(folder, name);
    const fileInfo = await stat(filePath).catch(() => null);
    if (!fileInfo?.isFile()) fail(`${project}/${name}: file missing`);
    if (fileInfo.size !== entry.bytes) fail(`${project}/${name}: byte count mismatch`);

    const bytes = await readFile(filePath);
    const actualHash = createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== entry.sha256) fail(`${project}/${name}: SHA-256 mismatch`);
  }

  const actualFiles = (await readdir(folder)).filter((name) => expectedFiles.includes(name)).sort();
  if (actualFiles.length !== expectedFiles.length) fail(`${project}: expected exactly three SQL dump files`);

  return { project, project_ref: expectedRef, verified_files: expectedFiles.length };
}

async function verifyRoot(root) {
  const results = [];
  for (const [project, ref] of Object.entries(expectedProjects)) {
    results.push(await verifyProject(root, project, ref));
  }
  return { status: "VERIFIED", projects: results, sql_contents_printed: false };
}

async function selfTest() {
  const root = await mkdtemp(path.join(os.tmpdir(), "credi-backup-manifest-test-"));
  try {
    for (const [project, project_ref] of Object.entries(expectedProjects)) {
      const folder = path.join(root, project);
      const { mkdir } = await import("node:fs/promises");
      await mkdir(folder, { recursive: true });
      const files = [];
      for (const name of expectedFiles) {
        const content = `test fixture: ${project}/${name}\n`;
        await writeFile(path.join(folder, name), content);
        files.push({
          name,
          bytes: Buffer.byteLength(content),
          sha256: createHash("sha256").update(content).digest("hex"),
        });
      }
      await writeFile(path.join(folder, "manifest.json"), JSON.stringify({ project, project_ref, files }));
    }

    const good = await verifyRoot(root);
    if (good.status !== "VERIFIED") fail("self-test: valid fixtures did not pass");

    await writeFile(path.join(root, "production", "roles.sql"), "tampered fixture\n");
    let rejected = false;
    try {
      await verifyRoot(root);
    } catch {
      rejected = true;
    }
    if (!rejected) fail("self-test: tampered dump was not rejected");
    console.log("Backup manifest verifier self-test: PASSED (valid fixtures accepted; tampered fixture rejected)");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
if (args[0] === "--self-test") {
  await selfTest();
} else {
  const root = args[0];
  if (!root) {
    console.error('Usage: node scripts/verify-supabase-backup-manifests.mjs "<backup-timestamp-folder>"');
    console.error("Or run --self-test to test the verifier without accessing real backups.");
    process.exitCode = 2;
  } else {
    try {
      const result = await verifyRoot(path.resolve(root));
      console.log(JSON.stringify(result, null, 2));
    } catch (error) {
      console.error(`Backup verification: FAILED — ${error.message}`);
      process.exitCode = 1;
    }
  }
}
