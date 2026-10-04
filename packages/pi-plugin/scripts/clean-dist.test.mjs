import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./clean-dist.mjs", import.meta.url));

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mc-clean-dist-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pkg = join(root, "package");
  const foreign = join(root, "foreign");
  const scripts = join(pkg, "scripts");
  mkdirSync(scripts, { recursive: true });
  mkdirSync(join(foreign, "dist"), { recursive: true });
  writeFileSync(join(foreign, "dist", "index.js"), "foreign");
  const localScript = join(scripts, "clean-dist.mjs");
  copyFileSync(script, localScript);
  return {
    dist: join(pkg, "dist"),
    foreign,
    run(...args) {
      const result = spawnSync(process.execPath, [localScript, ...args], {
        cwd: foreign,
        encoding: "utf8",
      });
      assert.equal(result.error, undefined);
      assert.equal(result.signal, null);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(existsSync(join(foreign, "dist", "index.js")), true);
    },
  };
}

test("normal cleanup accepts an absent dist and never uses the foreign cwd", (t) => {
  const f = fixture(t);
  f.run();
  assert.equal(existsSync(f.dist), false);
});

test("normal cleanup removes only generated entries and hyphenated JS chunks", (t) => {
  const f = fixture(t);
  const outputs = [
    "index.js",
    "subagent-entry.js",
    "historian-calibration-extension.js",
    "transformers-web.js",
    "transformers-node-wasm.js",
    "chunk-STALE.js",
  ];
  const keep = ["plain.js", "chunk-STALE.js.map", "config.json", "binary.wasm"];
  mkdirSync(join(f.dist, "assets"), { recursive: true });
  for (const name of [...outputs, ...keep])
    writeFileSync(join(f.dist, name), "fixture");
  writeFileSync(join(f.dist, "assets", "index.js"), "nested");
  f.run();
  for (const name of outputs)
    assert.equal(existsSync(join(f.dist, name)), false, name);
  assert.deepEqual(readdirSync(f.dist).sort(), [...keep, "assets"].sort());
  assert.equal(existsSync(join(f.dist, "assets", "index.js")), true);
  f.run();
  assert.deepEqual(readdirSync(f.dist).sort(), [...keep, "assets"].sort());
});

test("explicit --all removes only the script-relative output directory", (t) => {
  const f = fixture(t);
  mkdirSync(join(f.dist, "nested"), { recursive: true });
  writeFileSync(join(f.dist, "nested", "sentinel.json"), "fixture");
  f.run("--all");
  assert.equal(existsSync(f.dist), false);
});

test("explicit --all is idempotent when outputs do not exist", (t) => {
  const f = fixture(t);
  f.run("--all");
  f.run("--all");
  assert.equal(existsSync(f.dist), false);
});
