#!/usr/bin/env node
// WebMaster PoC laboratory bootstrap (idempotent).
//
//   node infra/poc/bootstrap.mjs          # verify inventory, create missing secrets/plugins, start, install, check
//   node infra/poc/bootstrap.mjs check    # read-only: inventory + versions + HTTP/login/editor checks
//
// Operates only on Compose project `webmaster-poc`. It never removes containers, volumes or networks.
// Secrets live in infra/poc/.local/secrets (git-ignored) and are passed to containers as files or stdin,
// never as command-line arguments. Output is redacted against every known secret value.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT = 'webmaster-poc';
const DOCKER = process.env.WEBMASTER_POC_DOCKER ?? 'C:/Program Files/Docker/Docker/resources/bin/docker.exe';
const COMPOSE_FILE = join(HERE, 'compose.yaml');
const LOCK = JSON.parse(readFileSync(join(HERE, 'lab.lock.json'), 'utf8'));
const LOCAL = join(HERE, '.local');
const SECRETS = join(LOCAL, 'secrets');
const DOWNLOADS = join(LOCAL, 'downloads');
const STATE_FILE = join(LOCAL, 'lab-state.json');
const ADMIN_USER = 'wmpoc-admin';
const ADMIN_EMAIL = 'lab-admin@example.test';
const SITES = ['a', 'b'];
const SECRET_NAMES = ['db-a-password', 'db-a-root-password', 'db-b-password', 'db-b-root-password', 'wp-a-admin-password', 'wp-b-admin-password'];
const EXPECTED = {
  containers: ['db-a', 'wp-a', 'db-b', 'wp-b'].map(s => `${PROJECT}-${s}-1`),
  volumes: ['db-a-data', 'wp-a-html', 'db-b-data', 'wp-b-html'].map(v => `${PROJECT}_${v}`),
  networks: ['net-a', 'net-b'].map(n => `${PROJECT}_${n}`),
};

const mode = process.argv[2] ?? 'up';
if (!['up', 'check'].includes(mode)) fail(`Unknown mode "${mode}". Use "up" or "check".`);

const knownSecrets = [];
function redact(text) {
  let out = String(text ?? '');
  for (const secret of knownSecrets) out = out.split(secret).join('[redacted]');
  return out;
}
function log(message) { console.log(redact(message)); }
function fail(message) { console.error(`ERROR: ${redact(message)}`); process.exit(1); }

function docker(args, { input, allowFail = false } = {}) {
  const result = spawnSync(DOCKER, args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (result.error) fail(`Cannot run docker: ${result.error.message}`);
  const out = { code: result.status, stdout: redact(result.stdout).trim(), stderr: redact(result.stderr).trim() };
  if (out.code !== 0 && !allowFail) fail(`docker ${args.slice(0, 6).join(' ')} … exited ${out.code}\n${out.stderr.split('\n').slice(-8).join('\n')}`);
  return out;
}
const compose = (args, options) => docker(['compose', '-p', PROJECT, '-f', COMPOSE_FILE, ...args], options);
const wp = (site, args, options) => compose(['run', '--rm', '-T', `cli-${site}`, 'wp', ...args], options);

// ---------- inventory: refuse anything unexpected ----------
function listNames(kind, filter) {
  const command = kind === 'containers' ? ['ps', '-a'] : [kind === 'volumes' ? 'volume' : 'network', 'ls'];
  const { stdout } = docker([...command, '--filter', filter, '--format', kind === 'containers' ? '{{.Names}}' : '{{.Name}}']);
  return stdout ? stdout.split(/\r?\n/).filter(Boolean) : [];
}
function inventory() {
  const found = {};
  for (const kind of ['containers', 'volumes', 'networks']) {
    const labeled = listNames(kind, `label=com.docker.compose.project=${PROJECT}`);
    const marked = new Set(listNames(kind, 'label=org.webmaster.poc=lab'));
    const byName = listNames(kind, `name=${PROJECT}`);
    for (const name of byName) {
      if (!labeled.includes(name)) fail(`${kind.slice(0, -1)} "${name}" uses the ${PROJECT} name but not its Compose label; refusing to touch it.`);
    }
    for (const name of labeled) {
      if (!EXPECTED[kind].includes(name)) fail(`Unexpected ${kind.slice(0, -1)} "${name}" in project ${PROJECT}; inspect it manually, nothing was changed.`);
      if (!marked.has(name)) fail(`${kind.slice(0, -1)} "${name}" lacks label org.webmaster.poc=lab; refusing.`);
    }
    found[kind] = labeled;
  }
  return found;
}

// ---------- secrets ----------
function loadSecrets(createMissing, hasVolumes) {
  mkdirSync(SECRETS, { recursive: true });
  const missing = SECRET_NAMES.filter(name => !existsSync(join(SECRETS, name)));
  if (missing.length > 0) {
    if (!createMissing) fail(`Missing secret files (${missing.join(', ')}); run bootstrap in "up" mode.`);
    if (hasVolumes) fail(`Lab volumes exist but secret files are missing (${missing.join(', ')}); refusing to generate new ones that would not match the stored databases.`);
    for (const name of missing) {
      writeFileSync(join(SECRETS, name), randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' });
      try { chmodSync(join(SECRETS, name), 0o600); } catch { /* best effort on Windows */ }
    }
    log(`Generated ${missing.length} secret file(s) in infra/poc/.local/secrets (values not shown).`);
  }
  const values = {};
  for (const name of SECRET_NAMES) {
    const value = readFileSync(join(SECRETS, name), 'utf8').trim();
    if (value.length < 32) fail(`Secret ${name} is shorter than expected; refusing.`);
    values[name] = value;
    knownSecrets.push(value);
  }
  return values;
}

// ---------- plugin archives ----------
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');
async function ensureArchives(allowDownload) {
  mkdirSync(DOWNLOADS, { recursive: true });
  for (const plugin of LOCK.plugins) {
    const target = join(DOWNLOADS, plugin.file);
    if (!existsSync(target)) {
      if (!allowDownload) fail(`Missing ${plugin.file}; run bootstrap in "up" mode.`);
      log(`Downloading ${plugin.slug} ${plugin.version} from ${plugin.url}`);
      const response = await fetch(plugin.url, { redirect: 'follow' });
      if (!response.ok) fail(`Download of ${plugin.slug} failed with HTTP ${response.status}.`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (sha256(bytes) !== plugin.sha256) fail(`SHA-256 mismatch for downloaded ${plugin.file}; file discarded.`);
      writeFileSync(`${target}.part`, bytes);
      renameSync(`${target}.part`, target);
    }
    const actual = sha256(readFileSync(target));
    if (actual !== plugin.sha256) fail(`SHA-256 mismatch for ${plugin.file} (expected ${plugin.sha256}, got ${actual}); remove it manually after review.`);
    log(`Archive ${plugin.file}: sha256 ${actual} OK`);
  }
}

// ---------- per-site WordPress setup ----------
function ensureSite(site, secrets) {
  const config = LOCK.sites[site];
  const record = { site, url: config.url };
  if (wp(site, ['core', 'is-installed'], { allowFail: true }).code !== 0) {
    if (mode !== 'up') fail(`Site ${site} is not installed.`);
    wp(site, ['core', 'install', `--url=${config.url}`, `--title=${config.title}`, `--admin_user=${ADMIN_USER}`,
      `--admin_email=${ADMIN_EMAIL}`, '--skip-email', '--prompt=admin_password'], { input: `${secrets[`wp-${site}-admin-password`]}\n` });
    log(`[${site}] WordPress installed.`);
  } else log(`[${site}] WordPress already installed; preserved.`);

  for (const option of ['siteurl', 'home']) {
    const value = wp(site, ['option', 'get', option]).stdout;
    if (value !== config.url) fail(`[${site}] option ${option} is "${value}", expected ${config.url}; refusing to continue.`);
  }
  const admin = wp(site, ['user', 'get', ADMIN_USER, '--field=roles'], { allowFail: true });
  if (admin.code !== 0 || !admin.stdout.includes('administrator')) fail(`[${site}] lab administrator ${ADMIN_USER} not found.`);

  record.plugins = {};
  for (const plugin of LOCK.plugins) {
    const installed = wp(site, ['plugin', 'is-installed', plugin.slug], { allowFail: true }).code === 0;
    if (!plugin.sites.includes(site)) {
      if (installed) fail(`[${site}] ${plugin.slug} is installed but must not be on this site.`);
      continue;
    }
    if (!installed) {
      if (mode !== 'up') fail(`[${site}] ${plugin.slug} not installed.`);
      wp(site, ['plugin', 'install', `/plugins/${plugin.file}`]);
      log(`[${site}] ${plugin.slug} installed from verified archive.`);
    }
    const version = wp(site, ['plugin', 'get', plugin.slug, '--field=version']).stdout;
    if (version !== plugin.version) fail(`[${site}] ${plugin.slug} version ${version} differs from pinned ${plugin.version}; refusing.`);
    if (wp(site, ['plugin', 'is-active', plugin.slug], { allowFail: true }).code !== 0) {
      if (mode !== 'up') fail(`[${site}] ${plugin.slug} inactive.`);
      wp(site, ['plugin', 'activate', plugin.slug]);
      log(`[${site}] ${plugin.slug} activated.`);
    }
    const entry = { version, archiveSha256: plugin.sha256, source: plugin.url };
    if (plugin.slug === 'elementor') {
      const checksums = wp(site, ['plugin', 'verify-checksums', plugin.slug], { allowFail: true });
      entry.wordpressOrgFileChecksums = checksums.code === 0 ? 'pass' : `fail (exit ${checksums.code})`;
    }
    record.plugins[plugin.slug] = entry;
  }

  // Atomic / Editor V4: experiment `e_atomic_elements` defined in modules/atomic-widgets/module.php of the installed version.
  const experiment = LOCK.atomicExperiment;
  const before = wp(site, ['elementor', 'experiments', 'status', experiment], { allowFail: true });
  record.atomic = { experiment, statusBefore: before.code === 0 ? before.stdout : `unavailable (exit ${before.code})` };
  // `status` prints exactly "active" or "inactive" (core/experiments/wp-cli.php).
  if (before.code === 0 && before.stdout !== 'active') {
    if (mode !== 'up') fail(`[${site}] ${experiment} is not active.`);
    wp(site, ['elementor', 'experiments', 'activate', experiment]);
  }
  const after = wp(site, ['elementor', 'experiments', 'status', experiment], { allowFail: true });
  record.atomic.statusAfter = after.code === 0 ? after.stdout : `unavailable (exit ${after.code})`;
  const features = wp(site, ['eval', [
    '$m = \\Elementor\\Plugin::$instance->experiments;',
    'foreach ($m->get_features() as $n => $f) {',
    '  if (preg_match("/atomic|v4|opt_in|classes|variables|components|interactions/", $n))',
    '    echo $n, "=", $m->is_feature_active($n) ? "active" : "inactive", "\\n";',
    '}',
  ].join(' ')], { allowFail: true });
  record.atomic.relatedFeatures = features.code === 0 ? features.stdout.split('\n').filter(Boolean) : [`unavailable (exit ${features.code})`];

  // Empty test page, identified by slug; never writes Elementor data.
  const ids = wp(site, ['post', 'list', '--post_type=page', `--name=${config.pageSlug}`, '--post_status=any', '--format=ids']).stdout.split(/\s+/).filter(Boolean);
  if (ids.length > 1) fail(`[${site}] more than one page with slug ${config.pageSlug}; refusing.`);
  let pageId = ids[0];
  if (!pageId) {
    if (mode !== 'up') fail(`[${site}] test page missing.`);
    pageId = wp(site, ['post', 'create', '--post_type=page', '--post_status=publish', `--post_title=WebMaster PoC ${site.toUpperCase()} (vazia)`, `--post_name=${config.pageSlug}`, '--porcelain']).stdout;
    log(`[${site}] test page created.`);
  }
  if (!/^\d+$/.test(pageId)) fail(`[${site}] unexpected page id.`);
  const content = wp(site, ['post', 'get', pageId, '--field=post_content']).stdout;
  const elementorData = wp(site, ['post', 'meta', 'get', pageId, '_elementor_data'], { allowFail: true }).stdout;
  record.page = {
    id: Number(pageId), slug: config.pageSlug, emptyContent: content === '', elementorDataPresent: elementorData !== '',
    frontend: `${config.url}/?page_id=${pageId}`, editor: `${config.url}/wp-admin/post.php?post=${pageId}&action=elementor`,
  };

  record.versions = {
    wordpress: wp(site, ['core', 'version']).stdout,
    phpWeb: compose(['exec', '-T', `wp-${site}`, 'php', '-r', 'echo PHP_VERSION;']).stdout,
    database: compose(['exec', '-T', `db-${site}`, 'mariadbd', '--version']).stdout,
    wpcli: wp(site, ['cli', 'version']).stdout,
    theme: JSON.parse(wp(site, ['theme', 'list', '--status=active', '--fields=name,version', '--format=json']).stdout),
    plugins: JSON.parse(wp(site, ['plugin', 'list', '--fields=name,status,version', '--format=json']).stdout),
  };
  return record;
}

// ---------- HTTP checks from the host (statuses and booleans only) ----------
async function httpChecks(record, password) {
  const { url, page } = record;
  const result = {};
  const front = await fetch(page.frontend, { redirect: 'manual' });
  result.frontendStatus = front.status;
  const loginPage = await fetch(`${url}/wp-login.php`, { redirect: 'manual' });
  result.loginPageStatus = loginPage.status;
  const anonymousEditor = await fetch(page.editor, { redirect: 'manual' });
  result.editorAnonymousStatus = anonymousEditor.status;
  result.editorAnonymousRedirectsToLogin = (anonymousEditor.headers.get('location') ?? '').includes('wp-login.php');

  const body = new URLSearchParams({ log: ADMIN_USER, pwd: password, 'wp-submit': 'Log In', redirect_to: page.editor, testcookie: '1' });
  const login = await fetch(`${url}/wp-login.php`, {
    method: 'POST', redirect: 'manual', body,
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: 'wordpress_test_cookie=WP%20Cookie%20check' },
  });
  const cookies = login.headers.getSetCookie().map(c => c.split(';')[0]).filter(c => !c.endsWith('='));
  result.loginStatus = login.status;
  result.loginSetsLoggedInCookie = cookies.some(c => c.startsWith('wordpress_logged_in_'));
  let editor = await fetch(page.editor, { redirect: 'manual', headers: { cookie: cookies.join('; ') } });
  if (editor.status === 302) {
    // Elementor may redirect the first admin request after activation (one-time onboarding). Record the
    // same-origin admin path only (no query values) and retry once; never follow to other origins.
    const location = new URL(editor.headers.get('location') ?? '', url);
    result.editorFirstRedirect = location.origin === url ? location.pathname : 'other-origin';
    if (location.origin === url && location.pathname.startsWith('/wp-admin/')) {
      await fetch(location, { redirect: 'manual', headers: { cookie: cookies.join('; ') } });
      editor = await fetch(page.editor, { redirect: 'manual', headers: { cookie: cookies.join('; ') } });
    }
  }
  const html = await editor.text();
  result.editorStatus = editor.status;
  result.editorHtmlHasElementorEditor = /elementor-editor-active|elementor-editor-wrapper/.test(html);
  result.editorHtmlHasElementorConfig = html.includes('ElementorConfig');
  return result;
}

// ---------- main ----------
log(`Mode: ${mode}; project ${PROJECT}; docker ${docker(['version', '--format', '{{.Server.Version}}']).stdout}`);
const found = inventory();
log(`Inventory OK: ${found.containers.length} container(s), ${found.volumes.length} volume(s), ${found.networks.length} network(s) of ${PROJECT}.`);
const secrets = loadSecrets(mode === 'up', found.volumes.length > 0);
await ensureArchives(mode === 'up');
compose(['config', '--quiet']);
log('compose config --quiet: OK');
if (mode === 'up') {
  compose(['up', '-d', '--wait', '--wait-timeout', '300', 'db-a', 'wp-a', 'db-b', 'wp-b']);
  log('Services up and healthy.');
}
const health = compose(['ps', '--format', '{{.Service}} {{.State}} {{.Health}}']).stdout.split('\n');
log(`Health: ${health.join(' | ')}`);
if (health.length !== 4 || health.some(line => !/running healthy$/.test(line))) fail('Not all four services are running and healthy.');

const state = { checkedAt: new Date().toISOString(), mode, health, sites: {} };
for (const site of SITES) {
  const record = ensureSite(site, secrets);
  record.http = await httpChecks(record, secrets[`wp-${site}-admin-password`]);
  state.sites[site] = record;
}
mkdirSync(LOCAL, { recursive: true });
writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
log(JSON.stringify(state, null, 2));
const ok = SITES.every(site => {
  const h = state.sites[site].http;
  return h.frontendStatus === 200 && h.loginPageStatus === 200 && h.loginStatus === 302 && h.loginSetsLoggedInCookie &&
    h.editorStatus === 200 && h.editorHtmlHasElementorEditor && h.editorAnonymousRedirectsToLogin;
});
if (!ok) fail('HTTP/login/editor checks did not all pass; see the state above.');
log('All checks passed. State written to infra/poc/.local/lab-state.json.');
