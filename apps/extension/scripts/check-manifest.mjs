// Gate pós-build: falha se o manifest gerado ampliar permissões além do escopo da PoC.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../.output/chrome-mv3/manifest.json', import.meta.url));
const manifest = JSON.parse(readFileSync(path, 'utf8'));
const errors = [];
// Origens exatas dos laboratórios autorizados (espelha src/editor-page.ts LAB_ORIGINS).
const LAB_ORIGINS = ['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087'];
const EDITOR_MATCHES = LAB_ORIGINS.map(o => `${o}/*wp-admin/post.php*`);
const LOCAL_WAR = new Set(LAB_ORIGINS.map(o => `${o}/*`));

if (manifest.manifest_version !== 3) errors.push('manifest_version deve ser 3');
// Lista fechada e exata: só `scripting` (execução MAIN de funções empacotadas, após gesto).
const EXPECTED_PERMISSIONS = ['scripting'];
const EXPECTED_HOSTS = LAB_ORIGINS.map(o => `${o}/*`).sort();
if (JSON.stringify([...(manifest.permissions ?? [])].sort()) !== JSON.stringify(EXPECTED_PERMISSIONS)) errors.push(`permissions diferentes de ${EXPECTED_PERMISSIONS}: ${manifest.permissions}`);
if ((manifest.optional_permissions ?? []).length > 0) errors.push('optional_permissions não permitidas');
if (JSON.stringify([...(manifest.host_permissions ?? [])].sort()) !== JSON.stringify(EXPECTED_HOSTS)) errors.push(`host_permissions diferentes das origens de laboratório: ${manifest.host_permissions}`);
if ((manifest.optional_host_permissions ?? []).length > 0) errors.push('optional_host_permissions não permitidas');
if (manifest.externally_connectable) errors.push('externally_connectable não permitido');
if (manifest.content_security_policy) errors.push('CSP customizada não permitida');
if (JSON.stringify(manifest).includes('<all_urls>')) errors.push('<all_urls> encontrado');

const scripts = manifest.content_scripts ?? [];
if (scripts.length !== 2) errors.push(`esperados 2 content scripts, encontrados ${scripts.length}`);
for (const cs of scripts) {
  if (cs.all_frames !== false) errors.push(`${cs.js}: all_frames deve ser false`);
  if (cs.match_about_blank || cs.match_origin_as_fallback) errors.push(`${cs.js}: about:blank/fallback não permitidos`);
  const matches = [...(cs.matches ?? [])].sort();
  if (JSON.stringify(matches) !== JSON.stringify([...EDITOR_MATCHES].sort())) {
    errors.push(`${cs.js}: matches diferentes das origens de laboratório: ${matches}`);
  }
}
if (scripts.filter(cs => cs.world === 'MAIN').length !== 1) errors.push('esperado exatamente 1 script MAIN');

for (const war of manifest.web_accessible_resources ?? []) {
  for (const m of war.matches ?? []) if (!LOCAL_WAR.has(m)) errors.push(`web_accessible_resources fora das origens de laboratório: ${m}`);
  for (const r of war.resources ?? []) if (!/\.css$/.test(r)) errors.push(`recurso exposto não-CSS: ${r}`);
}

if (errors.length) {
  console.error(`check-manifest: FALHOU\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`check-manifest: OK (${scripts.length} content scripts, permissions [scripting], host_permissions exatas, origens ${LAB_ORIGINS.join(' ')})`);
