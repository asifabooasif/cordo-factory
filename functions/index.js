/* Optional push to phones (Android app) when an important activity or an owner message is saved.
   v2 path: factories/{fid}/sys_notify/{id}. Deploy: firebase deploy --only functions (Blaze plan; light use is free). */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const admin = require('firebase-admin');
admin.initializeApp();
const PUSH = ['msg', 'cheque', 'pay', 'prod'];
exports.broadcast = onDocumentCreated('factories/{fid}/sys_notify/{id}', async e => {
  const d = e.data.data();
  if (!PUSH.includes(d.kind) && d.level !== 'warn') return;
  await admin.messaging().send({
    topic: 'f_' + e.params.fid,
    notification: { title: d.title || 'Lanka Factory ERP', body: d.body || '' },
    data: { nid: e.params.id, route: d.route || '', factoryId: e.params.fid },
    android: { priority: 'high', notification: { channelId: d.level === 'warn' ? 'alerts' : 'team', sound: 'default' } }
  });
});
