// Idempotently tunes the generated Android project for a landscape,
 // full-bleed, 120Hz tablet game: hardware acceleration, large heap (big
 // WebGL textures), landscape lock, and configChanges that stop the WebView
 // from recreating (game restart!) on rotation / density / DeX resize.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const file = join(process.cwd(), 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!existsSync(file)) { console.log('patch-android: no android project yet (run: npm run cap:add)'); process.exit(0); }
let x = readFileSync(file, 'utf8');
const changes = [];
function ensure(re, replacement, label) {
  if (!re.test(x)) { x = replacement(x); changes.push(label); }
}
ensure(/android:hardwareAccelerated/, s => s.replace(/<application\b/, '<application android:hardwareAccelerated="true"'), 'hardwareAccelerated');
ensure(/android:largeHeap/, s => s.replace(/<application\b/, '<application android:largeHeap="true"'), 'largeHeap');
// MainActivity: landscape + keep WebView alive across resize/rotation/fold
x = x.replace(/(<activity[^>]*android:name="[^"]*MainActivity"[^>]*?)(>|\s*\/>)/s, (m, attrs, close) => {
  let a = attrs;
  if (!/screenOrientation=/.test(a)) a = a.replace(/android:name="([^"]+)"/, 'android:name="$1" android:screenOrientation="landscape"');
  if (!/configChanges=/.test(a)) {
    const wanted = 'orientation|screenSize|keyboardHidden|density|fontScale|smallestScreenSize|screenLayout|uiMode';
    a = a.replace(/android:name="([^"]+)"/, `android:name="$1" android:configChanges="${wanted}"`);
  }
  if (!/windowSoftInputMode=/.test(a)) a = a.replace(/android:name="([^"]+)"/, 'android:name="$1" android:windowSoftInputMode="adjustPan"');
  changes.push('activity landscape/configChanges');
  return a + close;
});
writeFileSync(file, x);
console.log('patch-android:', changes.length ? changes.join(', ') : 'already patched');
