// Google Sheets copy for Lanka Factory ERP v2 (read-only mirror for viewing / pivot tables).
// 1. Open a Google Sheet → Extensions → Apps Script → paste this file → change SECRET.
// 2. Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone) → copy the /exec URL.
// 3. In the ERP: System → Data, Backup & Migration → Google Sheets copy → paste URL + secret → Save → Send everything.
var SECRET = 'CHANGE_THIS_SECRET';
var MONEY = /^(price|cost|buyPrice|total|net|gross|disc|vat|amount|value|creditLimit|rate|basic|piece|ot|bonus|epfEmp|epfCo|etf|adv|loan|other|paid|allowance)$/;
function out(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet(e){ return out({ status: e.parameter.key === SECRET ? 'ok' : 'denied' }); }
function doPost(e){
  try{
    var d = JSON.parse(e.postData.contents);
    if (d.key !== SECRET) return out({ status: 'denied' });
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(d.sheet);
    var keys = {}; d.records.forEach(function(r){ Object.keys(r).forEach(function(k){ if (k !== 'photo' && k !== 'logo') keys[k] = 1; }); });
    if (!sh){ sh = ss.insertSheet(d.sheet); }
    var head = sh.getLastRow() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
    Object.keys(keys).forEach(function(k){ if (head.indexOf(k) < 0) head.push(k); });
    var idIx = head.indexOf('id'); if (idIx < 0){ head.unshift('id'); idIx = 0; }
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#1f1147').setFontColor('#ffffff'); sh.setFrozenRows(1);
    var ids = sh.getLastRow() > 1 ? sh.getRange(2, idIx + 1, sh.getLastRow() - 1, 1).getValues().map(function(r){ return r[0]; }) : [];
    d.records.forEach(function(r){
      var row = head.map(function(h){ var v = r[h]; if (v === undefined || v === null) return ''; if (MONEY.test(h) && typeof v === 'number') return v / 100; if (typeof v === 'object') return JSON.stringify(v).slice(0, 45000); return v; });
      var i = ids.indexOf(r.id);
      if (r._deleted){ if (i >= 0){ sh.deleteRow(i + 2); ids.splice(i, 1); } return; }
      if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]); else { sh.appendRow(row); ids.push(r.id); }
    });
    return out({ status: 'success' });
  } catch (err){ return out({ status: 'error', message: String(err) }); }
}
