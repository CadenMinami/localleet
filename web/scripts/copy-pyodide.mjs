// Copies Pyodide (Python for the browser) into public/pyodide so the app serves it
// itself and never needs the internet to run code. Runs after `npm install`.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, '..', 'node_modules', 'pyodide');
const target = join(here, '..', 'public', 'pyodide');
const skip = (name) => /\.(md|html|d\.ts|map|whl)$/.test(name) || name === 'package.json' || name === 'node_modules';

mkdirSync(target, { recursive: true });
for (const name of readdirSync(source)) {
  if (!skip(name)) cpSync(join(source, name), join(target, name));
}
console.log(`pyodide copied to ${target}`);
