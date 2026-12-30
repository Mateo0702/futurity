import React, { useState, useEffect } from 'react';
import ChecklistDigitalModal from './ChecklistDigitalModal';
import { GlassStatsCard } from './ui/MotionPrimitives';

function RevisionChecklistsTab({ token, user }) {
  const getTodayStr = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const getYesterdayStr = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getTodayStr(d);
  };

  const [fechaInicio, setFechaInicio] = useState(getYesterdayStr());
  const [fechaFin, setFechaFin] = useState(getTodayStr());
  const [estadoRevision, setEstadoRevision] = useState('TODOS');
  const [semaforoFiltro, setSemaforoFiltro] = useState('TODOS');
  const [areaFiltro, setAreaFiltro] = useState('TODAS');
  const [tecnicoFiltro, setTecnicoFiltro] = useState('TODOS');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [kpis, setKpis] = useState({
    total_finalizadas: 0,
    pendientes: 0,
    revisados: 0,
    aprobados: 0,
    aprobados_obs: 0,
    no_pasa: 0,
    tasa_aprobacion_pct: 0,
    first_time_right_pct: 0,
    semaforo: { ROJO: 0, AMARILLO: 0, VERDE: 0 },
  });
  const [porTecnico, setPorTecnico] = useState([]);
  const [topMotivos, setTopMotivos] = useState([]);
  const [tecnicosDisponibles, setTecnicosDisponibles] = useState([]);
  const [checklists, setChecklists] = useState([]);

  // Modal de Checklist Digital con navegación en cola
  const [modalVisitaId, setModalVisitaId] = useState(null);
  const [batchLoading, setBatchLoading] = useState(false);

  const cargarRevisiones = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        estado_revision: estadoRevision,
        semaforo: semaforoFiltro,
        area: areaFiltro,
        tecnico: tecnicoFiltro,
        search,
      });
      const res = await fetch(`/api/calidad/checklists_revision?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setKpis(data.kpis || {});
        setPorTecnico(data.por_tecnico || []);
        setTopMotivos(data.top_motivos_rechazo || []);
        setTecnicosDisponibles(data.tecnicos_disponibles || []);
        setChecklists(data.checklists || []);
      } else {
        setError(data.message || 'No se pudo cargar la cola de revisión.');
      }
    } catch (e) {
      setError('Error de conexión al consultar checklists.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) cargarRevisiones();
  }, [token, fechaInicio, fechaFin, estadoRevision, semaforoFiltro, areaFiltro, tecnicoFiltro]);

  // Cola de pendientes ordenados para "Revisar Cola" y "Guardar y Siguiente"
  const colaPendientes = checklists.filter((c) => c.estado_calidad_checklist === 'PENDIENTE');
  const verdesPendientes = colaPendientes.filter((c) => c.semaforo?.nivel === 'VERDE');

  const getNextVisitaIdAfter = (currentId) => {
    const restPendientes = colaPendientes.filter((c) => c.id_visita !== currentId);
    if (restPendientes.length > 0) return restPendientes[0].id_visita;
    const idx = checklists.findIndex((c) => c.id_visita === currentId);
    if (idx >= 0 && idx + 1 < checklists.length) return checklists[idx + 1].id_visita;
    return null;
  };

  const nextIdForModal = modalVisitaId ? getNextVisitaIdAfter(modalVisitaId) : null;

  const aprobarVerdesEnLote = async () => {
    if (verdesPendientes.length === 0) return;
    const ok = window.confirm(
      `¿Aprobar automáticamente ${verdesPendientes.length} checklist(s) pendientes con semáforo 🟢 OK Automático?`
    );
    if (!ok) return;

    setBatchLoading(true);
    try {
      const res = await fetch('/api/calidad/checklists_aprobar_lote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ids: verdesPendientes.map((v) => v.id_visita),
          observacion_supervisor: 'Aprobado en lote por cumplimiento automático (Semáforo Verde).',
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        await cargarRevisiones();
      } else {
        alert(data.message || 'No se pudo aprobar en lote.');
      }
    } catch (e) {
      alert('Error de conexión aprobando lote.');
    } finally {
      setBatchLoading(false);
    }
  };

  const renderBadgeEstado = (est) => {
    if (est === 'APROBADO') {
      return <span style={{ padding: '4px 9px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.15)', color: '#059669', fontWeight: 900, fontSize: '0.72rem' }}>✅ Pasa Calidad</span>;
    }
    if (est === 'APROBADO_OBS') {
      return <span style={{ padding: '4px 9px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.16)', color: '#d97706', fontWeight: 900, fontSize: '0.72rem' }}>⚠️ Pasa c/ Obs.</span>;
    }
    if (est === 'NO_PASA') {
      return <span style={{ padding: '4px 9px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.15)', color: '#dc2626', fontWeight: 900, fontSize: '0.72rem' }}>❌ No Pasa</span>;
    }
    return <span style={{ padding: '4px 9px', borderRadius: '8px', background: 'rgba(100, 116, 139, 0.15)', color: '#64748b', fontWeight: 800, fontSize: '0.72rem' }}>🕒 Pendiente</span>;
  };

  const renderSemaforoChip = (sem) => {
    if (!sem) return null;
    const cfg =
      sem.nivel === 'ROJO'
        ? { icon: '🔴', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.12)' }
        : sem.nivel === 'AMARILLO'
        ? { icon: '🟡', color: '#d97706', bg: 'rgba(245, 158, 11, 0.12)' }
        : { icon: '🟢', color: '#059669', bg: 'rgba(16, 185, 129, 0.12)' };
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
        <span style={{ display: 'inline-block', width: 'fit-content', padding: '3px 8px', borderRadius: '6px', background: cfg.bg, color: cfg.color, fontWeight: 900, fontSize: '0.72rem' }}>
          {cfg.icon} {sem.label}
        </span>
        <small style={{ color: 'var(--sidebar-text)', fontSize: '0.7rem', lineHeight: 1.25 }}>
          {(sem.alertas || []).slice(0, 2).join(' • ')}
        </small>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ background: 'var(--card-bg)', padding: '20px 26px', borderRadius: '20px', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ background: 'rgba(2, 132, 199, 0.12)', color: '#0284c7', width: '48px', height: '48px', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem', flexShrink: 0 }}>
            <i className="fa-solid fa-clipboard-check"></i>
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900, color: 'var(--text-main)' }}>
              Revisión Técnica de Checklists (Calidad de Campo)
            </h2>
            <p style={{ margin: '3px 0 0 0', fontSize: '0.84rem', color: 'var(--sidebar-text)' }}>
              Evaluación técnica de potencias, evidencias y cumplimiento operativo (independiente de llamadas post-visita).
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {verdesPendientes.length > 0 && (
            <button
              type="button"
              disabled={batchLoading}
              onClick={aprobarVerdesEnLote}
              style={{
                background: 'rgba(16, 185, 129, 0.14)',
                color: '#059669',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                padding: '9px 14px',
                borderRadius: '10px',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              {batchLoading ? 'Aprobando...' : `✅ Aprobar ${verdesPendientes.length} Verde(s) OK`}
            </button>
          )}
          {colaPendientes.length > 0 && (
            <button
              type="button"
              onClick={() => setModalVisitaId(colaPendientes[0].id_visita)}
              style={{
                background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                color: 'white',
                border: 'none',
                padding: '10px 18px',
                borderRadius: '10px',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(2, 132, 199, 0.3)',
              }}
            >
              ▶ Revisar Cola Pendiente ({colaPendientes.length})
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '14px' }}>
        <GlassStatsCard style={{ padding: '16px', borderRadius: '16px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)', textTransform: 'uppercase' }}>Finalizadas / Pendientes</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--text-main)', marginTop: '4px' }}>
            {kpis.total_finalizadas} <span style={{ fontSize: '0.95rem', color: '#f59e0b' }}>({kpis.pendientes} pend.)</span>
          </div>
        </GlassStatsCard>

        <GlassStatsCard style={{ padding: '16px', borderRadius: '16px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)', textTransform: 'uppercase' }}>% Aprobación Calidad</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#10b981', marginTop: '4px' }}>
            {kpis.revisados > 0 ? `${kpis.tasa_aprobacion_pct}%` : '—'}
          </div>
          <small style={{ color: 'var(--sidebar-text)', fontSize: '0.72rem' }}>
            Limpios sin obs.: {kpis.revisados > 0 ? `${kpis.first_time_right_pct}%` : '—'}
          </small>
        </GlassStatsCard>

        <GlassStatsCard style={{ padding: '16px', borderRadius: '16px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)', textTransform: 'uppercase' }}>Revisados (Aprob / No Pasa)</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 900, marginTop: '4px', display: 'flex', gap: '10px', alignItems: 'baseline' }}>
            <span style={{ color: '#059669' }}>✅ {kpis.aprobados + kpis.aprobados_obs}</span>
            <span style={{ color: '#dc2626' }}>❌ {kpis.no_pasa}</span>
          </div>
        </GlassStatsCard>

        <GlassStatsCard style={{ padding: '16px', borderRadius: '16px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)', textTransform: 'uppercase' }}>Semáforo Automático</div>
          <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
            {[
              { id: 'ROJO', icon: '🔴', count: kpis.semaforo?.ROJO || 0, color: '#dc2626' },
              { id: 'AMARILLO', icon: '🟡', count: kpis.semaforo?.AMARILLO || 0, color: '#d97706' },
              { id: 'VERDE', icon: '🟢', count: kpis.semaforo?.VERDE || 0, color: '#059669' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSemaforoFiltro((prev) => (prev === s.id ? 'TODOS' : s.id))}
                style={{
                  border: semaforoFiltro === s.id ? `1.5px solid ${s.color}` : '1px solid var(--border-color)',
                  background: 'var(--profile-bg)',
                  borderRadius: '8px',
                  padding: '3px 8px',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  color: s.color,
                }}
              >
                {s.icon} {s.count}
              </button>
            ))}
          </div>
        </GlassStatsCard>
      </div>

      {/* Filtros */}
      <div style={{ background: 'var(--card-bg)', padding: '16px 20px', borderRadius: '16px', border: '1px solid var(--border-color)', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Desde:</label>
          <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Hasta:</label>
          <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Estado Revisión:</label>
          <select value={estadoRevision} onChange={(e) => setEstadoRevision(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700 }}>
            <option value="TODOS">Todos</option>
            <option value="PENDIENTE">🕒 Pendientes</option>
            <option value="APROBADO">✅ Pasa Calidad</option>
            <option value="APROBADO_OBS">⚠️ Pasa c/ Obs.</option>
            <option value="NO_PASA">❌ No Pasa Calidad</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Semáforo:</label>
          <select value={semaforoFiltro} onChange={(e) => setSemaforoFiltro(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700 }}>
            <option value="TODOS">Todos</option>
            <option value="ROJO">🔴 Crítico</option>
            <option value="AMARILLO">🟡 Con Novedades</option>
            <option value="VERDE">🟢 OK Automático</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Área:</label>
          <select value={areaFiltro} onChange={(e) => setAreaFiltro(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700 }}>
            <option value="TODAS">Todas</option>
            <option value="SOPORTE">Soporte</option>
            <option value="INSTALACIONES">Instalaciones</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Técnico:</label>
          <select value={tecnicoFiltro} onChange={(e) => setTecnicoFiltro(e.target.value)} style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700 }}>
            <option value="TODOS">Todos</option>
            {tecnicosDisponibles.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: '170px' }}>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)' }}>Buscar:</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && cargarRevisiones()}
            placeholder="VT, contrato, cliente..."
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', boxSizing: 'border-box' }}
          />
        </div>
        <button
          type="button"
          onClick={cargarRevisiones}
          style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '9px', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
        >
          Filtrar
        </button>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', color: '#dc2626', fontWeight: 700 }}>
          {error}
        </div>
      )}

      {/* Tabla de Cola de Revisión */}
      <div style={{ background: 'var(--card-bg)', borderRadius: '18px', border: '1px solid var(--border-color)', overflowX: 'auto', boxShadow: 'var(--shadow-sm)' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--sidebar-text)' }}>
            <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '1.6rem', color: '#0284c7' }}></i>
            <p style={{ margin: '8px 0 0 0', fontWeight: 700 }}>Cargando checklists para revisión...</p>
          </div>
        ) : checklists.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '45px', color: 'var(--sidebar-text)', fontStyle: 'italic' }}>
            No hay visitas finalizadas que coincidan con los filtros seleccionados.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
            <thead>
              <tr style={{ background: 'var(--profile-bg)', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ padding: '11px 12px' }}>Orden / Fecha</th>
                <th style={{ padding: '11px 12px' }}>Cliente / Servicio</th>
                <th style={{ padding: '11px 12px' }}>Técnico</th>
                <th style={{ padding: '11px 12px' }}>Semáforo Automático</th>
                <th style={{ padding: '11px 12px' }}>Potencias</th>
                <th style={{ padding: '11px 12px' }}>Dictamen Calidad</th>
                <th style={{ padding: '11px 12px', textAlign: 'right' }}>Acción</th>
              </tr>
            </thead>
            <tbody>
              {checklists.map((c) => (
                <tr key={c.id_visita} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '10px 12px' }}>
                    <strong style={{ color: 'var(--text-main)' }}>VT-{c.id_visita}</strong>
                    <div style={{ fontSize: '0.72rem', color: 'var(--sidebar-text)' }}>{c.fecha_programada}</div>
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>{c.cliente}</div>
                    <small style={{ color: 'var(--sidebar-text)' }}>
                      #{c.contrato || 'S/C'} • {c.servicio || c.producto || 'INTERNET'} {c.es_instalacion ? '(Instalación)' : ''}
                    </small>
                  </td>
                  <td style={{ padding: '10px 12px', fontWeight: 700 }}>{c.tecnico_responsable}</td>
                  <td style={{ padding: '10px 12px', maxWidth: '250px' }}>{renderSemaforoChip(c.semaforo)}</td>
                  <td style={{ padding: '10px 12px', fontSize: '0.74rem' }}>
                    {c.potencia_onu_rx_dbm !== null && c.potencia_onu_rx_dbm !== undefined ? (
                      <span style={{ fontWeight: 800, color: c.potencia_fuera_rango ? '#dc2626' : '#059669' }}>
                        RX {c.potencia_onu_rx_dbm} / TX {c.potencia_onu_tx_dbm ?? '—'}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--sidebar-text)' }}>—</span>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    {renderBadgeEstado(c.estado_calidad_checklist)}
                    {c.motivo_no_pasa_checklist && (
                      <div style={{ fontSize: '0.68rem', color: '#dc2626', marginTop: '3px', fontWeight: 700 }}>
                        {c.motivo_no_pasa_checklist}
                      </div>
                    )}
                    {c.supervisor_reviso && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--sidebar-text)', marginTop: '2px' }}>
                        Por: {c.supervisor_reviso}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => setModalVisitaId(c.id_visita)}
                      style={{
                        background: c.estado_calidad_checklist === 'PENDIENTE' ? '#0284c7' : 'var(--profile-bg)',
                        color: c.estado_calidad_checklist === 'PENDIENTE' ? 'white' : 'var(--text-main)',
                        border: c.estado_calidad_checklist === 'PENDIENTE' ? 'none' : '1px solid var(--border-color)',
                        padding: '7px 12px',
                        borderRadius: '8px',
                        fontWeight: 800,
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                      }}
                    >
                      {c.estado_calidad_checklist === 'PENDIENTE' ? '🔎 Revisar' : 'Ver / Editar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Tablas de Medición: Por Técnico & Top Motivos No Pasa */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div style={{ background: 'var(--card-bg)', borderRadius: '18px', border: '1px solid var(--border-color)', padding: '16px', boxShadow: 'var(--shadow-sm)' }}>
          <h4 style={{ margin: '0 0 10px 0', fontSize: '0.92rem', fontWeight: 900 }}>
            👷 Rendimiento Técnico de Checklists por Técnico
          </h4>
          {porTecnico.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--sidebar-text)' }}>Sin datos en el período.</p>
          ) : (
            <table style={{ width: '100%', fontSize: '0.76rem', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--sidebar-text)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>Técnico</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>Tot.</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>✅</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>⚠️</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>❌</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>% Pasa</th>
                </tr>
              </thead>
              <tbody>
                {porTecnico.map((t) => (
                  <tr key={t.tecnico} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '6px 4px', fontWeight: 800 }}>{t.tecnico}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'center' }}>{t.total}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'center', color: '#059669', fontWeight: 800 }}>{t.aprobados}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'center', color: '#d97706', fontWeight: 800 }}>{t.aprobados_obs}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'center', color: '#dc2626', fontWeight: 800 }}>{t.no_pasa}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 900, color: t.tasa_aprobacion_pct === null ? 'var(--sidebar-text)' : t.tasa_aprobacion_pct >= 85 ? '#059669' : '#dc2626' }}>
                      {t.tasa_aprobacion_pct !== null ? `${t.tasa_aprobacion_pct}%` : 'Pend.'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ background: 'var(--card-bg)', borderRadius: '18px', border: '1px solid var(--border-color)', padding: '16px', boxShadow: 'var(--shadow-sm)' }}>
          <h4 style={{ margin: '0 0 10px 0', fontSize: '0.92rem', fontWeight: 900 }}>
            ❌ Top Motivos de No Conformidad (No Pasa)
          </h4>
          {topMotivos.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--sidebar-text)', fontStyle: 'italic' }}>
              Sin rechazos registrados en este período.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {topMotivos.map((m) => {
                const maxC = topMotivos[0].cantidad || 1;
                const pct = Math.round((m.cantidad / maxC) * 100);
                return (
                  <div key={m.motivo}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 700, marginBottom: '3px' }}>
                      <span>{m.motivo}</span>
                      <span style={{ color: '#dc2626', fontWeight: 900 }}>{m.cantidad}</span>
                    </div>
                    <div style={{ height: '7px', background: 'var(--profile-bg)', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: '#ef4444', borderRadius: '999px' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {modalVisitaId && (
        <ChecklistDigitalModal
          idVisita={modalVisitaId}
          token={token}
          user={user}
          hasNext={!!nextIdForModal}
          onSaveAndNext={() => {
            if (nextIdForModal) setModalVisitaId(nextIdForModal);
            else setModalVisitaId(null);
          }}
          onSavedSupervisor={() => cargarRevisiones()}
          onClose={() => setModalVisitaId(null)}
        />
      )}
    </div>
  );
}

export default RevisionChecklistsTab;
