# Lanka Factory ERP — v2 (complete redesign)

A clean rebuild of the factory accounting & production system. One posting engine, one menu without duplicates, and an organized Firestore layout. Your existing items, BOMs, colour packs, customers, suppliers, employees and piece rates can be copied in from the old system.

## 1. What changed and why

| Old problem | v2 answer |
|---|---|
| ~80 screens, many doing the same thing (3 stock-take screens, 2 opening screens, 4 payroll screens, 7+ report areas, 8 AI/guardian agents) | 45 screens in 10 drop-down groups. Every feature has exactly one home (see `docs/MERGE-MAP.md`). |
| "Post first, save the record later, repair afterwards" — a failure could leave the ledger and the documents apart | Every action builds **one transaction** (journal + stock moves + document + numbers + audit) and saves it in **one IndexedDB transaction / one Firestore batch**. All or nothing. |
| Customer / supplier / employee ledgers could drift from 1200 / 2000 / 1250 | Every line on a control account **must** carry its customer / supplier / employee / job. Sub-ledgers are just filtered views of the ledger, so they cannot disagree. |
| Opening stock could be entered on the item screen, the setup wizard and the opening screen | One **Opening Balances** screen, six sections, each re-postable. |
| Job-cost allocation patched on top with a separate "absorption sync" | Allocation is part of the same save as the cost (Dr 1310 job / Cr 5291). Allocations must total exactly 100%. Cancelling the cost cancels its allocation. |
| Firestore: every record of every type as a JSON string inside one `data` collection | `factories/{fid}/{module_collection}/{id}` with real fields (see section 4). |

## 2. Run it

- **Try it:** open `index.html` through any web server (GitHub Pages, or `python -m http.server`) → choose **This computer only**.
- **Live (cloud):** choose **Cloud — sign in with Google**. It uses the Firebase project **`cordo-factory`** (fresh database). Set it up once as described in `firebase/FIRESTORE-STRUCTURE.md` (Google sign-in, authorised domain, create Firestore in asia-south1, publish `firebase/firestore.rules`).
- Deploy to GitHub Pages exactly like before: upload everything in this folder to the repository root.

## 3. First day (recommended order)

1. **System → Data, Backup & Migration → Bring data from the old system** (upload the old backup JSON, or "From old cloud factory…" which signs in to the OLD project factory-manager-1b5fa read-only). Copies items + BOM + photos + colour packs + barcodes, customers & suppliers, employees, operations & piece rates. Old ids are kept, so BOM links stay correct.
2. **System → Settings**: company details, financial year month, EPF/ETF, VAT.
3. **Accounting → Chart of Accounts**: add your extra bank accounts / cash boxes.
4. **Accounting → Opening Balances**: set the opening date, then post each section — cash & bank, customers (per invoice for ageing), suppliers, stock ("Fill from old system" pre-fills quantities), staff advances & loans, cheques in hand. Existing machines and bank loans go in **Fixed Assets** / **Bank Loans** with the "existing (opening)" option. Finally **Move 3200 to Owner capital**.
5. Check **Home → Books Check**: everything should be ✅.

Old transactions are deliberately *not* copied: the old books had known posting problems, so v2 starts clean from the opening date. The old data stays untouched in `erp_factories/…` (read-only) for reference.

## 4. Firestore structure

```
users/{email}                          role (owner/staff), access {factoryId: accountant|viewer}, active
factories/{fid}                        name, code
factories/{fid}/sys_settings/main      company, FY, VAT, EPF, lock date …   (also /opening, /legacy)
factories/{fid}/sys_counters/{prefix}  document numbering (INV, BILL, JOB, JV …)
factories/{fid}/sys_audit/{id}         who did what
factories/{fid}/mst_items | mst_variants | mst_parties | mst_employees | mst_operations
factories/{fid}/acc_accounts | acc_journal | acc_assets | acc_loans | acc_recurring
factories/{fid}/inv_moves | inv_adjust
factories/{fid}/sal_quotes | sal_deliveries | sal_invoices | sal_receipts | sal_returns
factories/{fid}/pur_orders | pur_grns | pur_bills | pur_payments | pur_returns
factories/{fid}/prd_jobs | prd_issues | prd_logs | prd_releases | prd_alloc | prd_qc
factories/{fid}/pay_attendance | pay_runs | pay_advances | pay_loans
factories/{fid}/bnk_vouchers | bnk_cheques | bnk_recons
```
Prefixes group the collections by module in the Firebase console. Money is stored in **cents** (integers).

## 5. Accounting rules (summary)

- Perpetual inventory, moving weighted-average cost. Stock = ledger 1300 / 1320 at all times.
- Delivery note: Dr 5400 COGS / Cr 1320. Invoice: Dr 1200 / Cr 4000, Dr 4010 discount, Cr 2500 VAT. Direct invoice does both.
- GRN: Dr 1300 / Cr 2050 GRNI. Bill from GRN clears 2050; price difference goes to stock (or 5310 if already used).
- Cheques received → 1110 until cleared; issued → 2150 until presented. Bounce restores the customer / supplier balance and re-opens the invoices.
- Job: issue Dr 1310 / Cr 1300; piece work Dr 5110 / Cr 2210 and charged to the job; allocations Dr 1310 / Cr 5291; release Dr 1320 / Cr 1310 at provisional cost; completion puts the remaining WIP on stock still on hand and the sold share on 5390.
- Payroll: one run for daily, monthly and piece staff; EPF 8/12 + ETF 3; advance and staff-loan recovery capped at the balance; net to 2200 per employee; pay from cash/bank.
- Nothing is edited or deleted once posted: cancelling posts the exact opposite entry on the same date (blocked inside a locked period).
- Printed documents never show cost or profit %.

## 6. Tests

`tests/` contains the browser test used to build this version (Playwright + Chrome). It runs a full month: opening balances → PO/GRN/bill → cheque payment → job with BOM issue → piece work → attendance → payroll with job allocation → expenses tagged to jobs → releases → delivery → invoice with profit % → cheque bounce → receipts → job completion true-up → returns → stock take → assets, loans, recurring, year lock, migration. After every step the trial balance, balance sheet, stock-vs-ledger and sub-ledger checks must pass.

```
pip install playwright && python tests/run.py tests/scen6.js
```

## 7. Everything in the system (v2.1)

**Home** Dashboard · Today (daily workflow) · Books Check · 🔔 Notification center · ✦ Factory assistant (Alt+A) · Ctrl+K search
**Sales** Quotations → Delivery notes → Invoices (profit % on cost, customer price lists, VAT, credit limit) → Receipts (cash/bank/cheque/advance) → Returns & credit notes · Customers (statements, CSV import, advance refunds)
**Purchases** Purchase orders → GRN → Bills (stock + expense lines, job tagging) → Payments (cash/bank, own cheque, **endorse customer cheques**, advance) → Returns · Suppliers
**Inventory** Items & BOM (per pair, wastage %, miscellaneous stock items, photos, colour packs, EAN-13, copy BOM, CSV import) · Stock & stock card · Adjustments & stock take · Material planning · Article labels (24 per A4)
**Production** Jobs (BOM review, issue/return, daily progress per operation, release with labels, completion true-up, re-open, cost sheet) · Daily production (piece work) · Job cost allocation · Operations & piece rates + finished-goods rules · Quality control
**Payroll** Employees · Attendance · Working days calendar (Sri Lanka holidays, weekly pattern) · Payroll runs (daily/monthly/piece, OT, bonus, EPF/ETF, advance & loan recovery, pay slips, partial payment) · Advances & staff loans · EPF/ETF remittance
**Cash & Bank** Vouchers & expenses · Cash & bank books · Cheques (clear, bounce with charges, endorsed-cheque returns) · Bank reconciliation · Recurring expenses
**Accounting** Ledgers (accounts, customers, suppliers, employees, jobs) · Journal · Chart of accounts · Opening balances · Fixed assets · Bank loans · Budgets · Period close, lock & year-end
**Reports (38)** Financial statements, classic books (daily transaction, cash, bank, receipts & payments, sales, purchase, expense), management (period summary, P&L comparison, ratios, expense & purchase analysis, VAT, 12-week cash forecast, budget vs actual), parties (ageing, registers, sales & profit, cheque register), production (stock movement, jobs & WIP, cost per pair, allocations, daily production, material usage & cover, BOM variance, quality), payroll (summary, employee statement, attendance)
**System** Setup wizard · Settings (+ logo, colour, bank details, terms, amount in words on documents) · Users & access · Data, backup, restore, reset, migration, **Google Sheets copy** · Audit trail · User guide · Personal settings (text size, density, start screen, theme) · Lamp sign-in

## 8. Working fast (for daily users)
- **Tabs**: every screen you open becomes a tab under the top bar. Press **☆** on any screen to pin it as a ★ favourite tab (Dashboard, Today, Invoices, Vouchers, Cheque Desk are pinned by default). Alt+1…9 opens a tab, Alt+← / → moves between tabs, Alt+W closes one.
- **＋ New** (Alt+N) or **N then a letter**: N I invoice, N R receipt, N B bill, N P supplier payment, N E expense, N J job, N L daily production, N D delivery, N Q quotation, N M journal…
- **G then a letter** goes to a screen: G D dashboard, G S invoices, G C cheque desk, G L ledgers, G J jobs, G Y payroll, G O reports… Press **?** for the full list.
- **Ctrl+K** search everything (empty box shows favourite tabs, favourite ledgers and recent screens). **Ctrl+Enter** saves the open window. **/** jumps to the filter box. In date boxes **T** = today, **+ / −** = next / previous day.
- **All ledgers**: Accounting → Ledgers opens a directory of every account, customer, supplier, employee and job with live Dr/Cr balances, search, group chips, "only with a balance", ★ favourite ledgers, previous / next ledger and search inside a ledger.
- **Copy** buttons on invoices and vouchers to repeat a document.
- **Cheque Desk**: dashboard (in hand, deposited, not presented, past date, next 7 days in/out, bounces, ledger check), 30-day cheque calendar, received / issued lists with status chips, search and date range, **batch deposit with printed deposit slip**, **batch clearing**, bounce (pending, deposited, cleared or endorsed), **re-present** a returned cheque, customer bounce-risk flags, full **history** per cheque, **cheque books** with a leaf register (next leaf filled in automatically, spoiled leaves), and **cheque printing** with millimetre calibration and A/C-payee crossing.

## 9. Accuracy features
- **Check before posting** on every transaction: documents, journal lines, balances before → after, stock and moving-average cost before → after, warnings. Back to edit keeps the form.
- **Inventory categories** exactly like the old system: Finished goods (↳ Flat, PU …), Raw Material, Accessory, Packing, Miscellaneous (↳ Thread, Glue …) as chips on Items and Stock, with value per category.
- **Production processes**: operations linked to each category in order with piece rates; each article inherits its category process and can add extra works, pay different rates or skip a work; dated changes with history; labour + material cost per pair per article.
- **Daily production → finished goods automatically**: only the article's own operations can be entered; when a pair has completed its whole process it goes into stock (whole packs, at the job's cost per pair) after a summary of process progress, wages by category and packs / pairs / value going in.

## 10. Apps
- `windows/` — Windows desktop app (Electron) that opens your hosted address, with tray and pop-ups. `.github/windows.yml` builds the installer.
- `capacitor.config.js`, `scripts/`, `.github/android.yml`, `docs/ANDROID.md` — Android app (Capacitor) with native Google sign-in, notifications and push (`functions/index.js`, path `factories/{fid}/sys_notify`).
- Both wrap the same web app; set APP_URL to your GitHub Pages address.
