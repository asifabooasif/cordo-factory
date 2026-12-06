/* ============================================================================
   START-UP: choose where data lives, sign in, open a factory.
   Cloud mode  = Firebase (Google sign-in, every device sees the same books,
                 works offline and syncs later).
   Local mode  = this computer only (IndexedDB), for trying the system.
   ============================================================================ */
(F => {
  /* Firebase project: cordo-factory (fresh database, organised layout — see firebase/FIRESTORE-STRUCTURE.md) */
  const FIREBASE = {
    apiKey: 'AIzaSyCGn7sw9DtSG3tM5O6ohK29FXllQhKgD3M', authDomain: 'cordo-factory.firebaseapp.com', projectId: 'cordo-factory',
    storageBucket: 'cordo-factory.firebasestorage.app', messagingSenderId: '292596157526', appId: '1:292596157526:web:62efd4a23c99f92205bff7', measurementId: 'G-XNSPBR6MTY',
    appCheckKey: ''   /* reCAPTCHA v3 site key for App Check — see Security Center → App Check */
  };
  /* the OLD project — only read, only when you bring the old system's data across (Data → From old cloud factory) */
  F.OLD_FIREBASE = {
    apiKey: 'AIzaSyCemkHwGDXgINLKSZAGebuXufJV1Vgc6NI', authDomain: 'factory-manager-1b5fa.firebaseapp.com', projectId: 'factory-manager-1b5fa',
    storageBucket: 'factory-manager-1b5fa.firebasestorage.app', messagingSenderId: '869478675654', appId: '1:869478675654:web:a2ff3d1b2c1e215b5893c7'
  };
  F.OWNER = 'asifabooasif@gmail.com';
  F.user = ''; F.role = 'viewer'; F.profile = null; F.fid = ''; F.factory = null; F.mode = localStorage.getItem('ferp_mode') || '';
  F.isOwner = () => F.role === 'owner' && (F.mode === 'local' || (F.profile && F.profile.role === 'owner'));
  F.canEdit = () => ['owner', 'accountant', 'sales', 'store', 'production', 'payroll'].includes(F.role);

  F.syncState = (t, lv) => { const e = F.$('sync'); if (e) { e.textContent = t; e.className = 'sync ' + (lv || ''); } };
  const gate = (html, lamp) => { const g = F.$('gate'); if (lamp && F.loginFx) { g.innerHTML = F.loginFx.wrap(`<div class="gc">${html}</div>`); g.hidden = false; F.loginFx.bind(g); } else { g.innerHTML = `<div class="gc">${html}</div>`; g.hidden = false; } };
  const ungate = () => { F.$('gate').hidden = true; };

  /* ---------------- Firebase connection check (shown on the start screens) ---------------- */
  const RULES_HELP = `<div class="note w sm" style="text-align:left;margin-top:10px"><b>Firebase is refusing this system — the project is not set up yet.</b><br>In <b>console.firebase.google.com</b> → project <b>${FIREBASE.projectId}</b>:<br>1. <b>Firestore Database</b> → <b>Create database</b> (production mode, location asia-south1) — if not done yet.<br>2. <b>Firestore → Rules</b>: delete everything, paste the whole file <b>firebase/firestore.rules</b> from the zip, press <b>Publish</b>.<br>3. Wait 1 minute and reload this page.<br><small>Full steps: firebase/FIRESTORE-STRUCTURE.md</small></div>`;
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms))]);
  const denied = e => e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
  F.cloudCheck = async () => {
    const out = [], add = (t, ok, d) => out.push({ t, ok, d });
    add('Firebase project', !!window.firebase, FIREBASE.projectId + (window.firebase ? ' · connected' : ' · not loaded'));
    const u = window.firebase && firebase.auth().currentUser;
    add('Signed in', !!u, u ? u.email + (u.emailVerified ? '' : ' (email not verified)') : 'not signed in');
    add('Internet', navigator.onLine, navigator.onLine ? 'online' : 'offline');
    if (u) {
      const db = firebase.firestore(), me = u.email.toLowerCase();
      try { const d = await withTimeout(db.collection('users').doc(me).get({ source: 'server' }), 12000); add('Read your user record', true, d.exists ? 'found · role ' + (d.data().role || '?') : 'not created yet'); }
      catch (e) { add('Read your user record', false, denied(e) ? 'refused by security rules' : e.code === 'timeout' ? 'no answer from the server (slow internet)' : e.message); }
      try { const q = await withTimeout(db.collection('factories').get({ source: 'server' }), 12000); add('Read companies', true, q.size + ' compan' + (q.size === 1 ? 'y' : 'ies') + ' in the cloud'); }
      catch (e) { add('Read companies', false, denied(e) ? 'refused by security rules' : e.code === 'timeout' ? 'no answer from the server' : e.message); }
      try { await withTimeout(db.collection('users').doc(me).set({ lastLogin: new Date().toISOString() }, { merge: true }), 12000); add('Save test', true, 'saving works'); }
      catch (e) { add('Save test', false, denied(e) ? 'refused by security rules' : e.code === 'timeout' ? 'no answer from the server' : e.message); }
    }
    return out;
  };
  F.act.cloudCheck = async () => {
    const box = F.$('ccheck'); if (box) box.innerHTML = '<div class="spin"></div><p class="sm muted">Checking the Firebase connection…</p>';
    const r = await F.cloudCheck(), rules = r.some(x => !x.ok && /security rules/.test(x.d));
    const h = `<table class="sm" style="width:100%;text-align:left;margin-top:8px">${r.map(x => `<tr><td>${x.ok ? '✅' : '❌'}</td><td><b>${F.esc(x.t)}</b></td><td>${F.esc(x.d)}</td></tr>`).join('')}</table>${rules ? RULES_HELP : r.every(x => x.ok) ? '<p class="good sm">✓ Firebase is linked and working.</p>' : ''}`;
    if (box) box.innerHTML = h; return r;
  };
  const cloudLine = () => F.mode !== 'cloud' ? '' : `<div class="sm muted" style="margin-top:12px;text-align:left">☁️ Firebase <b>${FIREBASE.projectId}</b> · ${F.esc(F.user || '')} <button class="btn sm" data-act="cloudCheck">Check connection</button><div id="ccheck"></div></div>`;
  F.cloudLine = cloudLine;
  /* click the sync status (top bar) to check the Firebase link at any time */
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#sync') && F.mode === 'cloud') { F.modal('Firebase connection', `<p class="sm">Project <b>${FIREBASE.projectId}</b> · signed in as <b>${F.esc(F.user)}</b></p><div id="ccheck"></div>`, '<button class="btn" data-act="close">Close</button><button class="btn p" data-act="cloudCheck">Check again</button>'); F.act.cloudCheck(); } });
  const load = u => new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = () => rej(new Error('Cannot load ' + u)); document.head.appendChild(s); });

  F.act.useCloud = () => { localStorage.setItem('ferp_mode', 'cloud'); location.reload(); };
  F.act.useLocal = () => { localStorage.setItem('ferp_mode', 'local'); location.reload(); };
  F.act.switchMode = () => { if (F.ask('Change where the data is kept? (Nothing is deleted.)')) { localStorage.removeItem('ferp_mode'); location.reload(); } };
  F.act.signIn = async () => { try { await firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider()); } catch (e) { F.$('gerr') && (F.$('gerr').textContent = e.message); } };
  F.act.signOut = async () => { if (F.mode === 'cloud') await firebase.auth().signOut(); location.reload(); };

  async function boot() {
    const t = localStorage.getItem('ferp_theme'); if (t) document.documentElement.dataset.theme = t;
    if (!F.mode) return gate(`<div class="logo cordo-mark big"></div><h2 class="cordo-name">CORDO</h2><p class="muted sm cordo-sub">Factory ERP — accounting, production & payroll</p><p class="muted">Where should this system keep its books?</p>
      <button class="btn p big" data-act="useCloud">☁️ Cloud — sign in with Google</button><p class="muted sm">Same data on every PC and phone. Works offline and syncs.</p>
      <button class="btn big" data-act="useLocal">💻 This computer only</button><p class="muted sm">For trying the system. Data stays in this browser.</p>`);
    if (F.mode === 'local') { await F.db.init('local'); F.user = 'Local user'; F.role = 'owner'; return afterAuth(); }
    const T0 = Date.now(), step = m => { const e = F.$('bootmsg'); if (e) e.textContent = m; };
    gate('<div class="logo cordo-mark big"></div><div class="spin"></div><p id="bootmsg">Connecting to the cloud…</p><p class="muted sm" id="bootslow" hidden>Slow internet — still connecting. Your last data opens from this computer as soon as the connection answers.</p>');
    const slow = setTimeout(() => { const e = F.$('bootslow'); if (e) e.hidden = false; }, 6000);
    /* app first, then auth + firestore together (was one after another) */
    const SDK = n => 'https://www.gstatic.com/firebasejs/10.12.2/firebase-' + n + '-compat.js';
    try { await load(SDK('app')); await Promise.all([load(SDK('auth')), load(SDK('firestore'))].concat(FIREBASE.appCheckKey ? [load(SDK('app-check'))] : [])); }
    catch (e) { return gate(`<h2>Offline</h2><p>Cannot reach Firebase. Check the internet connection and reload.</p><button class="btn" data-act="switchMode">Use this computer only</button>`); }
    firebase.initializeApp(FIREBASE);
    /* App Check: only this app (not scripts using the keys) may use the database — see Security Center → App Check */
    if (FIREBASE.appCheckKey && firebase.appCheck) try { firebase.appCheck().activate(FIREBASE.appCheckKey, true); } catch (e) { console.warn('App Check', e); }
    step('Opening this computer\'s copy…');
    await F.db.init('cloud');
    step('Checking sign-in…');
    firebase.auth().onAuthStateChanged(async u => {
      clearTimeout(slow);
      if (!u) return gate(`<div class="lx-eyebrow">CORDO · FACTORY ERP</div><h2>Sign in</h2><p class="lx-sub">Use your Google account. Only people added by the owner can enter.</p><button class="btn p big gbig" data-act="signIn">Continue with Google</button><p id="gerr" class="bad sm gerr"></p><button class="btn sm" data-act="switchMode">Change data location</button><div class="lx-hint">💡 Click the lamp</div>`, true);
      F.user = u.email.toLowerCase();
      step('Loading your access…');
      const ref = firebase.firestore().collection('users').doc(F.user);
      /* cache first: a plain get() waits for the server (up to ~10 s on slow lines); the server copy refreshes in the background */
      let d = await ref.get({ source: 'cache' }).catch(() => null);
      if (!d || !d.exists) d = await ref.get().catch(() => null);
      else ref.get({ source: 'server' }).then(x => { if (x.exists) { F.profile = Object.assign(F.profile || {}, x.data()); } }).catch(() => { });
      let p = d && d.exists ? d.data() : null;
      if (!p && F.user === F.OWNER) { p = { email: F.user, name: u.displayName || '', role: 'owner', active: true, access: {} }; await ref.set(p).catch(() => { }); }
      if (!p || !p.active) return gate(`<h2>No access</h2><p><b>${F.esc(F.user)}</b> is not on the user list. Ask the owner to add you.</p><button class="btn" data-act="signOut">Sign out</button>`);
      F.profile = p; ref.set({ lastLogin: new Date().toISOString(), name: p.name || u.displayName || '' }, { merge: true }).catch(() => { });
      step('Opening the books…'); await afterAuth();
      console.info('cloud start', Date.now() - T0, 'ms');
    });
  }

  async function afterAuth() {
    let facs;
    try { facs = F.mode === 'cloud' && !(F.profile.role === 'owner') ? await F.db.be.factoriesFor(Object.keys(F.profile.access || {})) : await F.db.factories(); }
    catch (e) { return gate(`<div class="logo cordo-mark big"></div><h2>Cannot read the companies</h2><p class="bad sm">${F.esc(denied(e) ? 'Firebase refused: permission denied.' : e.message)}</p>${denied(e) ? RULES_HELP : ''}${cloudLine()}<button class="btn" data-act="signOut">Sign out</button> <button class="btn" data-act="switchMode">Change data location</button>`); }
    F.facs = facs.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    F.$('uname').textContent = F.mode === 'local' ? 'This computer' : F.user;
    if (!facs.length) {
      if (!(F.mode === 'local' || F.profile.role === 'owner')) return gate('<h2>No factory</h2><p>You have not been given access to a factory yet.</p><button class="btn" data-act="signOut">Sign out</button>');
      return gate(`<div class="logo cordo-mark big"></div><h2>Create your factory</h2>${F.fld('Factory name', F.inp('nf_name', '', { ph: 'Lanka Slipper Works' }))}${F.fld('Short code', F.inp('nf_code', '', { ph: 'LSW' }))}<button class="btn p big" data-act="newFactory">Create</button><p class="muted sm">Have data in the old system? After creating, open System → Data, Backup & Migration.</p><p id="nf_err" class="bad sm"></p>${cloudLine()}`);
    }
    const last = localStorage.getItem('ferp_fid');
    await F.openFactory((facs.find(f => f.id === last) || facs[0]).id);
  }

  F.act.newFactory = async () => {
    const name = F.val('nf_name'), code = F.val('nf_code').toUpperCase();
    if (!name || !code) return F.toast('Enter name and code', 'err');
    const f = { id: code.toLowerCase().replace(/[^a-z0-9]/g, '') + '-' + F.uid().slice(-5), name, code, createdAt: new Date().toISOString(), createdBy: F.user };
    const btn = document.querySelector('[data-act=newFactory]'), err = F.$('nf_err'), say = m => { if (err) err.innerHTML = m; else F.toast(m.replace(/<[^>]+>/g, ''), 'err'); };
    if (btn) { btn.disabled = true; btn.textContent = 'Creating…'; }
    try {
      /* on a slow line Firestore keeps the write on this computer and sends it later: carry on after 8 s */
      await withTimeout(F.db.saveFactory(f), 8000).catch(e => { if (e.code !== 'timeout') throw e; F.toast('Slow internet — the company is saved on this computer and will reach the cloud when the line is better', 'warn'); });
      F.facs = (F.facs || []).concat(f);
      F.close(); await F.openFactory(f.id);
    } catch (e) {
      console.error(e);
      say(denied(e) ? 'Firebase refused to save (permission denied).' + RULES_HELP : 'Could not create: ' + F.esc(e.message || String(e)));
      if (btn) { btn.disabled = false; btn.textContent = 'Create'; }
    }
  };
  F.act.addFactory = () => F.modal('New factory', F.fld('Factory name', F.inp('nf_name', '')) + F.fld('Short code', F.inp('nf_code', '')) + '<p class="muted sm">Each factory has completely separate books.</p>', '<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="newFactory">Create</button>');

  F.openFactory = async fid => {
    gate('<div class="logo cordo-mark big"></div><div class="spin"></div><p>Opening books…</p>');
    F.fid = fid; F.factory = F.facs.find(f => f.id === fid);
    F.role = F.mode === 'local' || F.profile.role === 'owner' ? 'owner' : ((F.profile.access || {})[fid] || 'viewer');
    localStorage.setItem('ferp_fid', fid);
    await F.db.open(fid);
    /* first open: chart of accounts + settings */
    if (!F.rows('acc_accounts').length && ['owner', 'accountant'].includes(F.role)) await F.db.commit(F.seedAccounts().map(a => ({ col: 'acc_accounts', rec: a })).concat([{ col: 'sys_settings', rec: { id: 'main', company: F.factory.name } }]));
    else if (['owner', 'accountant'].includes(F.role)) { /* add newly introduced standard accounts — only after the server copy is in, never from a partial local copy */ const seedMissing = async () => { if (F.fid !== fid) return; const miss = F.seedAccounts().filter(a => !F.acct(a.code)); if (miss.length) await F.db.commit(miss.map(a => ({ col: 'acc_accounts', rec: a }))).catch(e => console.warn(e)); }; if (F.db.be.ready) F.db.be.ready.then(seedMissing); else await seedMissing(); }
    F.$('fsel').innerHTML = F.facs.map(f => `<option value="${f.id}" ${f.id === fid ? 'selected' : ''}>${F.esc(f.name)}</option>`).join('');
    F.$('fsel').hidden = F.facs.length < 2;
    F.$('urole').textContent = F.roleLabel ? F.roleLabel(F.role) : F.role;
    document.body.classList.toggle('ro', !F.canEdit());
    F.syncState(F.mode === 'cloud' ? '☁️ Firebase linked · live' : 'This computer', 'ok');
    ungate(); F.render();
  };
  document.addEventListener('change', e => { if (e.target.id === 'fsel') F.openFactory(e.target.value); });
  addEventListener('online', () => F.syncState('☁️ Firebase linked · live', 'ok')); addEventListener('offline', () => F.syncState('Offline — saving on this device', 'warn'));

  F.boot = boot;
})(window.F);
