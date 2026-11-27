-- ==============================================================================
-- Migration 003: Idempotent Industrial Fleet Baseline Seed
-- Target: Supabase PostgreSQL
-- ==============================================================================

INSERT INTO machines (machine_id, name, machine_type, location, description, type_variant, status)
VALUES
    (
        'CNC-001',
        'Simulated CNC Milling Machine',
        'CNC Mill',
        'Bay 1 - Precision Milling Cell',
        '3-axis precision milling machine instrumented with AI4I physical telemetry sensors.',
        'M',
        'ONLINE'
    ),
    (
        'CNC-101',
        '5-Axis Vertical Machining Center',
        'CNC Mill',
        'Bay A - Precision Machining Cell',
        '5-axis vertical machining center for titanium aerostructure components.',
        'M',
        'ONLINE'
    ),
    (
        'LATHE-201',
        'Precision CNC Turning Center',
        'CNC Lathe',
        'Bay B - Turning Cell 1',
        'High-torque slant-bed CNC turning center for continuous shaft machining.',
        'M',
        'ONLINE'
    ),
    (
        'DRILL-301',
        'High-Speed CNC Drilling & Tapping Unit',
        'CNC Drilling Machine',
        'Bay B - Holemaking Cell 2',
        'Automated multi-spindle CNC drilling and precision tapping station.',
        'L',
        'ONLINE'
    ),
    (
        'GRIND-401',
        'CNC Rotary Surface Grinder',
        'Surface Grinder',
        'Bay C - Finishing Cell 1',
        'Heavy-duty rotary surface grinder for hardened steel finishing passes.',
        'H',
        'ONLINE'
    ),
    (
        'ROUTER-501',
        'Industrial 3-Axis CNC Router Spindle',
        'CNC Router',
        'Bay C - Composite Milling Cell',
        'High-speed electric routing spindle for composite contouring.',
        'L',
        'ONLINE'
    )
ON CONFLICT (machine_id) DO UPDATE SET
    name = EXCLUDED.name,
    machine_type = EXCLUDED.machine_type,
    location = EXCLUDED.location,
    description = EXCLUDED.description,
    type_variant = EXCLUDED.type_variant,
    status = EXCLUDED.status,
    updated_at = NOW();
