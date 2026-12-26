// Bundles the web game into dist/ for Capacitor (no build step / transpiler needed:
// the game ships as native ES modules + CSS, which WebViews run directly).
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const item of ['index.html', 'dice-milk.html', 'manifest.webmanifest', 'css', 'js', 'icons']) {
  const src = join(root, item);
  if (existsSync(src)) cpSync(src, join(dist, item), { recursive: true });
}
console.log('dist/ built for Capacitor (webDir = dist)');
