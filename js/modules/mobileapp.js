/* ============================================================================
   ANDROID / WINDOWS APP BRIDGE (restores js/native.js for v2).
   Inside the Android app (Capacitor): native Google sign-in, local
   notifications for new activity, push topic per factory, back button.
   Inside the Windows app (Electron, windows/preload.js): taskbar badge.
   In a normal browser this file does nothing.
   ============================================================================ */
(F => {
  const C = window.Capacitor, native = !!(C && C.isNativePlatform && C.isNativePlatform()), P = n => (C && C.Plugins && C.Plugins[n]) || null, W = window.erpWin || null;
  F.native = { is: native, win: !!W };
  if (native && P('FirebaseAuthentication')) F.act.signIn = async () => { try { const r = await P('FirebaseAuthentication').signInWithGoogle(), tok = r && r.credential && r.credential.idToken; if (!tok) throw new Error('No sign-in token'); await firebase.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(tok)); } catch (e) { if (!/cancel/i.test(e.message || '')) F.toast('Sign-in failed: ' + e.message, 'err'); } };
  if (native && P('App')) P('App').addListener('backButton', () => { if (F.$('mw').classList.contains('o')) F.close(); else history.back(); });
  let lastTopic = '';
  const subscribe = async () => { const m = P('FirebaseMessaging'); if (!m || !F.fid || lastTopic === F.fid) return; try { await m.requestPermissions(); if (lastTopic) await m.unsubscribeFromTopic({ topic: 'f_' + lastTopic }); await m.subscribeToTopic({ topic: 'f_' + F.fid }); lastTopic = F.fid; } catch (e) { console.warn('push', e); } };
  let seen = '';
  F.hooks.afterCommit.push(() => { if (W && W.badge) { try { W.badge((F.alerts ? F.alerts().length : 0)); } catch (e) { } } });
  const tick = async () => {
    if (!F.fid) return;
    if (native) subscribe();
    const n = P('LocalNotifications'); if (!native || !n) return;
    const fresh = F.rows('sys_notify').filter(x => x.at > seen && x.by !== F.user).sort((a, b) => a.at.localeCompare(b.at));
    if (!seen) { seen = (fresh.pop() || { at: new Date().toISOString() }).at; return; }
    if (!fresh.length) return; seen = fresh[fresh.length - 1].at;
    try { await n.schedule({ notifications: fresh.slice(-3).map((x, i) => ({ id: Date.now() % 100000 + i, title: x.title, body: x.body || '', extra: { route: x.route } })) }); } catch (e) { }
  };
  if (native) setInterval(tick, 15000);
})(window.F);
