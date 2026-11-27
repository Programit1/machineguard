# MachineGuard — AI-Driven Predictive Maintenance & RUL Platform

> **Smart Manufacturing Industrial Condition Monitoring System**  
> Real-time spindle telemetry ingestion, multi-model Scikit-Learn inference (Failure Classification, Isolation Forest Anomaly Detection, and Remaining Useful Life Regression), automated 3-cycle maintenance verification, Supabase PostgreSQL cloud persistence, and a React 19 + Vite SCADA dashboard deployed on Vercel.

---

## 1. System Architecture

MachineGuard separates **edge ML compute** (local workstation) from **cloud persistence** (Supabase) and **24/7 visualization** (Vercel):

```
[ Local Workstation / Edge Node ]
  data_generator.py (5.0s polling cycle, auto-discovers fleet)
        │
        │ HTTP POST /api/telemetry
        ▼
  FastAPI Backend (run.py, Port 8000)
   ├── Module 1: Failure Classifier    (RandomForestClassifier — UCI AI4I 2020)
   ├── Module 2: Anomaly Detector      (IsolationForest — Nominal AI4I Baseline)
   ├── Module 3: RUL Regressor         (RandomForestRegressor — 100-Unit RUL Dataset)
   ├── AlertManager                    (PWF, OSF, HDF, TWF, ISO 10816 Vibration)
   └── IncidentManager                 (Lifecycle Triage & 3-Cycle Recovery Verification)
        │
        │ PostgreSQL Pooler / Local SQLite Offline Queue
        ▼
[ Cloud Database: Supabase PostgreSQL 17 ]
  7 Tables + Row Level Security (RLS) + Realtime Publications
   ├── machines, sensor_readings, predictions
   ├── alerts, incidents, maintenance_logs, incident_verifications
        │
        │ Publishable Anon Client + Realtime Subscriptions
        ▼
[ Cloud Web UI: Vercel (React 19 + Vite + Tailwind v4 + Recharts 3) ]
  5 Operator Views: Dashboard • Machines • Alerts & Incidents • Maintenance History • System Status
```

### Architectural Principles
- **Zero Fabricated Web Telemetry:** All live readings originate exclusively from `data_generator.py` (or compatible edge HTTP clients) posting to `/api/telemetry`.
- **24/7 Cloud Resilience:** When the local backend stops, the Vercel dashboard continues serving persisted telemetry, predictions, and audit trails from Supabase, displaying a **Cloud Standby / >45s Stale** status without inventing synthetic values.
- **No Unwired Browser Training:** Models are pre-trained and validated offline; serialized `.joblib` pipelines and evaluation artifacts live under `ml/`.

---

## 2. Compatible Machinery & Verified Sensor Channels

Both underlying ML datasets model **3.5 kW – 9.0 kW rotary cutting spindles** operating in the `1,168 – 2,886 rpm` and `3.8 – 76.6 Nm` envelope with cumulative cutting tool wear (`0 – 253+ min`). To maintain physical and statistical validity, MachineGuard restricts fleet enrollment to compatible machining equipment:

### Supported Machine Types
| Machine Type | Nominal Speed Window | Nominal Torque Window | Typical Role |
|---|---|---|---|
| **CNC Mill** | `~1,475 – 1,565 rpm` | `~35.5 – 42.5 Nm` | Vertical / 5-axis milling spindles |
| **CNC Lathe** | `~1,355 – 1,425 rpm` | `~42.0 – 48.0 Nm` | Constant-surface turning spindles |
| **CNC Drilling Machine** | `~1,625 – 1,695 rpm` | `~30.5 – 35.5 Nm` | High-speed drilling & tapping spindles |
| **Surface Grinder** | `~1,750 – 1,810 rpm` | `~28.0 – 32.0 Nm` | Precision finishing wheel spindles |
| **CNC Router** | `~1,825 – 1,895 rpm` | `~26.5 – 30.5 Nm` | Composite / contour routing spindles |

### Telemetry Channels & Role in Inference
| Channel | Unit | Role in ML & Rule Engine |
|---|---|---|
| `tool_wear` (`tool_wear_min`) | `min` | **Primary predictor** (`84.7%` weight in RUL Regressor, `20.4%` in Failure Classifier); `TWF` rule at `>= 240 min` |
| `torque` | `Nm` | **Primary predictor** (`31.5%` in Failure Classifier, `1.4%` in RUL); feeds `OSF` and `PWF` physics |
| `rotational_speed` | `rpm` | **Primary predictor** (`30.2%` in Failure Classifier, `3.4%` in RUL); feeds `HDF` and `PWF` physics |
| `air_temperature` | `K` / `°C` | Ambient intake temp (`9.4%` in Failure Classifier, `0.6%` in RUL); thermal delta baseline |
| `process_temperature` | `K` / `°C` | Working-zone temp (`6.9%` in Failure Classifier, `3.2%` in RUL); `HDF` check when delta `< 8.6 K` below `1,380 rpm` |
| `type_variant` (`L`, `M`, `H`) | Category | Quality/duty tier (`1.7%` in Failure Classifier) and `OSF` overstrain limit (`11,000 / 12,000 / 13,000 min·Nm`) |
| `vibration` | `mm/s` | Contributes `1.8%` to **RUL Regressor** and triggers deterministic **ISO 10816 rule** at `>= 5.0 mm/s` |
| `cycle` | `int` | Operational run cycle counter fed directly into the **RUL Regressor** (`4.8%` importance) |
| `power_consumption` / `operating_load` | `kW` / `%` | Derived from `torque × speed`; validated against the `3,500 – 9,000 W` `PWF` envelope |

---

## 3. ML Models & Verified Evaluation Metrics

All metrics below are loaded from [ml/evaluation/reports/](ml/evaluation/reports/):

| Module | Algorithm & Dataset | Validation Split | Key Metrics |
|---|---|---|---|
| **1. Failure Classifier** | `RandomForestClassifier` (100 trees, `max_depth=12`, `class_weight='balanced'`) on **UCI AI4I 2020** (10,000 samples) | Stratified 80/20 (`8,000` train / `2,000` test; `68` failure cases) | Accuracy: **`96.9%`** · ROC-AUC: **`0.9704`** · PR-AUC: **`0.7075`** · Recall: **`76.5%`** (`52/68`) · Precision: **`53.1%`** (`TP=52, FP=46, FN=16, TN=1886`) |
| **2. Anomaly Detector** | `IsolationForest` (300 trees, `contamination=0.02`) on nominal **AI4I 2020** records | Unsupervised baseline (`9,661` nominal train; `10,000` eval) | Decision boundary **`0.0`** · Nominal outlier rate: **`2.01%`** · Known failure outlier overlap: **`11.21%`** *(outlier score, not failure probability)* |
| **3. RUL Regressor** | `RandomForestRegressor` (100 trees, `max_depth=15`) on **MachineGuard 100-Unit RUL Dataset** (`23,118` records) | Unit-disjoint split (`80` units / `18,801` train; `20` unseen units / `4,317` test) | **R² = `0.9061`** · **MAE = `16.14 cycles`** · **Median AE = `12.83 cycles`** · **RMSE = `21.17 cycles`** |

Risk probability thresholds ([ml/metadata/failure_metadata.json](ml/metadata/failure_metadata.json)):
- **Low:** `< 20%` (`0.00 – 0.19`)
- **Medium:** `20% – < 50%` (`0.20 – 0.49`)
- **High:** `50% – < 80%` (`0.50 – 0.79`)
- **Critical:** `>= 80%` (`0.80 – 1.00`)

---

## 4. Automated Incident & 3-Cycle Recovery Verification

1. **Incident Creation:** Critical physical rule violations (`OSF`, `TWF`, `PWF`, `HDF`, ISO vibration) or ML failure risk `>= 50%` create an audited incident in `incidents` (deduplicated with 300s cooldown).
2. **Operator Intervention:** Operators transition incidents through `Open` → `Acknowledged` → `Under Maintenance` and submit maintenance logs via **Record Maintenance**, setting status to `Verification Pending`.
3. **3-Cycle Recovery Audit:** `IncidentManager` evaluates subsequent incoming packets automatically:
   - **`Resolved`:** Requires **3 consecutive nominal cycles** with zero physical rule breaches and low predicted failure risk, stamping evidence into `incident_verifications` and auto-resolving linked alerts.
   - **`Not Fixed`:** Triggered immediately if fault signatures or elevated risk re-appear during verification.

---

## 5. Repository Structure

```text
predictive-maintenance/
├── .env.example
├── .gitignore
├── README.md
├── requirements.txt
├── run.py                                  # Uvicorn entrypoint (0.0.0.0:8000)
├── data_generator.py                       # Standalone CNC spindle telemetry & fault simulator
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   └── app/
│       ├── main.py                         # FastAPI lifecycle, CORS, fleet seed & /api/health
│       ├── config.py                       # Model paths, DB URL normalizer & risk thresholds
│       ├── database.py                     # SQLAlchemy PostgreSQL / SQLite session manager
│       ├── models.py                       # ORM models (7 tables)
│       ├── schemas.py                      # Pydantic v2 request/response contracts
│       ├── crud.py                         # Atomic persistence, migrations & cascade deletes
│       ├── ml_service.py                   # Centralized Failure, Anomaly & RUL inference
│       ├── health_service.py               # Multi-model consensus & disagreement detection
│       ├── alert_manager.py                # Deterministic physics rules & alert deduplication
│       ├── incident_manager.py             # Incident lifecycle & 3-cycle recovery verification
│       ├── offline_queue.py                # Local outage queue & cloud reconciliation
│       └── routers/
│           ├── machines.py                 # /api/machines CRUD endpoints
│           ├── telemetry.py                # /api/telemetry ingestion & history
│           ├── predictions.py              # /api/machines/{id}/predictions
│           ├── alerts.py                   # /api/alerts & /api/notifications
│           ├── incidents.py                # /api/incidents & /api/maintenance
│           ├── dashboard.py                # /api/dashboard/summary
│           └── ml_models.py                # /api/ml/* direct inference, status & metadata
├── frontend/
│   ├── index.html
│   ├── package.json                        # React 19, Vite 8, Tailwind v4, Recharts 3
│   ├── vercel.json                         # SPA rewrite & Vite build config
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx                         # App shell, 5.0s polling & debounced Realtime sync
│       ├── api.js                          # Supabase cloud + local FastAPI dual client
│       ├── supabaseClient.js               # Safe publishable anon client
│       ├── components/                     # Navbar, Sidebar, Modals, Badges, AlertToast
│       └── pages/                          # Dashboard, Machines, MachineDetail, Alerts, MaintenanceHistory, SystemStatus
├── ml/
│   ├── data/                               # ai4i2020.csv + rul_dataset/
│   ├── evaluation/reports/                 # Verified JSON evaluation benchmarks
│   ├── inference/prediction_service.py     # Standalone ML prediction classes
│   ├── metadata/                           # Model metadata & thresholds JSON
│   ├── models/                             # failure_model.joblib, anomaly_model.joblib, rul_model.joblib
│   └── preprocessing/                      # Serialized StandardScaler / OneHotEncoder preprocessors
└── supabase/
    ├── complete_schema_and_setup.sql       # Full PostgreSQL schema, RLS, Realtime & seeds
    └── migrations/                         # Incremental schema, RLS & seed migrations
```

---

## 6. Local Development & Simulation Commands (Windows PowerShell)

### 1. Environment Configuration
Copy the templates before running locally (never commit `.env` files):
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```
Populate `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` in `.env` / `backend\.env`, and `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in `frontend\.env`.

### 2. Start Backend & ML Engine
```powershell
pip install -r requirements.txt
python run.py
```
- Health Check: `http://localhost:8000/api/health`
- ML Status: `http://localhost:8000/api/ml/models/status`
- Interactive Swagger Docs: `http://localhost:8000/docs`

### 3. Start Frontend UI
```powershell
cd frontend
npm install
npm run dev
```
- Local UI: `http://localhost:5173`

### 4. Stream Telemetry & Inject Test Faults
```powershell
# Normal nominal telemetry stream across all registered CNC spindles (5.0s interval)
python data_generator.py --api http://localhost:8000/api --interval 5.0

# Inject Overstrain Failure (OSF) on CNC-101 and auto-recover after 5 cycles
python data_generator.py --api http://localhost:8000/api --target CNC-101 --fault osf --recover-after 5 --interval 2.5

# Available physical fault modes:
#   --fault hdf      (Heat Dissipation Failure: thermal delta < 8.6 K & speed < 1380 rpm)
#   --fault pwf      (Power Failure: drive power < 3500 W or > 9000 W)
#   --fault osf      (Overstrain Failure: wear × torque > variant limit)
#   --fault twf      (Tool Wear Failure: tool wear >= 240 min)
#   --fault bearing  (Spindle Bearing Defect: vibration > 5.0 mm/s)
```

---

## 7. API Endpoints Overview

| Group | Endpoint | Methods | Purpose |
|---|---|---|---|
| **Health** | `/api/health`, `/api/model/status` | `GET` | Backend readiness, DB dialect, loaded model status |
| **Dashboard** | `/api/dashboard/summary` | `GET` | Fleet KPIs, active alert/incident counts, recent telemetry & alerts |
| **Machines** | `/api/machines`, `/api/machines/{id}`, `/api/machines/{id}/latest`, `/api/machines/{id}/history` | `GET`, `POST`, `PUT`, `DELETE` | Fleet CRUD & per-machine telemetry history |
| **Telemetry & Predictions** | `/api/telemetry`, `/api/machines/{id}/telemetry`, `/api/machines/{id}/predictions` | `GET`, `POST` | Real-time ingestion, ML inference, and synced prediction history |
| **Alerts & Incidents** | `/api/alerts`, `/api/notifications`, `/api/incidents`, `/api/incidents/{id}/maintenance`, `/api/incidents/{id}/verifications`, `/api/maintenance` | `GET`, `POST`, `PATCH` | Alarm triage, maintenance intervention logging, 3-cycle verification audit |
| **ML Direct Inference** | `/api/ml/failure/predict`, `/api/ml/anomaly/detect`, `/api/ml/rul/predict`, `/api/ml/models/status`, `/api/ml/models/metadata`, `/api/ml/models/evaluations` | `GET`, `POST` | Direct module inference and live evaluation metadata |

---

## 8. Vercel Production Deployment

Vercel deploys directly from the `frontend/` root directory (`frontend/vercel.json`):
- **Framework Preset:** Vite
- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Required Environment Variables:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
