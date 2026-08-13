import { execSync } from "node:child_process";

/** Block until the Postgres container answers pg_isready, or give up after ~60s. */
const DEADLINE = Date.now() + 60_000;

process.stdout.write("waiting for postgres");
while (Date.now() < DEADLINE) {
  try {
    execSync("docker compose exec -T db pg_isready -U fyagri -d fyagri", { stdio: "ignore" });
    console.log(" ✓");
    process.exit(0);
  } catch {
    process.stdout.write(".");
    // Busy-wait via Atomics so we don't need an async wrapper for a setup script.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  }
}

console.error("\npostgres did not become ready in 60s");
process.exit(1);
