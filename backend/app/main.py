import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import engine, Base, SessionLocal
from .models import Machine, utcnow
from .crud import ensure_schema_migrations
from .config import DATABASE_URL, ALLOWED_ORIGINS
from .routers import machines, telemetry, predictions, alerts, dashboard, ml_models, incidents
from .ml_service import ml_engine

logger = logging.getLogger("machineguard")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Ensure database schema and migrations are safely applied
    try:
        Base.metadata.create_all(bind=engine)
        ensure_schema_migrations(engine)
        logger.info("Database schema and migrations verified.")
    except Exception as e:
        logger.warning(f"Database schema initialization deferred: {e}")
    
    # 2. Seed initial demo machines if not present
    try:
        db = SessionLocal()
        try:
            demo_machines = [
                ("CNC-001", "Simulated CNC Milling Machine", "CNC Mill", "Bay 1 - Precision Milling Cell", "3-axis precision milling machine instrumented with AI4I physical telemetry sensors.", "M"),
                ("CNC-101", "5-Axis Vertical Machining Center", "CNC Mill", "Bay A - Precision Machining Cell", "5-axis vertical machining center for titanium aerostructure components.", "M"),
                ("LATHE-201", "Precision CNC Turning Center", "CNC Lathe", "Bay B - Turning Cell 1", "High-torque slant-bed CNC turning center for continuous shaft machining.", "M"),
                ("DRILL-301", "High-Speed CNC Drilling & Tapping Unit", "CNC Drilling Machine", "Bay B - Holemaking Cell 2", "Automated multi-spindle CNC drilling and precision tapping station.", "L"),
                ("GRIND-401", "CNC Rotary Surface Grinder", "Surface Grinder", "Bay C - Finishing Cell 1", "Heavy-duty rotary surface grinder for hardened steel finishing passes.", "H"),
                ("ROUTER-501", "Industrial 3-Axis CNC Router Spindle", "CNC Router", "Bay C - Composite Milling Cell", "High-speed electric routing spindle for composite contouring.", "L")
            ]
            for mid, name, mtype, loc, desc, tvar in demo_machines:
                existing = db.query(Machine).filter(Machine.machine_id == mid).first()
                if not existing:
                    db.add(Machine(
                        machine_id=mid,
                        name=name,
                        machine_type=mtype,
                        location=loc,
                        description=desc,
                        type_variant=tvar
                    ))
                else:
                    if not getattr(existing, "type_variant", None):
                        existing.type_variant = tvar
            db.commit()
            logger.info("Demo machinery fleet verified.")
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"Initial machine seeding deferred: {e}")

    # 3. Ensure ML models are loaded and ready for inference
    _ = ml_engine

    yield

app = FastAPI(
    title="MachineGuard: AI-Driven Predictive Maintenance Platform",
    description="""
    ## Industrial IoT Condition Monitoring, Anomaly Detection & RUL Platform
    Centralized API for real-time equipment telemetry ingestion, failure probability forecasting 
    (Random Forest), operational anomaly detection (Isolation Forest), Remaining Useful Life 
    prediction (MachineGuard RUL Regressor), and automated maintenance triage.
    """,
    version="2.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True if ALLOWED_ORIGINS != ["*"] else False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(machines.router)
app.include_router(telemetry.router)
app.include_router(predictions.router)
app.include_router(alerts.router)
app.include_router(dashboard.router)
app.include_router(ml_models.router)
app.include_router(incidents.router)

@app.get("/", tags=["Health"])
def root_endpoint():
    return {
        "project": "MachineGuard: AI-Driven Predictive Maintenance, RUL & Anomaly Detection Platform",
        "status": "online",
        "docs_url": "/docs",
        "api_version": "2.0.0"
    }

@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health_check():
    f_loaded = ml_engine.failure_service.is_loaded()
    a_loaded = ml_engine.anomaly_service.is_loaded()
    r_loaded = ml_engine.rul_service.is_loaded()
    db_type = "PostgreSQL" if "postgresql" in DATABASE_URL or "postgres" in DATABASE_URL else "SQLite"
    
    return {
        "status": "healthy",
        "model_loaded": f_loaded,       # Required by verify_e2e.py
        "ml_model_loaded": f_loaded,    # Legacy support
        "anomaly_model_loaded": a_loaded,
        "rul_model_loaded": r_loaded,
        "model_name": "AI4I RandomForestClassifier" if f_loaded else "Not Loaded",
        "models": {
            "failure_prediction": f_loaded,
            "anomaly_detection": a_loaded,
            "rul_prediction": r_loaded
        },
        "database": f"{db_type.lower()}_connected",
        "database_type": db_type
    }

@app.get("/api/model/status", tags=["Model Status"])
def model_status():
    """Lightweight model status indicator showing whether models are loaded and their metadata."""
    return {
        "loaded": ml_engine.failure_service.is_loaded(),
        "model_name": ml_engine.metadata.get("model_name", "RandomForestClassifier"),
        "dataset": ml_engine.metadata.get("dataset_name", "UCI AI4I 2020 Predictive Maintenance"),
        "anomaly_loaded": ml_engine.anomaly_service.is_loaded(),
        "rul_loaded": ml_engine.rul_service.is_loaded(),
        "trained_at": ml_engine.metadata.get("training_date") or ml_engine.metadata.get("trained_at_utc"),
        "metrics": ml_engine.metadata.get("evaluation_metrics", {})
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
