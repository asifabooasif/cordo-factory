/* App-shell cache so the system opens without internet. Data offline is handled by Firestore / IndexedDB. */
const V = 'lfe-v3.10.0', FILES = ['./', 'index.html', 'css/app.css', 'manifest.json', 'icons/icon.svg', 'js/core/util.js', 'js/core/store.js', 'js/core/ledger.js', 'js/core/tx.js', 'js/core/costing.js', 'js/core/ui.js', 'js/core/preview.js', 'js/core/main.js', 'js/modules/loginfx.js', 'js/modules/masters.js', 'js/modules/inventory.js', 'js/modules/sales.js', 'js/modules/purchases.js', 'js/modules/production.js', 'js/modules/payroll.js', 'js/modules/calendar.js', 'js/modules/banking.js', 'js/modules/chequedesk.js', 'js/modules/fixedcosts.js', 'js/modules/fixedpay.js', 'js/modules/accounting.js', 'js/modules/opening.js', 'js/modules/openingx.js', 'js/modules/reports.js', 'js/modules/reports2.js', 'js/modules/dashboard.js', 'js/modules/system.js', 'js/modules/extras.js', 'js/modules/rates.js', 'js/modules/process.js', 'js/modules/workspace.js', 'js/modules/guide.js', 'js/modules/assistant.js', 'js/modules/mobileapp.js', 'js/modules/sheets.js', 'js/modules/productivity.js', 'js/modules/finder.js', 'js/modules/jobfile.js', 'js/modules/pictures.js', 'js/modules/company.js', 'js/modules/jobplan.js', 'js/modules/assets.js', 'js/modules/jobarts.js', 'js/modules/misc.js', 'js/modules/assistant2.js', 'js/modules/prodstats.js', 'js/modules/labels2.js', 'js/modules/petty.js', 'js/modules/livecheck.js', 'js/modules/tender.js', 'js/modules/docflow.js', 'js/modules/codes.js', 'js/modules/share.js', 'js/modules/party360.js', 'js/modules/jobplus.js', 'js/modules/jobreports.js', 'js/modules/docview.js', 'js/modules/agent3.js', 'js/modules/rcenter.js', 'js/modules/usage.js', 'js/modules/nav.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))); self.clients.claim(); });
/* cache first (opens instantly, even on a slow line) and refresh the copy in the background.
   A new version (new V) is downloaded completely at install; the page then offers to reload. */
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true }).then(hit => {
    const net = fetch(e.request).then(r => { if (r && r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  })));
});
