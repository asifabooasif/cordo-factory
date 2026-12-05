window.confirm = () => true; window.prompt = () => window.__prompt || '';
window.T = {
  set(id, v) { const e = F.$(id); if (!e) throw new Error('no field ' + id); if (e.type === 'checkbox') e.checked = !!v; else e.value = v; },
  combo(id, v) { const e = F.$(id); if (!e) throw new Error('no combo ' + id); e.dataset.value = v; const it = (F._cb[id].items || []).find(x => String(x.v) === String(v)); e.value = it ? it.l : v; },
  async act(name, id) { const r = F.act[name](id); if (r && r.then) { const x = await r; await new Promise(z => setTimeout(z, 60)); return x; } await new Promise(z => setTimeout(z, 250)); return r; },
  item: code => F.rows('mst_items').find(i => i.code === code),
  var: (code, color) => { const i = T.item(code); return F.rows('mst_variants').find(v => v.item === i.id && v.color === color); },
  party: n => F.rows('mst_parties').find(p => p.name === n),
  emp: n => F.rows('mst_employees').find(p => p.name === n),
  errs: [],
  toastLog: []
};
const _t = F.toast; F.toast = (m, t) => { T.toastLog.push((t || '') + ': ' + m); if (t === 'err') T.errs.push(m); _t(m, t); };
window.open = () => ({ document: { write() { }, close() { } } });
F.S._noPreview = true;
