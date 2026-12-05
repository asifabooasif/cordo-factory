/* ============================================================================
   START-UP: choose where data lives, sign in, open a factory.
   Cloud mode  = Firebase (Google sign-in, every device sees the same books,
                 works offline and syncs later).
   Local mode  = this computer only (IndexedDB), for trying the system.
   ============================================================================ */
(F => {
  const FIREBASE = {
    apiKey: 'AIzaSyCemkHwGDXgINLKSZAGebuXufJV1Vgc6NI', authDomain: 'factory-manager-1b5fa.firebaseapp.com', projectId: 'factory-manager-1b5fa',
    storageBucket: 'factory-manager-1b5fa.firebasestorage.app', messagingSenderId: '869478675654', appId: '1:869478675654:web:a2ff3d1b2c1e215b5893c7'
  };
  F.OWNER = 'asifabooasif@gmail.com';
  F.user = ''; F.role = 'viewer'; F.profile = null; F.fid = ''; F.factory = null; F.mode = localStorage.getItem('ferp_mode') || '';
  F.isOwner = () => F.role === 'owner' && (F.mode === 'local' || (F.profile && F.profile.role === 'owner'));
  F.canEdit = () => F.role === 'owner' || F.role === 'accountant';

  F.syncState = (t, lv) => { const e = F.$('sync'); if (e) { e.textContent = t; e.className = 'sync ' + (lv || ''); } };
  const gate = (html, lamp) => { const g = F.$('gate'); if (lamp && F.loginFx) { g.innerHTML = F.loginFx.wrap(`<div class="gc">${html}</div>`); g.hidden = false; F.loginFx.bind(g); } else { g.innerHTML = `<div class="gc">${html}</div>`; g.hidden = false; } };
  const ungate = () => { F.$('gate').hidden = true; };
  const load = u => new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = () => rej(new Error('Cannot load ' + u)); document.head.appendChild(s); });

  F.act.useCloud = () => { localStorage.setItem('ferp_mode', 'cloud'); location.reload(); };
  F.act.useLocal = () => { localStorage.setItem('ferp_mode', 'local'); location.reload(); };
  F.act.switchMode = () => { if (F.ask('Change where the data is kept? (Nothing is deleted.)')) { localStorage.removeItem('ferp_mode'); location.reload(); } };
  F.act.signIn = async () => { try { await firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider()); } catch (e) { F.$('gerr') && (F.$('gerr').textContent = e.message); } };
  F.act.signOut = async () => { if (F.mode === 'cloud') await firebase.auth().signOut(); location.reload(); };

  async function boot() {
    const t = localStorage.getItem('ferp_theme'); if (t) document.documentElement.dataset.theme = t;
    if (!F.mode) return gate(`<div class="logo">🏭</div><h2>Lanka Factory ERP</h2><p class="muted">Where should this system keep its books?</p>
      <button class="btn p big" data-act="useCloud">☁️ Cloud — sign in with Google</button><p class="muted sm">Same data on every PC and phone. Works offline and syncs.</p>
      <button class="btn big" data-act="useLocal">💻 This computer only</button><p class="muted sm">For trying the system. Data stays in this browser.</p>`);
    if (F.mode === 'local') { await F.db.init('local'); F.user = 'Local user'; F.role = 'owner'; return afterAuth(); }
    gate('<div class="logo">🏭</div><div class="spin"></div><p>Starting…</p>');
    try { for (const n of ['app', 'auth', 'firestore']) await load('https://www.gstatic.com/firebasejs/10.12.2/firebase-' + n + '-compat.js'); }
    catch (e) { return gate(`<h2>Offline</h2><p>Cannot reach Firebase. Check the internet connection and reload.</p><button class="btn" data-act="switchMode">Use this computer only</button>`); }
    firebase.initializeApp(FIREBASE);
    await F.db.init('cloud');
    firebase.auth().onAuthStateChanged(async u => {
      if (!u) return gate(`<div class="lx-eyebrow">LANKA FACTORY ERP</div><h2>Sign in</h2><p class="lx-sub">Use your Google account. Only people added by the owner can enter.</p><button class="btn p big gbig" data-act="signIn">Continue with Google</button><p id="gerr" class="bad sm gerr"></p><button class="btn sm" data-act="switchMode">Change data location</button><div class="lx-hint">💡 Click the lamp</div>`, true);
      F.user = u.email.toLowerCase();
      const ref = firebase.firestore().collection('users').doc(F.user);
      let p = (await ref.get().catch(() => null));
      p = p && p.exists ? p.data() : null;
      if (!p && F.user === F.OWNER) { p = { email: F.user, name: u.displayName || '', role: 'owner', active: true, access: {} }; await ref.set(p).catch(() => { }); }
      if (!p || !p.active) return gate(`<h2>No access</h2><p><b>${F.esc(F.user)}</b> is not on the user list. Ask the owner to add you.</p><button class="btn" data-act="signOut">Sign out</button>`);
      F.profile = p; ref.set({ lastLogin: new Date().toISOString(), name: p.name || u.displayName || '' }, { merge: true }).catch(() => { });
      afterAuth();
    });
  }

  async function afterAuth() {
    let facs = F.mode === 'cloud' && !(F.profile.role === 'owner') ? await F.db.be.factoriesFor(Object.keys(F.profile.access || {})) : await F.db.factories();
    F.facs = facs.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    F.$('uname').textContent = F.mode === 'local' ? 'This computer' : F.user;
    if (!facs.length) {
      if (!(F.mode === 'local' || F.profile.role === 'owner')) return gate('<h2>No factory</h2><p>You have not been given access to a factory yet.</p><button class="btn" data-act="signOut">Sign out</button>');
      return gate(`<div class="logo">🏭</div><h2>Create your factory</h2>${F.fld('Factory name', F.inp('nf_name', '', { ph: 'Lanka Slipper Works' }))}${F.fld('Short code', F.inp('nf_code', '', { ph: 'LSW' }))}<button class="btn p big" data-act="newFactory">Create</button><p class="muted sm">Have data in the old system? After creating, open System → Data, Backup & Migration.</p>`);
    }
    const last = localStorage.getItem('ferp_fid');
    await F.openFactory((facs.find(f => f.id === last) || facs[0]).id);
  }

  F.act.newFactory = async () => {
    const name = F.val('nf_name'), code = F.val('nf_code').toUpperCase();
    if (!name || !code) return F.toast('Enter name and code', 'err');
    const f = { id: code.toLowerCase().replace(/[^a-z0-9]/g, '') + '-' + F.uid().slice(-5), name, code, createdAt: new Date().toISOString(), createdBy: F.user };
    await F.db.saveFactory(f); F.facs = (F.facs || []).concat(f);
    F.close(); await F.openFactory(f.id);
  };
  F.act.addFactory = () => F.modal('New factory', F.fld('Factory name', F.inp('nf_name', '')) + F.fld('Short code', F.inp('nf_code', '')) + '<p class="muted sm">Each factory has completely separate books.</p>', '<button class="btn" data-act="close">Cancel</button><button class="btn p" data-act="newFactory">Create</button>');

  F.openFactory = async fid => {
    gate('<div class="logo">🏭</div><div class="spin"></div><p>Opening books…</p>');
    F.fid = fid; F.factory = F.facs.find(f => f.id === fid);
    F.role = F.mode === 'local' || F.profile.role === 'owner' ? 'owner' : ((F.profile.access || {})[fid] || 'viewer');
    localStorage.setItem('ferp_fid', fid);
    await F.db.open(fid);
    /* first open: chart of accounts + settings */
    if (!F.rows('acc_accounts').length && F.canEdit()) await F.db.commit(F.seedAccounts().map(a => ({ col: 'acc_accounts', rec: a })).concat([{ col: 'sys_settings', rec: { id: 'main', company: F.factory.name } }]));
    else if (F.canEdit()) { const miss = F.seedAccounts().filter(a => !F.acct(a.code)); if (miss.length) await F.db.commit(miss.map(a => ({ col: 'acc_accounts', rec: a }))); }
    F.$('fsel').innerHTML = F.facs.map(f => `<option value="${f.id}" ${f.id === fid ? 'selected' : ''}>${F.esc(f.name)}</option>`).join('');
    F.$('fsel').hidden = F.facs.length < 2;
    F.$('urole').textContent = { owner: 'Owner', accountant: 'Accountant', viewer: 'View only' }[F.role];
    document.body.classList.toggle('ro', !F.canEdit());
    F.syncState(F.mode === 'cloud' ? 'Cloud · live' : 'This computer', 'ok');
    ungate(); F.render();
  };
  document.addEventListener('change', e => { if (e.target.id === 'fsel') F.openFactory(e.target.value); });
  addEventListener('online', () => F.syncState('Cloud · live', 'ok')); addEventListener('offline', () => F.syncState('Offline — saving on this device', 'warn'));

  F.boot = boot;
})(window.F);
