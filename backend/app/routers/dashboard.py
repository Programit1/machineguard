import json
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import DashboardSummaryResponse, AlertResponse, TelemetryResponse, IncidentResponse
from ..crud import get_dashboard_summary

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

@router.get("/summary", response_model=DashboardSummaryResponse)
def dashboard_overview(db: Session = Depends(get_db)):
    """Retrieve aggregate statistics, risk distribution, and recent activity for the central dashboard."""
    raw = get_dashboard_summary(db)
    
    formatted_alerts = []
    for a in raw["recent_alerts"]:
        try:
            s_vals = json.loads(a.sensor_values) if a.sensor_values else {}
        except Exception:
            s_vals = {}
        try:
            t_vals = json.loads(a.triggering_values) if getattr(a, "triggering_values", None) else {}
        except Exception:
            t_vals = {}
        formatted_alerts.append(AlertResponse(
            id=a.id,
            telemetry_id=getattr(a, "telemetry_id", None),
            prediction_id=getattr(a, "prediction_id", None),
            machine_id=a.machine_id,
            machine_name=a.machine_name,
            timestamp=a.timestamp,
            risk_level=a.risk_level,
            severity=getattr(a, "severity", "HIGH") or "HIGH",
            alert_type=getattr(a, "alert_type", "failure_risk") or "failure_risk",
            alert_source=getattr(a, "alert_source", "ml_failure") or "ml_failure",
            title=getattr(a, "title", "") or "",
            reason=a.reason,
            threshold_or_rule=getattr(a, "threshold_or_rule", "") or "",
            sensor_values=s_vals,
            triggering_values=t_vals,
            recommendation=a.recommendation or "",
            status=a.status,
            resolution_note=getattr(a, "resolution_note", "") or "",
            acknowledged_at=a.acknowledged_at,
            resolved_at=a.resolved_at
        ))

    formatted_telemetry = [
        TelemetryResponse.model_validate(r) for r in raw["recent_telemetry"]
    ]

    formatted_incidents = [
        IncidentResponse.model_validate(i) for i in raw.get("recent_incidents", [])
    ]

    return DashboardSummaryResponse(
        total_machines=raw["total_machines"],
        online_machines=raw["online_machines"],
        healthy_machines=raw["healthy_machines"],
        attention_machines=raw["attention_machines"],
        high_risk_machines=raw["high_risk_machines"],
        critical_risk_machines=raw["critical_risk_machines"],
        active_alerts_count=raw["active_alerts_count"],
        active_incidents_count=raw.get("active_incidents_count", 0),
        risk_distribution=raw["risk_distribution"],
        recent_alerts=formatted_alerts,
        recent_telemetry=formatted_telemetry,
        recent_incidents=formatted_incidents
    )
