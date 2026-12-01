// Gate pós-build: falha se o manifest gerado ampliar permissões além do escopo da PoC.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../.output/chrome-mv3/manifest.json', import.meta.url));
const manifest = JSON.parse(readFileSync(path, 'utf8'));
const errors = [];
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)\//;
const EDITOR = /^https?:\/\/(localhost|127\.0\.0\.1)\/\*wp-admin\/post\.php\*$/;

if (manifest.manifest_version !== 3) errors.push('manifest_version deve ser 3');
if ((manifest.permissions ?? []).length > 0) errors.push(`permissions não vazias: ${manifest.permissions}`);
if ((manifest.optional_permissions ?? []).length > 0) errors.push('optional_permissions não permitidas');
if ((manifest.host_permissions ?? []).length > 0) errors.push(`host_permissions: ${manifest.host_permissions}`);
if ((manifest.optional_host_permissions ?? []).length > 0) errors.push('optional_host_permissions não permitidas');
if (manifest.externally_connectable) errors.push('externally_connectable não permitido');
if (manifest.content_security_policy) errors.push('CSP customizada não permitida');
if (JSON.stringify(manifest).includes('<all_urls>')) errors.push('<all_urls> encontrado');

const scripts = manifest.content_scripts ?? [];
if (scripts.length !== 2) errors.push(`esperados 2 content scripts, encontrados ${scripts.length}`);
for (const cs of scripts) {
  if (cs.all_frames !== false) errors.push(`${cs.js}: all_frames deve ser false`);
  if (cs.match_about_blank || cs.match_origin_as_fallback) errors.push(`${cs.js}: about:blank/fallback não permitidos`);
  for (const m of cs.matches ?? []) if (!EDITOR.test(m)) errors.push(`${cs.js}: match fora do editor local: ${m}`);
}
if (scripts.filter(cs => cs.world === 'MAIN').length !== 1) errors.push('esperado exatamente 1 script MAIN');

for (const war of manifest.web_accessible_resources ?? []) {
  for (const m of war.matches ?? []) if (!LOCAL.test(m)) errors.push(`web_accessible_resources fora de localhost: ${m}`);
  for (const r of war.resources ?? []) if (!/\.css$/.test(r)) errors.push(`recurso exposto não-CSS: ${r}`);
}

if (errors.length) {
  console.error(`check-manifest: FALHOU\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`check-manifest: OK (${scripts.length} content scripts, permissions vazias, hosts locais)`);
