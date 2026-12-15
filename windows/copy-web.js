/* copies the web system (../index.html, css, js, icons, docs) into app/ so the installer works offline */
const fs = require('fs'), path = require('path'), src = path.join(__dirname, '..'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true }); fs.mkdirSync(dst, { recursive: true });
const cp = (a) => { const s = path.join(src, a), d = path.join(dst, a); if (!fs.existsSync(s)) return; if (fs.statSync(s).isDirectory()) { fs.mkdirSync(d, { recursive: true }); fs.readdirSync(s).forEach(x => cp(path.join(a, x))); } else fs.copyFileSync(s, d); };
['index.html', 'manifest.json', 'css', 'js', 'icons', 'docs'].forEach(cp);
/* no service worker inside the desktop app */
[path.join(dst, 'index.html'), path.join(dst, 'js', 'boot.js')].forEach(ix => { if (fs.existsSync(ix)) fs.writeFileSync(ix, fs.readFileSync(ix, 'utf8').replace(/if \("serviceWorker" in navigator[\s\S]*?\.catch\(\(\) => \{\}\);/, '')); });
console.log('web app copied to', dst);
