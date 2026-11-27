import { supabase, isSupabaseConfigured } from './supabaseClient';

const defaultLocalUrl = 'http://localhost:8000/api';
const rawBase = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  (typeof window !== 'undefined' && window.location.hostname.includes('vercel.app') ? defaultLocalUrl : '/api')
).replace(/\/$/, '');
export const API_BASE = rawBase.startsWith('http') && !rawBase.endsWith('/api') ? `${rawBase}/api` : rawBase;

// -----------------------------------------------------------------------------
// DASHBOARD & FLEET SUMMARY
// -----------------------------------------------------------------------------

export async function fetchDashboardSummary() {
  if (isSupabaseConfigured && supabase) {
    try {
      // Concurrently fetch fleet list, recent telemetry/alerts/incidents, and exact unresolved counts
      const [mRes, rRes, aRes, iRes, activeAlertCountRes, activeIncidentCountRes] = await Promise.all([
        supabase.from('machines').select('*').order('created_at', { ascending: false }),
        supabase.from('sensor_readings').select('*').order('timestamp', { ascending: false }).limit(20),
        supabase.from('alerts').select('*').order('timestamp', { ascending: false }).limit(10),
        supabase.from('incidents').select('*').order('created_at', { ascending: false }).limit(10),
        supabase.from('alerts').select('*', { count: 'exact', head: true }).ilike('status', 'active'),
        supabase.from('incidents').select('*', { count: 'exact', head: true }).not('status', 'ilike', 'resolved'),
      ]);

      if (mRes.error) throw mRes.error;
      if (rRes.error) throw rRes.error;
      if (aRes.error) throw aRes.error;

      const machines = mRes.data || [];
      const recentTelemetry = rRes.data || [];
      const recentAlerts = aRes.data || [];
      const recentIncidents = iRes.data || [];

      const now = Date.now();
      let online_machines = 0;
      let healthy_machines = 0;
      let attention_machines = 0;
      let high_risk_machines = 0;
      let critical_risk_machines = 0;
      const risk_distribution = { Low: 0, Medium: 0, High: 0, Critical: 0 };

      const latestReadingMap = {};
      for (const r of recentTelemetry) {
        if (!latestReadingMap[r.machine_id]) {
          latestReadingMap[r.machine_id] = r;
        }
      }

      // Fetch latest prediction & fallback reading concurrently for all machines
      const perMachineResults = await Promise.all(
        machines.map(async (m) => {
          const fallbackReadingPromise = latestReadingMap[m.machine_id]
            ? Promise.resolve({ data: [latestReadingMap[m.machine_id]] })
            : supabase
                .from('sensor_readings')
                .select('*')
                .eq('machine_id', m.machine_id)
                .order('timestamp', { ascending: false })
                .limit(1);

          const predPromise = supabase
            .from('predictions')
            .select('*')
            .eq('machine_id', m.machine_id)
            .order('timestamp', { ascending: false })
            .limit(1);

          const [readingRes, predRes] = await Promise.all([fallbackReadingPromise, predPromise]);
          return {
            latestR: readingRes.data && readingRes.data[0],
            pred: predRes.data && predRes.data[0],
          };
        })
      );

      for (const { latestR, pred } of perMachineResults) {
        const isOnline = latestR && (now - new Date(latestR.timestamp).getTime() <= 45000);
        if (isOnline) online_machines++;

        if (pred) {
          const cat = pred.risk_category || 'Low';
          if (risk_distribution[cat] !== undefined) risk_distribution[cat]++;
          if (cat === 'Critical') critical_risk_machines++;
          else if (cat === 'High') high_risk_machines++;
          else if (cat === 'Medium') attention_machines++;
          else healthy_machines++;
        } else {
          healthy_machines++;
          risk_distribution.Low++;
        }
      }

      const activeAlertsCount =
        typeof activeAlertCountRes.count === 'number'
          ? activeAlertCountRes.count
          : recentAlerts.filter((a) => (a.status || '').toUpperCase() === 'ACTIVE').length;

      const activeIncidentsCount =
        typeof activeIncidentCountRes.count === 'number'
          ? activeIncidentCountRes.count
          : recentIncidents.filter((i) => String(i.status || '').toUpperCase() !== 'RESOLVED').length;

      return {
        total_machines: machines.length,
        online_machines,
        healthy_machines,
        attention_machines,
        high_risk_machines,
        critical_risk_machines,
        active_alerts_count: activeAlertsCount,
        active_incidents_count: activeIncidentsCount,
        risk_distribution,
        recent_alerts: recentAlerts,
        recent_telemetry: recentTelemetry,
        recent_incidents: recentIncidents,
      };
    } catch (err) {
      console.warn('Supabase fetchDashboardSummary fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/dashboard/summary`);
  if (!res.ok) throw new Error(`Failed to load dashboard summary: ${res.statusText}`);
  return res.json();
}

// -----------------------------------------------------------------------------
// MACHINES
// -----------------------------------------------------------------------------

export async function fetchMachines() {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: machines, error } = await supabase
        .from('machines')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;

      const now = Date.now();
      const cardSummaries = await Promise.all(
        (machines || []).map(async (m) => {
          const [rRes, pRes, aRes] = await Promise.all([
            supabase
              .from('sensor_readings')
              .select('*')
              .eq('machine_id', m.machine_id)
              .order('timestamp', { ascending: false })
              .limit(1),
            supabase
              .from('predictions')
              .select('*')
              .eq('machine_id', m.machine_id)
              .order('timestamp', { ascending: false })
              .limit(1),
            supabase
              .from('alerts')
              .select('*', { count: 'exact', head: true })
              .eq('machine_id', m.machine_id)
              .ilike('status', 'active'),
          ]);

          const latestReading = rRes.data && rRes.data[0];
          const isOnline = latestReading && (now - new Date(latestReading.timestamp).getTime() <= 45000);
          const latestPred = pRes.data && pRes.data[0];
          const activeAlertsCount = aRes.count || 0;

          let health_status = 'Healthy';
          if (!latestPred) {
            health_status = 'No Data';
          } else if (latestPred.risk_category === 'Critical') {
            health_status = 'Critical Risk';
          } else if (latestPred.risk_category === 'High') {
            health_status = 'High Risk';
          } else if (latestPred.risk_category === 'Medium') {
            health_status = 'Attention Required';
          }

          return {
            id: m.machine_id,
            machine_id: m.machine_id,
            name: m.name,
            machine_type: m.machine_type,
            location: m.location,
            description: m.description || '',
            type_variant: m.type_variant || 'M',
            is_online: Boolean(isOnline),
            status: isOnline ? 'ONLINE' : 'OFFLINE',
            last_telemetry_time: latestReading ? latestReading.timestamp : null,
            latest_reading: latestReading,
            latest_prediction: latestPred,
            health_status,
            active_alerts_count: activeAlertsCount,
          };
        })
      );

      return cardSummaries;
    } catch (err) {
      console.warn('Supabase fetchMachines fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines`);
  if (!res.ok) throw new Error(`Failed to load machines: ${res.statusText}`);
  return res.json();
}

export async function fetchMachineDetail(machineId) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('machines')
        .select('*')
        .eq('machine_id', machineId)
        .single();
      if (error) throw error;

      // Concurrently fetch latest reading, latest prediction, and active alerts
      const [rRes, pRes, aRes] = await Promise.allSettled([
        supabase
          .from('sensor_readings')
          .select('*')
          .eq('machine_id', machineId)
          .order('timestamp', { ascending: false })
          .limit(1),
        supabase
          .from('predictions')
          .select('*')
          .eq('machine_id', machineId)
          .order('timestamp', { ascending: false })
          .limit(1),
        supabase
          .from('alerts')
          .select('*', { count: 'exact', head: true })
          .eq('machine_id', machineId)
          .ilike('status', 'active'),
      ]);

      const latestReading = (rRes.status === 'fulfilled' && rRes.value?.data?.[0]) || null;
      const latestPred = (pRes.status === 'fulfilled' && pRes.value?.data?.[0]) || null;
      const activeAlertsCount = (aRes.status === 'fulfilled' && aRes.value?.count) || 0;

      const now = Date.now();
      const isOnline = Boolean(
        latestReading && (now - new Date(latestReading.timestamp).getTime() <= 45000)
      );

      let health_status = 'Healthy';
      if (!latestPred) {
        health_status = 'No Data';
      } else if (latestPred.risk_category === 'Critical') {
        health_status = 'Critical Risk';
      } else if (latestPred.risk_category === 'High') {
        health_status = 'High Risk';
      } else if (latestPred.risk_category === 'Medium') {
        health_status = 'Attention Required';
      }

      return {
        ...data,
        id: data.machine_id,
        is_online: isOnline,
        status: isOnline ? 'ONLINE' : 'OFFLINE',
        last_telemetry_time: latestReading ? latestReading.timestamp : null,
        latest_reading: latestReading,
        latest_prediction: latestPred,
        health_status,
        active_alerts_count: activeAlertsCount,
      };
    } catch (err) {
      console.warn('Supabase fetchMachineDetail fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines/${encodeURIComponent(machineId)}`);
  if (!res.ok) throw new Error(`Failed to load machine: ${res.statusText}`);
  return res.json();
}

export async function createMachine(data) {
  const payload = {
    ...data,
    machine_id: String(data?.machine_id || '').trim().toUpperCase(),
    name: String(data?.name || '').trim(),
    location: String(data?.location || '').trim(),
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data: created, error } = await supabase
        .from('machines')
        .insert([payload])
        .select()
        .single();
      if (error) throw error;
      return created;
    } catch (err) {
      console.warn('Supabase createMachine fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to create machine: ${res.statusText}`);
  }
  return res.json();
}

export async function updateMachine(machineId, data) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: updated, error } = await supabase
        .from('machines')
        .update(data)
        .eq('machine_id', machineId)
        .select()
        .single();
      if (error) throw error;
      return updated;
    } catch (err) {
      console.warn('Supabase updateMachine fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines/${encodeURIComponent(machineId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to update machine: ${res.statusText}`);
  }
  return res.json();
}

export async function deleteMachine(machineId) {
  if (isSupabaseConfigured && supabase) {
    try {
      // Clean up all child dependencies first to guarantee constraint-free deletion
      await Promise.allSettled([
        supabase.from('incident_verifications').delete().eq('machine_id', machineId),
        supabase.from('incidents').delete().eq('machine_id', machineId),
        supabase.from('alerts').delete().eq('machine_id', machineId),
        supabase.from('predictions').delete().eq('machine_id', machineId),
        supabase.from('sensor_readings').delete().eq('machine_id', machineId),
        supabase.from('maintenance_logs').delete().eq('machine_id', machineId),
      ]);

      const { error } = await supabase
        .from('machines')
        .delete()
        .eq('machine_id', machineId);
      if (error) throw error;
      return { status: 'deleted', machine_id: machineId };
    } catch (err) {
      console.warn('Supabase deleteMachine fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines/${encodeURIComponent(machineId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed to delete machine: ${res.statusText}`);
  return res.json();
}

// -----------------------------------------------------------------------------
// TELEMETRY & PREDICTIONS
// -----------------------------------------------------------------------------

export async function fetchMachineTelemetry(machineId, limit = 60) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('sensor_readings')
        .select('*')
        .eq('machine_id', machineId)
        .order('timestamp', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data || []).reverse(); // chronological for charts
    } catch (err) {
      console.warn('Supabase fetchMachineTelemetry fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines/${encodeURIComponent(machineId)}/telemetry?limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load telemetry: ${res.statusText}`);
  const items = await res.json();
  return Array.isArray(items) ? [...items].reverse() : [];
}

export async function fetchMachinePredictions(machineId, limit = 30) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('predictions')
        .select('*')
        .eq('machine_id', machineId)
        .order('timestamp', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.warn('Supabase fetchMachinePredictions fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/machines/${encodeURIComponent(machineId)}/predictions?limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load predictions: ${res.statusText}`);
  return res.json();
}

// -----------------------------------------------------------------------------
// ALERTS & NOTIFICATIONS
// -----------------------------------------------------------------------------

export async function fetchAlerts(status = null, machineId = null) {
  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase.from('alerts').select('*').order('timestamp', { ascending: false });
      if (status && status !== 'all') {
        query = query.ilike('status', status);
      }
      if (machineId) {
        query = query.eq('machine_id', machineId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.warn('Supabase fetchAlerts fallback to API:', err);
    }
  }

  const params = new URLSearchParams();
  if (status && status !== 'all') params.append('status', status);
  if (machineId) params.append('machine_id', machineId);
  const res = await fetch(`${API_BASE}/alerts?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to load alerts: ${res.statusText}`);
  return res.json();
}

export async function updateAlertStatus(alertId, newStatus) {
  if (isSupabaseConfigured && supabase) {
    try {
      const updateData = { status: newStatus.toUpperCase() };
      if (newStatus.toUpperCase() === 'ACKNOWLEDGED') {
        updateData.acknowledged_at = new Date().toISOString();
      } else if (newStatus.toUpperCase() === 'RESOLVED') {
        updateData.resolved_at = new Date().toISOString();
      }
      const { data, error } = await supabase
        .from('alerts')
        .update(updateData)
        .eq('id', alertId)
        .select()
        .single();
      if (error) throw error;
      return data;
    } catch (err) {
      console.warn('Supabase updateAlertStatus fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/alerts/${alertId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: newStatus }),
  });
  if (!res.ok) throw new Error(`Failed to update alert: ${res.statusText}`);
  return res.json();
}

// -----------------------------------------------------------------------------
// INCIDENTS & AUTOMATED VERIFICATION
// -----------------------------------------------------------------------------

export async function fetchIncidents(status = null, machineId = null) {
  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase.from('incidents').select('*').order('created_at', { ascending: false });
      if (status && status !== 'all') {
        query = query.ilike('status', status);
      }
      if (machineId) {
        query = query.eq('machine_id', machineId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.warn('Supabase fetchIncidents fallback to API:', err);
    }
  }

  const params = new URLSearchParams();
  if (status && status !== 'all') params.append('status', status);
  if (machineId) params.append('machine_id', machineId);
  const res = await fetch(`${API_BASE}/incidents?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to load incidents: ${res.statusText}`);
  return res.json();
}

export async function getIncidentDetail(incidentId) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('incidents')
        .select('*')
        .eq('incident_id', incidentId)
        .single();
      if (error) throw error;
      return data;
    } catch (err) {
      console.warn('Supabase getIncidentDetail fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/incidents/${encodeURIComponent(incidentId)}`);
  if (!res.ok) throw new Error(`Failed to load incident: ${res.statusText}`);
  return res.json();
}

export async function updateIncidentStatus(incidentId, newStatus, operatorName = 'Operator') {
  if (isSupabaseConfigured && supabase) {
    try {
      const updateData = {
        status: newStatus,
        updated_at: new Date().toISOString(),
      };
      if (newStatus.toLowerCase() === 'acknowledged') {
        updateData.acknowledged_at = new Date().toISOString();
        updateData.acknowledged_by = operatorName;
      } else if (newStatus.toLowerCase() === 'resolved') {
        updateData.resolved_at = new Date().toISOString();
      }
      const { data, error } = await supabase
        .from('incidents')
        .update(updateData)
        .eq('incident_id', incidentId)
        .select()
        .single();
      if (error) throw error;
      return data;
    } catch (err) {
      console.warn('Supabase updateIncidentStatus fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/incidents/${encodeURIComponent(incidentId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: newStatus, operator_name: operatorName }),
  });
  if (!res.ok) throw new Error(`Failed to update incident: ${res.statusText}`);
  return res.json();
}

export async function recordMaintenance(data) {
  if (isSupabaseConfigured && supabase) {
    try {
      const nowIso = new Date().toISOString();
      const insertData = {
        machine_id: data.machine_id,
        incident_id: data.incident_id || null,
        action: data.action,
        technician: data.technician || 'System Operator',
        notes: data.notes || '',
        timestamp: nowIso,
        completed_at: nowIso,
      };

      const { data: createdLog, error } = await supabase
        .from('maintenance_logs')
        .insert([insertData])
        .select()
        .single();
      if (error) throw error;

      // If linked to an incident, advance incident status to "Verification Pending"
      if (data.incident_id) {
        await supabase
          .from('incidents')
          .update({
            status: 'Verification Pending',
            updated_at: nowIso,
          })
          .eq('incident_id', data.incident_id);

        // Create initial verification session record
        await supabase
          .from('incident_verifications')
          .insert([{
            incident_id: data.incident_id,
            machine_id: data.machine_id,
            maintenance_log_id: createdLog.id,
            status: 'IN_PROGRESS',
            consecutive_healthy_count: 0,
            required_healthy_count: 3,
            verification_timestamp: nowIso,
            evidence: `Maintenance logged by ${insertData.technician}: '${insertData.action}'. Awaiting 3 consecutive healthy cycles.`,
            supporting_telemetry_ids: '[]',
            evaluated_predictions: '{}',
            notes: insertData.notes,
          }]);
      }

      return createdLog;
    } catch (err) {
      console.warn('Supabase recordMaintenance fallback to API:', err);
    }
  }

  const url = data.incident_id
    ? `${API_BASE}/incidents/${encodeURIComponent(data.incident_id)}/maintenance`
    : `${API_BASE}/maintenance`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Failed to record maintenance: ${res.statusText}`);
  return res.json();
}

export async function fetchMaintenanceLogs(machineId = null) {
  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase.from('maintenance_logs').select('*').order('timestamp', { ascending: false });
      if (machineId) {
        query = query.eq('machine_id', machineId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.warn('Supabase fetchMaintenanceLogs fallback to API:', err);
    }
  }

  const params = machineId ? `?machine_id=${encodeURIComponent(machineId)}` : '';
  const res = await fetch(`${API_BASE}/maintenance${params}`);
  if (!res.ok) throw new Error(`Failed to load maintenance logs: ${res.statusText}`);
  return res.json();
}

export async function fetchVerifications(incidentId) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('incident_verifications')
        .select('*')
        .eq('incident_id', incidentId)
        .order('verification_timestamp', { ascending: false });
      if (error) throw error;
      return data || [];
    } catch (err) {
      console.warn('Supabase fetchVerifications fallback to API:', err);
    }
  }

  const res = await fetch(`${API_BASE}/incidents/${encodeURIComponent(incidentId)}/verifications`);
  if (!res.ok) throw new Error(`Failed to load verifications: ${res.statusText}`);
  return res.json();
}

// -----------------------------------------------------------------------------
// SYSTEM STATUS & MODEL HEALTH
// -----------------------------------------------------------------------------

export async function checkBackendHealth() {
  let localBackend = { status: 'down' };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${API_BASE}/health`, { signal: controller.signal });
    clearTimeout(timer);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      localBackend = await res.json();
    }
  } catch {
    localBackend = { status: 'down' };
  }

  // Ping Supabase Cloud directly from browser
  let supabaseConnected = false;
  let supabasePingMs = null;
  let supabaseRowCount = 0;
  if (isSupabaseConfigured && supabase) {
    try {
      const t0 = performance.now();
      const { count, error } = await supabase
        .from('machines')
        .select('*', { count: 'exact', head: true });
      if (!error) {
        supabaseConnected = true;
        supabasePingMs = Math.max(1, Math.round(performance.now() - t0));
        supabaseRowCount = count || 0;
      }
    } catch (err) {
      console.warn('Supabase ping check error:', err);
    }
  }

  const isHealthy = localBackend.status === 'healthy' || supabaseConnected;

  return {
    ...localBackend,
    backendOnline: localBackend.status === 'healthy',
    supabaseConnected,
    supabasePingMs,
    supabaseRowCount,
    database_type: supabaseConnected ? 'PostgreSQL' : (localBackend.database_type || 'Unknown'),
    database: supabaseConnected ? 'postgresql_connected' : (localBackend.database || 'offline'),
    status: isHealthy ? 'healthy' : 'down',
  };
}

export async function fetchModelStatus() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${API_BASE}/ml/models/status`, { signal: controller.signal });
    clearTimeout(timer);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return await res.json();
    }
    return { loaded: false };
  } catch {
    return { loaded: false };
  }
}

export async function fetchMLModelsStatus() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${API_BASE}/ml/models/status`, { signal: controller.signal });
    clearTimeout(timer);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return await res.json();
    }
    return { error: 'Backend in Cloud Standby' };
  } catch (err) {
    return { error: err.message };
  }
}

export async function fetchMLMetadata() {
  const res = await fetch(`${API_BASE}/ml/models/metadata`);
  if (!res.ok) throw new Error(`Failed to load ML metadata: ${res.statusText}`);
  return res.json();
}

export async function fetchMLEvaluations() {
  const res = await fetch(`${API_BASE}/ml/models/evaluations`);
  if (!res.ok) throw new Error(`Failed to load ML evaluations: ${res.statusText}`);
  return res.json();
}
