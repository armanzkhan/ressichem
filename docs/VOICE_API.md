# Voice report API

An external voice agent calls these endpoints and reads the `speech` field aloud. Every route is `GET` and requires a Bearer token.

Live API: `http://167.172.196.0:5002`

The sign-in page is `http://167.172.196.0:3001/auth/sign-in`. On that host the app calls port 5002. A local copy of the API still uses port 5000 on this computer.

CORS is already enabled for all origins in `backend/server.js`.

## Auth

Set `AGENT_TOKEN` in `backend/.env`. Generate a value with:

```bash
node scripts/generate-token.js
```

Send it on every request:

```http
Authorization: Bearer <AGENT_TOKEN>
```

A missing or wrong token returns `401`:

```json
{ "speech": "Sorry, could not fetch this report right now.", "error": "Unauthorized" }
```

## Response shape

```json
{
  "speech": "Aaj 12 orders aaye, total 4 lakh 20 hazaar rupees ki sales hui.",
  "data": {},
  "data_as_of": "2026-12-07T06:00:00.000Z"
}
```

On failure:

```json
{ "speech": "Sorry, could not fetch this report right now.", "error": "message" }
```

## Query parameters

| Param | Used on | Values |
|---|---|---|
| `period` | dated reports | `today`, `yesterday`, `this_week`, `this_month`, `last_month`, `this_year` |
| `from`, `to` | dated reports | `YYYY-MM-DD`. Both are required together. They override `period`. Dates are Pakistan time. |
| `company_id` | all data reports | Defaults to `RESSICHEM` |
| `status` | orders, invoices, procurement, QC, complaints | That model's status value |
| `by` | orders | `day` adds a daily breakdown |
| `limit` | top customers, receivables, search | 1–20, default 5 |
| `department` | production | `zrs`, `lms`, `drymix`, `bfs` |
| `factory` | production | `hub`, `site`, `lahore` |
| `module` | QC | module name, for example `RESIN` |
| `q` | search | at least 2 characters |

Dated reports default to `this_month`. `/brief` defaults to `today`. Staff "new" counts use the account id time, because the user record has no created date.

Amounts in `speech` are spoken in lakh and crore. Purchase-order totals stay in their stored currency inside `data`.

## Endpoints

Replace `TOKEN` in the examples.

### GET /api/v1/status

Health check.

```bash
curl -H "Authorization: Bearer TOKEN" http://167.172.196.0:5002/api/v1/status
```

### GET /api/v1/brief

Orders, sales, production kilograms, open requisitions, and open complaints.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/brief?period=today"
```

### GET /api/v1/orders-report

Order count and sales. Cancelled and rejected orders are counted, but not added to sales.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/orders-report?period=this_month&by=day"
```

### GET /api/v1/revenue

Invoiced, received, and still due. Cancelled invoices are excluded.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/revenue?period=this_month"
```

### GET /api/v1/invoices-report

Invoice counts by status, including overdue and remaining.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/invoices-report?period=this_month"
```

### GET /api/v1/top-customers

Highest purchase value in the period.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/top-customers?period=this_month&limit=5"
```

### GET /api/v1/receivables

Current customer ledger balances. This is a snapshot, not a date range.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/receivables?limit=5"
```

### GET /api/v1/customers-report

Total, active, and new customers.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/customers-report?period=this_month"
```

### GET /api/v1/users-report

Staff accounts only. Customer logins are not included.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/users-report?period=this_month"
```

### GET /api/v1/production-report

Output, batches, and wastage.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/production-report?period=today&factory=hub&department=zrs"
```

### GET /api/v1/procurement-report

Requisitions and purchase orders created in the period.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/procurement-report?period=this_month"
```

### GET /api/v1/payables

Open supplier invoices, plus posted payments in the period.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/payables?period=this_month"
```

### GET /api/v1/qc-report

QC results by status.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/qc-report?period=this_month&module=RESIN"
```

### GET /api/v1/complaints-report

Complaints received in the period.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/complaints-report?period=this_month"
```

### GET /api/v1/quality-actions

Open NCRs and CAPAs, plus how many were raised in the period.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/quality-actions?period=this_month"
```

### GET /api/v1/search

Matches an order number, invoice, customer, batch, requisition, or product name.

```bash
curl -H "Authorization: Bearer TOKEN" "http://167.172.196.0:5002/api/v1/search?q=ahmed"
```
