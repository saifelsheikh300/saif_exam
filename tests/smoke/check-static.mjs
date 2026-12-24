// Smoke checks for the static site and Supabase folder. No dependencies.
// Run from the repo root: node tests/smoke/check-static.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
let failures = 0;
let passes = 0;

function check(name, ok, detail = '') {
  if (ok) {
    passes += 1;
    console.log(`PASS ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ''}`);
  }
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git' || entry === 'node_modules') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(root);
const rel = (p) => relative(root, p).split('\\').join('/');

// 1. Every page in the root has a doctype and a title.
const htmlPages = files.filter((f) => f.endsWith('.html') && dirname(f) === root);
check('root pages found', htmlPages.length >= 10, `found ${htmlPages.length}`);
for (const page of htmlPages) {
  const html = readFileSync(page, 'utf8');
  check(`page has doctype and title: ${rel(page)}`, /<!doctype html>/i.test(html) && /<title>[^<]+<\/title>/i.test(html));
}

// 2. Local scripts, styles and page links resolve to real files.
for (const page of htmlPages) {
  const html = readFileSync(page, 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"#?]+)(?:[?#][^"]*)?"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:|tel:|data:|javascript:)/i.test(ref) || ref.startsWith('//')) continue;
    const target = ref.startsWith('/') ? join(root, ref) : join(dirname(page), ref);
    const candidates = [target, `${target}.html`, join(target, 'index.html')];
    const found = candidates.some((c) => existsSync(c) && statSync(c).isFile());
    check(`local reference resolves: ${rel(page)} -> ${ref}`, found);
  }
}

// 3. Every browser module parses.
const jsFiles = files.filter((f) => f.endsWith('.js') && rel(f).startsWith('js/'));
check('browser modules found', jsFiles.length > 0);
for (const file of jsFiles) {
  const res = spawnSync(process.execPath, ['--experimental-default-type=module', '--check', file], { encoding: 'utf8' });
  check(`module parses: ${rel(file)}`, res.status === 0, (res.stderr || '').split('\n').slice(0, 3).join(' ').slice(0, 200));
}

// 4. Every edge function has an entry file and a verify_jwt setting in config.toml.
const config = readFileSync(join(root, 'supabase', 'config.toml'), 'utf8');
const fnDirs = readdirSync(join(root, 'supabase', 'functions')).filter((d) => !d.startsWith('_') && statSync(join(root, 'supabase', 'functions', d)).isDirectory());
for (const fn of fnDirs) {
  check(`function has entry file: ${fn}`, existsSync(join(root, 'supabase', 'functions', fn, 'index.ts')));
  const section = new RegExp(`\\[functions\\.${fn}\\][^\\[]*verify_jwt\\s*=\\s*(true|false)`);
  check(`function has verify_jwt in config.toml: ${fn}`, section.test(config));
}

// 5. Platform secrets must not be selectable by a provider row.
const providersSrc = readFileSync(join(root, 'supabase', 'functions', '_shared', 'providers.ts'), 'utf8');
check('provider secret allowlist present', /ALLOWED_SECRET_NAMES/.test(providersSrc) && /isAllowedSecretName/.test(providersSrc));
check('no Supabase platform secret in provider allowlist', !/['"]SUPABASE_/.test(providersSrc));

// 6. Migrations are numbered and unique.
const migrations = readdirSync(join(root, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
const numbers = migrations.map((m) => m.slice(0, 4));
check('migrations found', migrations.length > 0, `found ${migrations.length}`);
check('migration numbers unique', new Set(numbers).size === numbers.length);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
