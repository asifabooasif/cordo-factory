# Old screen → new home

| Old screens (v109) | New screen | Notes |
|---|---|---|
| Dashboard, Daily Workflow, Daily Briefing, Business Health | Home → Dashboard | KPIs, 6-month chart, "Needs attention", quick actions, open jobs |
| Health Check, Books Check, Accounting Guardian, Sentinel engine/UI/pro/brain, Loan Integrity Check, Job Cost Reconciliation | Home → Books Check | 16 plain rules that prove ledger = stock = sub-ledgers = registers |
| AI Assistant, Agent Ultra, Agent LLM, Agent tools, Guardian, Sentinel | ✦ Factory assistant (Alt+A) + Books Check | Answers from live books, explains rules, opens screens and forms |
| Notification Center, Sync & Devices | 🔔 Notification center + account menu | Activity, alerts, pop-ups, owner messages, push on Android |
| Daily Workflow, Daily Hub | Home → Today | |
| Setup Wizard | System → Setup Wizard | |
| Working Days | Payroll → Working Days | Used by payroll |
| Finished Goods Rules, Production Tracker | Production → Operations (rules) + Job → Daily progress | |
| Classic Books, Period Summary, Budget vs Actual, Cash Forecast | Report Center + Accounting → Budgets | |
| Print & Documents | System → Settings → Print & documents | |
| Profiles, My Profile, Account menu | Account button (top right) | |
| Google Sheets sync | System → Data → Google Sheets copy | |
| Quotations | Sales → Quotations | Profit % on cost; convert to job or invoice |
| Sales & Receivables (deliveries/invoices/receipts), Settlement | Sales → Delivery Notes / Sales Invoices / Customer Receipts | Receipts allocate to invoices oldest-first; remainder = advance |
| Returns | Sales → Sales Returns; Purchases → Purchase Returns | |
| Parties | Sales → Customers; Purchases → Suppliers | Statement print |
| Purchases & Payables, Purchase Orders | Purchases → Purchase Orders / GRN / Supplier Bills / Supplier Payments | Bill can mix stock + expense lines and tag them to jobs |
| Items, Misc. per Pair, BOM confirm, Finished Goods Rules | Inventory → Items & BOM | BOM per pair with wastage %; misc items are stock items in the BOM |
| Inventory, Material Ledger | Inventory → Stock & Stock Card | Stock value proved against 1300 / 1320 |
| Stock Take (×2), Stock count, adjustments | Inventory → Adjustments & Stock Take | |
| Material Planning | Inventory → Material Planning | |
| Article Labels | Inventory → Article Labels | 24 per A4, EAN-13; also offered after a release |
| Jobs & Costing, Job view, Production Tracker | Production → Jobs & Job Costing | Cost sheet, materials vs BOM, labour & overhead, releases, WIP ledger |
| Daily Production, Daily Hub | Production → Daily Production | Piece work posts and charges the job at once |
| Job Cost Allocation, Daily Allocation, Fixed Expenses absorption, Cost Reconciliation | Production → Job Cost Allocation | Waiting pool, allocations, by job |
| Operations / rate cards | Production → Operations & Piece Rates | Article-specific rates |
| Quality Control | Production → Quality Control | |
| Employees, User Profiles (staff part) | Payroll → Employees | |
| Attendance, Working Days | Payroll → Attendance | |
| Wages, Daily Salaries, Monthly Salaries, Salary & Advance Register, Employee Ledger | Payroll → Payroll Runs (+ Ledgers for the employee ledger) | One run for daily, monthly and piece staff |
| Staff Loans, Advances & Credits | Payroll → Advances & Staff Loans | Balances straight from 1250 / 1255 |
| Vouchers, Expenses & Costs, Petty Cash, Cash & Bank Accounts | Cash & Bank → Vouchers & Expenses / Cash & Bank Books | Petty cash = a cash account + contra top-ups |
| Banking & Cheques, Cheque Desk | Cash & Bank → Cheques | Received / issued, clear, bounce (with charges) |
| Reconciliation (bank) | Cash & Bank → Bank Reconciliation | |
| Recurring, Fixed Expenses | Cash & Bank → Recurring Expenses | Accrue or pay; spread over open jobs |
| Ledger Search, Ledger, All Ledgers, Ledger Hub, Transaction Explorer, Accounting Books, Favourites | Accounting → Ledgers | Accounts, customers, suppliers, employees, jobs |
| Journal | Accounting → Journal Entries | Manual journal can't touch stock accounts |
| Account Clean-up, chart of accounts | Accounting → Chart of Accounts | |
| Opening Balances, Opening Manager, Setup Wizard openings | Accounting → Opening Balances | 6 re-postable sections |
| Fixed Assets | Accounting → Fixed Assets | Monthly depreciation, disposal |
| Loan Register | Accounting → Bank Loans | Reducing / flat schedule |
| Month-end Close, Year-End Close, period lock | Accounting → Period Close & Lock | Checklist, lock, year-end transfer to 3100 |
| Financial Reports, Report Suite (66), Report Center, Period Summary, Profitability, Classic Books | Reports → Report Center | P&L, BS, TB, inventory & production account, cash flow, day book, ageing, registers, sales & profit, stock movement, jobs, cost/pair, allocations, payroll |
| Settings, Print & Documents | System → Settings | |
| Users & Access, My Profile | System → Users & Access | |
| Cloud & Backup, Local Database, Data Reset & Restore, Cancelled & Delete, Purge, Import/Export, Sync & Devices | System → Data, Backup & Migration | Backup, restore, reset, old-system migration |
| Audit Trail | System → Audit Trail | |

## v2.5.0 — old payroll & fixed-expense criteria restored
| Old system | Now |
|---|---|
| Wage runs (weekly), Daily salaries, Monthly salaries, Salary register, Advance register | **Payroll** with tabs: Wage runs · Daily salaries · Monthly salaries · Pay & issue · Salary & advance register |
| Pay types: daily wage, daily-salaried, monthly, piece; "also piece" | Employee **Pay category** + "also does piece work" flag; piece work of salaried staff is paid in the weekly wage run |
| Salary history | Rate history with effective date (`F.rateOn`) |
| Fixed Expenses + salary aggregate + daily fixed rate | **Fixed & Recurring Costs** (month view, per-month amounts, salaries block, daily fixed rate) |
| Daily Allocation (rate × day weight to active jobs by size) | Fixed & Recurring Costs → *Daily charging to jobs* (`prd_absorb`, Dr 1310 / Cr 5291, undo) |

## v2.6.0 — desktop-grade
| Need | Where |
|---|---|
| Rich search everywhere (pictures, category, colour, stock, prices, balances, detail panel) | `js/modules/finder.js` + picker in `js/core/ui.js` |
| Company manager, new-company wizard, switcher, status bar, desktop commands | `js/modules/company.js` |
| Job file (days, progress, every transaction, allocations, cost per pair per article/colour) | `js/modules/jobfile.js` |
| Pictures (Google Drive or in the system) | `js/modules/pictures.js`, collection `sys_pictures` |
| Windows app with the system built in, menus, F-keys, daily backups | `windows/` (`npm run dist`) |

## v2.7.0 — allowances, materials check, fixed assets
| Need | Where |
|---|---|
| BOM "Rs allowance" lines for misc items; issue by value at average cost | `masters.js` (BOM editor), `production.js` (`F.bomNeed`, `txIssue`) |
| New-job materials check, shortages, issue available, PO for shortages | `js/modules/jobplan.js` |
| Misc allowance check (charged vs really used, suggested Rs/pair, apply) | `js/modules/jobplan.js` (route `miscchk`) |
| Fixed assets: categories, catch-up depreciation, card, disposal gain/loss, schedule, register checks | `js/modules/assets.js` |
| Books Check: WIP = jobs, 2210 = unpaid piece work, 2200 = pay runs, staff balances, journal integrity | `dashboard.js` |

## v2.8.0 — article-level job costing, misc amounts table
| Need | Where |
|---|---|
| Allocate a cost to chosen articles of a job (job-costing mode "Articles of one job") | `costing.js` (`readAlloc`, `txAllocate` → WIP lines carry `ja`), `ui.js` |
| Article WIP engine; releases and completion per article | `js/modules/jobarts.js` |
| Misc allowance amounts for many articles at once | `js/modules/miscrates.js` |
| "Paid to" hints, past payees, supplier-with-bills warning | `banking.js` |

## v2.9.0 — Miscellaneous as one amount per article
| Need | Where |
|---|---|
| Misc = Rs per pair per article / category (not BOM lines); old allowance lines converted automatically | `masters.js` (BOM misc box, `F.miscRateOf`), `misc.js` (migration) |
| Misc pool, charging jobs (`prd_misc`), count variance 5285, overview & suggestions — one sidebar entry | `js/modules/misc.js`, `inventory.js` |
| New-job screen misc section, job file "Charge miscellaneous" | `jobplan.js`, `jobfile.js` |

## v3.0.0 — guided opening balances, assistant panel
| Need | Where |
|---|---|
| Guided opening page (steps, drafts, live opening balance sheet, assets & loans, clear all) | `js/modules/openingx.js` (posting rules in `opening.js`) |
| Customer / supplier opening corrections line by line (matched receipts / payments kept) | `opening.js` |
| "Add … as a new customer/supplier" from search boxes (`add` option on combos / grid columns) | `ui.js` (`F.quickAdd`) |
| Assistant side panel: Ask / Insights / Guide me, new questions, voice, movable button | `js/modules/assistant2.js` |

## v3.1.0 — production cost accuracy (found by a full simulated week)
| Finding | Fix | Where |
|---|---|---|
| Fixed costs reached jobs after pairs were released/sold | daily fixed rate charged automatically before every release / completion | `fixedcosts.js` (`F.txAbsorbUpTo`), `jobarts.js` |
| Day wages of production workers stayed outside job cost | wage runs / daily salaries charge them to the jobs (and articles) each worker worked on, else open jobs by pairs | `payroll.js` (`F.wageShares`), `costing.js` |
| Factory depreciation not in the daily rate | included (5260) | `fixedcosts.js` |
| Mid-month P&L over-charged (rent/salaries booked at month end) | day's share of fixed costs accrued (2310) with the daily charge; cleared at month end | `fixedcosts.js` |
| First month of the books charged a full month | fixed costs and depreciation prorated from the opening date | `fixedcosts.js`, `assets.js` |
| Re-opened job charged for days it was closed; undo could hit a closed job | closed periods remembered; undo refused | `production.js`, `fixedcosts.js` |
| P&L hard to read | cost of goods sold vs production cost of the period vs charged to jobs; new report "Where the production cost went" | `reports.js` |
| Selling below cost hidden | assistant insight | `assistant2.js` |
| Supplier payment with no account gave a cryptic error | clear message | `purchases.js` |

## v3.2.0 — fixed costs: Plan → Book → Pay
| Need | Where |
|---|---|
| Month checklist with Book / Pay / Bill buttons per fixed cost, salaries and depreciation rows | `js/modules/fixedpay.js` |
| Daily accrual cleared per cost for the month it belongs to when the real cost is booked | `fixedcosts.js` (`F.txSettleHead`), `payroll.js` |
| Voucher that would book an already-booked fixed cost twice is refused | `fixedpay.js` |
| Module checks were overwritten at start-up → `F.extraChecks` | `dashboard.js`, `fixedcosts.js` |
