import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const projects = {
  production: "fusnmvmveqdzmzohhlzm",
  preview: "yjxybhpubxhblfyfzlmk",
};
const bucketNames = ["marketplace-media", "kyc-documents", "kyb-documents"];

function fail(message) {
  throw new Error(message);
}

async function walkFiles(folder) {
  const result = [];
  async function visit(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile()) result.push(full);
    }
  }
  await visit(folder);
  return result;
}

async function verifyProject(root, project, expectedRef) {
  const folder = path.join(root, project);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(folder, "manifest.json"), "utf8"));
  } catch (error) {
    fail(`${project}: cannot read manifest.json (${error.message})`);
  }
  if (manifest.project !== project || manifest.project_ref !== expectedRef) {
    fail(`${project}: project identity mismatch`);
  }
  if (!Array.isArray(manifest.buckets)) fail(`${project}: buckets must be an array`);

  const bucketMap = new Map(manifest.buckets.map((bucket) => [bucket?.name, bucket]));
  if (bucketMap.size !== bucketNames.length) fail(`${project}: unexpected or duplicate bucket count`);

  let totalObjects = 0;
  let totalBytes = 0;
  for (const bucketName of bucketNames) {
    const bucket = bucketMap.get(bucketName);
    if (!bucket || !Array.isArray(bucket.objects)) fail(`${project}/${bucketName}: missing bucket manifest`);
    if (!Number.isSafeInteger(bucket.object_count) || bucket.object_count !== bucket.objects.length) {
      fail(`${project}/${bucketName}: object count mismatch`);
    }

    const bucketFolder = path.resolve(folder, bucketName);
    let bucketBytes = 0;
    const expectedPaths = new Set();
    for (const object of bucket.objects) {
      if (!object || typeof object.key !== "string" || !object.key || object.key.startsWith("/") ||
          object.key.includes("\\") || object.key.split("/").some((part) => part === "." || part === ".." || part === "")) {
        fail(`${project}/${bucketName}: unsafe object key`);
      }
      if (!Number.isSafeInteger(object.bytes) || object.bytes < 0) {
        fail(`${project}/${bucketName}/${object.key}: invalid byte count`);
      }
      if (typeof object.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(object.sha256)) {
        fail(`${project}/${bucketName}/${object.key}: invalid SHA-256`);
      }

      const localPath = path.resolve(bucketFolder, ...object.key.split("/"));
      if (!localPath.startsWith(bucketFolder + path.sep)) {
        fail(`${project}/${bucketName}/${object.key}: path escapes bucket folder`);
      }
      const file = await stat(localPath).catch(() => null);
      if (!file?.isFile()) fail(`${project}/${bucketName}/${object.key}: object file missing`);
      if (file.size !== object.bytes) fail(`${project}/${bucketName}/${object.key}: byte count mismatch`);
      const digest = createHash("sha256").update(await readFile(localPath)).digest("hex");
      if (digest !== object.sha256) fail(`${project}/${bucketName}/${object.key}: SHA-256 mismatch`);
      expectedPaths.add(localPath);
      bucketBytes += file.size;
    }

    const actualFiles = await walkFiles(bucketFolder);
    if (actualFiles.length !== expectedPaths.size || actualFiles.some((file) => !expectedPaths.has(path.resolve(file)))) {
      fail(`${project}/${bucketName}: unexpected or missing local object files`);
    }
    if (bucketBytes !== Number(bucket.total_bytes)) fail(`${project}/${bucketName}: total byte count mismatch`);
    totalObjects += bucket.object_count;
    totalBytes += bucketBytes;
  }

  if (totalObjects !== Number(manifest.object_count) || totalBytes !== Number(manifest.total_bytes)) {
    fail(`${project}: project totals mismatch`);
  }
  return { project, project_ref: expectedRef, buckets: bucketNames.length, objects: totalObjects, bytes: totalBytes };
}

async function verifyRoot(root) {
  const results = [];
  for (const [project, ref] of Object.entries(projects)) {
    results.push(await verifyProject(root, project, ref));
  }
  return { status: "VERIFIED", projects: results, object_contents_printed: false };
}

async function selfTest() {
  const root = await import("node:fs/promises").then((fs) => fs.mkdtemp(path.join(os.tmpdir(), "credi-storage-backup-test-")));
  try {
    for (const [project, project_ref] of Object.entries(projects)) {
      const buckets = [];
      let projectObjects = 0;
      let projectBytes = 0;
      for (const bucketName of bucketNames) {
        const bucketFolder = path.join(root, project, bucketName);
        await mkdir(bucketFolder, { recursive: true });
        const objects = [];
        if (project === "production" && bucketName === "marketplace-media") {
          const key = "user-a/example.bin";
          const content = Buffer.from("fixture-object-content");
          await mkdir(path.dirname(path.join(bucketFolder, key)), { recursive: true });
          await writeFile(path.join(bucketFolder, key), content);
          objects.push({
            key,
            bytes: content.length,
            sha256: createHash("sha256").update(content).digest("hex"),
          });
          projectObjects += 1;
          projectBytes += content.length;
        }
        buckets.push({ name: bucketName, object_count: objects.length, total_bytes: objects.reduce((sum, item) => sum + item.bytes, 0), objects });
      }
      const folder = path.join(root, project);
      await writeFile(path.join(folder, "manifest.json"), JSON.stringify({
        project, project_ref, buckets, object_count: projectObjects, total_bytes: projectBytes,
      }));
    }

    const valid = await verifyRoot(root);
    if (valid.status !== "VERIFIED") fail("self-test: valid object fixtures did not pass");
    await writeFile(path.join(root, "production", "marketplace-media", "user-a", "example.bin"), "tampered");
    let rejected = false;
    try {
      await verifyRoot(root);
    } catch {
      rejected = true;
    }
    if (!rejected) fail("self-test: tampered object was not rejected");
    console.log("Storage backup verifier self-test: PASSED (valid fixtures accepted; tampered object rejected)");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
if (args[0] === "--self-test") {
  await selfTest();
} else if (!args[0]) {
  console.error('Usage: node scripts/verify-supabase-storage-backup.mjs "<storage-backup-timestamp-folder>"');
  console.error("Or run --self-test to test the verifier without accessing real backups.");
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(await verifyRoot(path.resolve(args[0])), null, 2));
  } catch (error) {
    console.error(`Storage backup verification: FAILED — ${error.message}`);
    process.exitCode = 1;
  }
}
