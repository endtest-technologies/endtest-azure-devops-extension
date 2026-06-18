import fs from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Usage: node scripts/bump-version.mjs <major.minor.patch>');
  process.exit(1);
}

const [major, minor, patch] = version.split('.').map(Number);
const manifestPath = 'vss-extension.json';
const taskPath = 'EndtestRun/task.json';
const packagePath = 'package.json';
const taskPackagePath = 'EndtestRun/package.json';

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.version = version;
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const task = JSON.parse(fs.readFileSync(taskPath, 'utf8'));
task.version = { Major: major, Minor: minor, Patch: patch };
fs.writeFileSync(taskPath, `${JSON.stringify(task, null, 2)}\n`);

for (const file of [packagePath, taskPackagePath]) {
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  pkg.version = version;
  fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
}

console.log(`Updated extension and task versions to ${version}.`);
