#!/usr/bin/env node
// Conclui a transformação de um repositório derivado do template em repositório de produção.
//
// Uso:
//   node scripts/identity/promote.mjs --check   → só lista sobras da identidade do template
//   node scripts/identity/promote.mjs --apply   → marca produção, renomeia pacote, regenera e verifica
//
// Pré-requisito: identity/*.json já preenchidos com a nova identidade (skill identidade-producao).
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadIdentity } from "./load.mjs";
import { detect } from "./detect.mjs";

const ROOT = join(import.meta.dirname, "..", "..");
const MARKER = join(ROOT, "identity", "template.json");

/** Arquivos onde citar o template é esperado (histórico/origem). */
const ALLOWED = new Set(["identity/template.json", "package-lock.json"]);
const ALLOWED_PREFIXES = ["docs/"];

function trackedFiles() {
  const out = execFileSync("git", ["-C", ROOT, "ls-files", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
  });
  return out
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean)
    .filter((f) => !ALLOWED.has(f) && !ALLOWED_PREFIXES.some((p) => f.startsWith(p)))
    .filter((f) => !/\.(png|jpe?g|webp|ico|jar|keystore|jks)$/i.test(f));
}

/** Procura valores da identidade do template que sobraram fora de identity/template.json. */
export function findLeftovers() {
  const marker = JSON.parse(readFileSync(MARKER, "utf8"));
  const needles = [...new Set(Object.values(marker.templateIdentity))].filter((v) => v.length >= 6);
  const hits = [];
  for (const file of trackedFiles()) {
    let content;
    try {
      content = readFileSync(join(ROOT, file), "utf8");
    } catch {
      continue;
    }
    // Citar o repositório de origem (atribuição) é permitido: removido antes de procurar.
    const origin = marker.templateRepository.toLowerCase();
    const lines = content.split("\n");
    lines.forEach((line, index) => {
      const scanned = line.toLowerCase().replaceAll(origin, "");
      for (const needle of needles) {
        if (scanned.includes(needle.toLowerCase())) {
          hits.push({ file, line: index + 1, value: needle, text: line.trim().slice(0, 140) });
        }
      }
    });
  }
  return hits;
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) throw new Error(`Falhou: ${command} ${args.join(" ")}`);
}

function apply() {
  const state = detect();
  if (state.mode === "production") {
    console.log("Já está em modo produção.");
    return;
  }
  if (state.isTemplateRepo) {
    throw new Error("Este é o próprio repositório do template — promoção recusada.");
  }

  const identity = loadIdentity(); // valida os JSON antes de qualquer alteração
  if (state.templateValuesInUse.includes("appId")) {
    throw new Error("identity/app.json ainda usa o appId do template. Defina a identidade antes de promover.");
  }

  // 1. package.json raiz recebe o slug do app.
  const pkgPath = join(ROOT, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  pkg.name = identity.app.slug;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

  // 2. Marcador: produção + origem registrada (para auditoria).
  const marker = JSON.parse(readFileSync(MARKER, "utf8"));
  writeFileSync(
    MARKER,
    JSON.stringify(
      {
        ...marker,
        mode: "production",
        promotedAt: new Date().toISOString().slice(0, 10),
        repository: state.origin,
      },
      null,
      2,
    ) + "\n",
  );

  // 3. Regenera tudo e atualiza o lockfile com o novo nome.
  run("node", ["scripts/configure.mjs"]);
  run("npm", ["install", "--package-lock-only", "--ignore-scripts"]);
  console.log("\nPromovido para produção.");
}

function report() {
  const hits = findLeftovers();
  if (hits.length === 0) {
    console.log("Nenhuma sobra da identidade do template.");
    return 0;
  }
  console.log(`Sobras da identidade do template (${hits.length}):`);
  for (const hit of hits) console.log(`  ${hit.file}:${hit.line}  [${hit.value}]  ${hit.text}`);
  return 1;
}

try {
  const args = process.argv.slice(2);
  if (args.includes("--apply")) apply();
  process.exitCode = report();
} catch (error) {
  console.error(`\npromote: ${error.message}`);
  process.exit(1);
}
