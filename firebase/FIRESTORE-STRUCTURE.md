# Firestore database structure — project `cordo-factory`

Everything of one company lives under **one document**, so companies never mix and access can be given per company.

```
users/{email}                      → sign-in list: role (owner / accountant / viewer), active, access {companyId: role}
factories/{companyId}              → company profile: name, code, created
factories/{companyId}/{collection}/{recordId}   → the books (collections below)
```

Every record has `id`, `createdAt`, `updatedAt`, `updatedBy` and `_srv` (server time of the last save — used so each computer downloads only what changed). A deleted record is kept as a small marker `{id, _del: true}` so every computer removes it too.

Money is stored in **cents** (Rs 1,250.50 = 125050). Dates are `YYYY-MM-DD`. Journal entries are never edited — corrections are reversing entries.

## sys_ — System
| Collection | Holds |
|---|---|
| `sys_settings` | Settings |
| `sys_counters` | Document numbers |
| `sys_audit` | Audit trail |
| `sys_notify` | Notifications & messages |
| `sys_usage` | Cloud usage |
| `sys_pictures` | Pictures kept in the system (when Google Drive is not connected) |

## mst_ — Masters (items, colour packs, customers & suppliers, employees, operations)
| Collection | Holds |
|---|---|
| `mst_items` | Items (materials, misc, finished goods) incl. BOM |
| `mst_variants` | Colour packs / SKUs |
| `mst_parties` | Customers & suppliers |
| `mst_employees` | Employees |
| `mst_operations` | Operations & piece rates |

## acc_ — Accounting
| Collection | Holds |
|---|---|
| `acc_accounts` | Chart of accounts |
| `acc_journal` | Journal entries (general ledger) |
| `acc_assets` | Fixed assets |
| `acc_loans` | Bank loans |
| `acc_recurring` | Recurring / fixed expenses |
| `acc_budgets` | Budgets |

## inv_ — Inventory
| Collection | Holds |
|---|---|
| `inv_moves` | Stock movements |
| `inv_adjust` | Stock adjustments & stock takes |

## sal_ — Sales
| Collection | Holds |
|---|---|
| `sal_quotes` | Quotations |
| `sal_deliveries` | Delivery notes |
| `sal_invoices` | Sales invoices |
| `sal_receipts` | Customer receipts |
| `sal_returns` | Sales returns |

## pur_ — Purchases
| Collection | Holds |
|---|---|
| `pur_orders` | Purchase orders |
| `pur_grns` | Goods received notes |
| `pur_bills` | Supplier bills |
| `pur_payments` | Supplier payments |
| `pur_returns` | Purchase returns |

## prd_ — Production
| Collection | Holds |
|---|---|
| `prd_jobs` | Jobs |
| `prd_issues` | Material issues & returns |
| `prd_logs` | Daily production (piece work) |
| `prd_releases` | Finished goods releases |
| `prd_alloc` | Job cost allocations |
| `prd_absorb` | Daily fixed-cost charging to jobs |
| `prd_misc` | Miscellaneous charged to jobs |
| `prd_qc` | Quality checks |

## pay_ — Payroll & people
| Collection | Holds |
|---|---|
| `pay_attendance` | Attendance |
| `pay_calendar` | Working-days calendar |
| `pay_runs` | Payroll runs |
| `pay_advances` | Salary advances |
| `pay_loans` | Staff loans |

## bnk_ — Cash, bank & cheques
| Collection | Holds |
|---|---|
| `bnk_vouchers` | Payment / receipt / contra vouchers |
| `bnk_cheques` | Cheques |
| `bnk_recons` | Bank reconciliations |

## Setting up the project (once)
1. console.firebase.google.com → **cordo-factory**.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable** (support email = your Gmail) → Save.
3. **Authentication → Settings → Authorised domains → Add domain**: `asifabooasif.github.io` (and any other address you open the system from). `localhost` is already there (desktop app).
4. **Build → Firestore Database → Create database** → Production mode → location **asia-south1 (Mumbai)** (closest to Sri Lanka; cannot be changed later).
5. **Firestore → Rules** → paste `firestore.rules` → **Publish**.
6. Open the system → Cloud → sign in with asifabooasif@gmail.com (the owner) → create the company.

Optional (Firebase CLI): `firebase deploy --only firestore:rules` from this folder (`.firebaserc` already points to cordo-factory).