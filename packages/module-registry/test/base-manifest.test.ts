import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { builtinModules, validateDefinitionManifestConsistency } from "../src/index.ts";

const baseSkip = existsSync(new URL("../../../modules/base", import.meta.url))
  ? false
  : "modules/base is not present (fetch with scripts/fetch-module.sh base)";
const wrapperSkip = existsSync(new URL("../../../modules/wrapper", import.meta.url))
  ? false
  : "modules/wrapper is not present (fetch with scripts/fetch-module.sh wrapper)";

test("BASE's module-owned manifest matches the HOME registry", { skip: baseSkip }, async () => {
  const manifest = JSON.parse(await readFile(new URL("../../../modules/base/devmoter.module.json", import.meta.url), "utf8"));
  const definition = builtinModules.find(module => module.id === "base");
  assert.ok(definition);
  assert.deepEqual(validateDefinitionManifestConsistency(definition, manifest), []);
});

test("Wrapper's module-owned manifest matches the HOME registry", { skip: wrapperSkip }, async () => {
  const manifest = JSON.parse(await readFile(new URL("../../../modules/wrapper/devmoter.module.json", import.meta.url), "utf8"));
  const definition = builtinModules.find(module => module.id === "wrapper");
  assert.ok(definition);
  assert.deepEqual(validateDefinitionManifestConsistency(definition, manifest), []);
});
