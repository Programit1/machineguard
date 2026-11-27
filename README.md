# MachineGuard

Predictive maintenance and condition monitoring dashboard for CNC machining equipment. It streams sensor telemetry from a Python simulator (`data_generator.py`) through a FastAPI + scikit-learn backend, stores readings and maintenance records in Supabase PostgreSQL (with SQLite fallback), and updates the React dashboard over Supabase Realtime.

## How It Works

1. `data_generator.py` polls registered machines from `/api/machines` and posts sensor readings every 5 seconds to `/api/telemetry`.
2. FastAPI (`run.py`) runs three pre-trained scikit-learn pipelines locally, evaluates deterministic safety rules (power limits, overstrain, thermal delta, tool wear, ISO 10816 vibration), and creates/updates alerts and incidents in PostgreSQL.
3. The React frontend (`frontend/`) connects directly to Supabase using the publishable anon key so dashboards, logs, and past telemetry stay readable even when the local backend is stopped. Connection status, database sync details, and model states live under **Settings**.
4. When a critical incident is fixed and an engineer logs maintenance in the UI, `IncidentManager` watches incoming readings and automatically resolves the incident after **3 consecutive nominal telemetry cycles**.

## Compatible Machinery & Sensors

Because the underlying datasets model 3.5 kW - 9.0 kW rotary spindles with cutter wear, fleet registration is restricted to compatible machining equipment:

- `CNC Mill`
- `CNC Lathe`
- `CNC Drilling Machine`
- `Surface Grinder`
- `CNC Router`

### Telemetry Inputs

| Field | Unit | Used For |
|---|---|---|
| `air_temperature` | K (or °C) | Ambient temp for Failure Classifier, Anomaly Detector, RUL, and HDF thermal delta |
| `process_temperature` | K (or °C) | Cutting zone temp for Failure Classifier, Anomaly Detector, RUL, and HDF thermal delta |
| `rotational_speed` | rpm | Failure Classifier (`30.2%`), RUL (`3.4%`), PWF (`3.5-9.0 kW`), and HDF (`< 1380 rpm`) |
| `torque` | Nm | Failure Classifier (`31.5%`), RUL (`1.4%`), PWF, and OSF (`tool_wear * torque`) |
| `tool_wear` | min | Failure Classifier (`20.4%`), RUL (`84.7%`), and TWF (`>= 240 min`) |
| `type_variant` | `L` / `M` / `H` | Duty tier; sets overstrain limits (`11,000` / `12,000` / `13,000 min*Nm`) |
| `vibration` | mm/s | RUL (`1.8%`) and ISO 10816 vibration rule (`>= 5.0 mm/s`) |
| `cycle` | int | Run cycle count passed directly to the RUL Regressor (`4.8%`) |

`power_consumption` (kW) and `operating_load` (%) are computed from torque and speed.

## Models & Test Metrics

Evaluation reports are stored in `ml/evaluation/reports/`.

| Model | Algorithm & Data | Validation Split | Metrics |
|---|---|---|---|
| Failure Classifier (`ml/models/failure_model.joblib`) | `RandomForestClassifier` (100 trees, `max_depth=12`, balanced weights) on UCI AI4I 2020 (10,000 rows) | 8,000 train / 2,000 test | Accuracy `96.9%`, ROC-AUC `0.9704`, PR-AUC `0.7075`, Recall `76.5%`, Precision `53.1%` |
| Anomaly Detector (`ml/models/anomaly_model.joblib`) | `IsolationForest` (300 trees, `contamination=0.02`) on nominal AI4I rows (`Machine failure == 0`) | 9,661 nominal train | Outlier boundary `0.0`, flags `2.01%` nominal / `11.21%` failure rows |
| RUL Regressor (`ml/models/rul_model.joblib`) | `RandomForestRegressor` (100 trees, `max_depth=15`) on 100-unit run-to-failure dataset (23,118 rows) | 80 train units / 20 unseen test units | `R² = 0.9061`, `MAE = 16.14 cycles`, `Median AE = 12.83 cycles`, `RMSE = 21.17 cycles` |

## Project Structure

```text
predictive-maintenance/
├── run.py                          # Backend server entrypoint (port 8000)
├── data_generator.py               # Telemetry simulator & fault injector
├── requirements.txt
├── backend/
│   └── app/
│       ├── main.py                 # FastAPI app, fleet seed, health endpoints
│       ├── config.py               # Env config, DB URL normalization, thresholds
│       ├── database.py             # SQLAlchemy session setup
│       ├── models.py               # ORM tables
│       ├── schemas.py              # Pydantic request/response schemas
│       ├── crud.py                 # DB queries and cascading machine deletion
│       ├── ml_service.py           # Failure, anomaly, and RUL inference wrappers
│       ├── health_service.py       # Combined machine health & model disagreement logic
│       ├── alert_manager.py        # Physical threshold rules & alert deduplication
│       ├── incident_manager.py     # Incident lifecycle & 3-cycle recovery verification
│       ├── offline_queue.py        # Local buffer sync during DB outages
│       └── routers/                # machines, telemetry, predictions, alerts, incidents, dashboard, ml_models
├── frontend/
│   ├── vercel.json
│   └── src/
│       ├── App.jsx
│       ├── api.js                  # Supabase + FastAPI client
│       ├── supabaseClient.js
│       ├── components/             # Navbar, Sidebar, Modals, Badges, AlertToast
│       └── pages/                  # Dashboard, Machines, MachineDetail, Alerts, MaintenanceHistory, Settings
├── ml/
│   ├── data/                       # ai4i2020.csv and rul_dataset/
│   ├── training/                   # train_failure.py, train_anomaly.py, train_rul.py
│   ├── evaluation/                 # evaluate_failure.py, evaluate_anomaly.py, evaluate_rul.py + reports/
│   ├── metadata/                   # Model metadata and risk thresholds
│   └── models/                     # Serialized .joblib pipelines
└── supabase/
    ├── complete_schema_and_setup.sql
    └── migrations/
```

## Local Setup (Windows PowerShell)

### 1. Environment files

```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Set `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env` / `backend\.env`, and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `frontend\.env`. Without Supabase credentials, the backend falls back to a local SQLite database.

### 2. Backend (and Optional Model Retraining)

```powershell
pip install -r requirements.txt

# Optional: reproduce all 3 ML models from datasets in ml/data/
python ml/training/train_failure.py
python ml/training/train_anomaly.py
python ml/training/train_rul.py

python run.py
```

API runs at `http://localhost:8000` (`http://localhost:8000/docs` for Swagger UI).

### 3. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Runs at `http://localhost:5173`.

### 4. Telemetry Generator

```powershell
# Stream normal operation across registered machines (every 5s)
python data_generator.py --api http://localhost:8000/api --interval 5.0

# Inject Overstrain Failure (OSF) on CNC-101 and recover after 5 cycles
python data_generator.py --api http://localhost:8000/api --target CNC-101 --fault osf --recover-after 5 --interval 2.5
```

Available fault flags for `--fault`: `hdf`, `pwf`, `osf`, `twf`, `bearing`, `random`.

## Main API Routes

- `GET /api/health`, `GET /api/model/status`
- `GET /api/dashboard/summary`
- `GET /api/machines`, `POST /api/machines`, `GET /api/machines/{id}`, `PUT /api/machines/{id}`, `DELETE /api/machines/{id}`
- `POST /api/telemetry`, `GET /api/machines/{id}/telemetry`, `GET /api/machines/{id}/predictions`
- `GET /api/alerts`, `PATCH /api/alerts/{id}/status`
- `GET /api/incidents`, `PATCH /api/incidents/{id}/status`, `POST /api/incidents/{id}/maintenance`, `GET /api/incidents/{id}/verifications`
- `GET /api/maintenance`, `POST /api/maintenance`
- `POST /api/ml/failure/predict`, `POST /api/ml/anomaly/detect`, `POST /api/ml/rul/predict`, `GET /api/ml/models/status`

## Deployment

- **Frontend:** Hosted on Vercel from `frontend/` (`npm run build`, output `dist`, env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`).
- **Database:** Supabase PostgreSQL with RLS policies and Realtime enabled via `supabase/complete_schema_and_setup.sql`.
