import React, { useState, useEffect } from 'react';
import { ACTIVIDADES_CHECKLIST_CATALOGO, esServicioConTV } from '../utils/checklistStorage';
import WifiHeatmapCard from './WifiHeatmapCard';

const MOTIVOS_NO_PASA_CHECKLIST = [
  'Potencia incorrecta o fuera de norma',
  'Evidencia fotográfica incompleta o ilegible',
  'Configuración incompleta (DNS / WiFi / SSID)',
  'Mala ubicación de router o falta cableado',
  'Materiales o series mal registrados',
  'Observación técnica pobre o inconsistente',
  'Falta confirmación o firma válida del cliente',
  'Otro motivo técnico',
];

function ChecklistDigitalModal({ idVisita, token, user, onClose, onSavedSupervisor, hasNext, onSaveAndNext }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [obsSupervisor, setObsSupervisor] = useState('');
  const [estadoCalidad, setEstadoCalidad] = useState('APROBADO');
  const [motivoNoPasa, setMotivoNoPasa] = useState(MOTIVOS_NO_PASA_CHECKLIST[0]);
  const [savingSup, setSavingSup] = useState(false);
  const [supMsg, setSupMsg] = useState('');

  let roleFromToken = '';
  try {
    if (token && token.includes('.')) {
      const payload = JSON.parse(atob(token.split('.')[1]));
      roleFromToken = payload?.role || payload?.rol || '';
    }
  } catch (_) {}
  const userRole = String(user?.rol || user?.role || user?.user_role || roleFromToken || '').toUpperCase();
  const canEditSupervisor = ['ADMIN', 'ASESOR', 'CALIDAD', 'AUDITOR', 'SUPERVISOR_ATC', 'ATC_AUDITOR'].includes(userRole);

  useEffect(() => {
    if (!idVisita) return;
    let cancelled = false;
    const fetchDetalle = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/visitas/${idVisita}/checklist_digital`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!cancelled) {
          if (res.ok && json.status === 'success') {
            setData(json);
            setObsSupervisor(json.visita?.observacion_supervisor || '');
            const estActual = (json.visita?.estado_calidad_checklist || 'PENDIENTE').toUpperCase();
            setEstadoCalidad(estActual === 'PENDIENTE' ? 'APROBADO' : estActual);
            setMotivoNoPasa(json.visita?.motivo_no_pasa_checklist || MOTIVOS_NO_PASA_CHECKLIST[0]);
            setSupMsg('');
          } else {
            setError(json.message || 'No se pudo cargar el Checklist Digital.');
          }
        }
      } catch (e) {
        if (!cancelled) setError('Error de conexión cargando el Checklist Digital.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchDetalle();
    return () => {
      cancelled = true;
    };
  }, [idVisita, token]);

  const guardarObsSupervisor = async (irSiguiente = false) => {
    if (estadoCalidad === 'NO_PASA' && !motivoNoPasa) {
      setSupMsg('⚠️ Selecciona el motivo de rechazo.');
      return;
    }
    if (estadoCalidad === 'NO_PASA' && !obsSupervisor.trim()) {
      setSupMsg('⚠️ Escribe un comentario explicando la observación de rechazo.');
      return;
    }
    setSavingSup(true);
    setSupMsg('');
    try {
      const res = await fetch(`/api/visitas/${idVisita}/observacion_supervisor`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          observacion_supervisor: obsSupervisor,
          estado_calidad_checklist: estadoCalidad,
          motivo_no_pasa_checklist: estadoCalidad === 'APROBADO' ? null : motivoNoPasa,
        }),
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        setSupMsg(`✓ Revisión (${estadoCalidad}) guardada por ${json.supervisor_reviso}`);
        setData((prev) =>
          prev
            ? {
                ...prev,
                visita: {
                  ...prev.visita,
                  observacion_supervisor: obsSupervisor,
                  estado_calidad_checklist: estadoCalidad,
                  motivo_no_pasa_checklist: estadoCalidad === 'APROBADO' ? null : motivoNoPasa,
                  supervisor_reviso: json.supervisor_reviso,
                  fecha_revision_supervisor: json.fecha_revision_supervisor,
                },
              }
            : prev
        );
        if (typeof onSavedSupervisor === 'function') onSavedSupervisor();
        if (irSiguiente && typeof onSaveAndNext === 'function') {
          onSaveAndNext();
        }
      } else {
        setSupMsg(`⚠️ ${json.message || 'Error al guardar'}`);
      }
    } catch (e) {
      setSupMsg('⚠️ Error de red al guardar revisión.');
    } finally {
      setSavingSup(false);
    }
  };

  if (!idVisita) return null;

  const v = data?.visita || {};
  const ck = v.checklist_parsed || {};
  const wifiZonas = ck.wifi_zonas || [];
  const actividades = ck.actividades || {};
  const catvChecks = ck.catv_checks || {};
  const smartChecks = ck.smart_home_checks || {};
  const showCatv = esServicioConTV(v.servicio || v.producto) || Object.values(catvChecks).some(Boolean);
  const materiales = data?.materiales_usados || [];
  const autorizaciones = data?.autorizaciones_potencia || [];
  const historialPrevio = data?.historial_previo || [];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.78)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--card-bg, #ffffff)',
          color: 'var(--text-main, #0f172a)',
          borderRadius: '18px',
          width: '100%',
          maxWidth: '940px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
          border: '1px solid var(--border-color, #e2e8f0)',
        }}
      >
        {/* Top bar */}
        <div
          style={{
            padding: '16px 22px',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
            color: 'white',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '0.74rem', opacity: 0.85, fontWeight: 700, letterSpacing: '0.8px' }}>
              FUTURITY • CHECKLIST TÉCNICO DIGITAL
            </div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900 }}>
              Orden N° VT-{idVisita} {v.cliente ? `— ${v.cliente}` : ''}
            </h3>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await fetch(`/api/visitas/${idVisita}/checklist_pdf`, {
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (!res.ok) return;
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `Checklist_VT-${idVisita}.pdf`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 4000);
                } catch (_) {}
              }}
              style={{
                background: '#b91c1c',
                color: 'white',
                border: '1px solid #ef4444',
                padding: '7px 12px',
                borderRadius: '8px',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              <i className="fa-solid fa-file-pdf"></i> PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                background: 'rgba(255,255,255,0.16)',
                color: 'white',
                border: '1px solid rgba(255,255,255,0.25)',
                padding: '7px 12px',
                borderRadius: '8px',
                fontWeight: 700,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              <i className="fa-solid fa-print"></i> Imprimir
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'rgba(255,255,255,0.16)',
                color: 'white',
                border: 'none',
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                fontSize: '1.1rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '50px 0', color: 'var(--sidebar-text)' }}>
              <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '2rem', color: '#0284c7', marginBottom: '10px' }}></i>
              <p style={{ margin: 0, fontWeight: 700 }}>Cargando Checklist Digital...</p>
            </div>
          ) : error ? (
            <div style={{ padding: '20px', background: 'rgba(239,68,68,0.1)', color: '#ef4444', borderRadius: '12px', fontWeight: 700 }}>
              {error}
            </div>
          ) : (
            <>
              {/* Semáforo Automático de Pre-Validación Técnica */}
              {v.semaforo && (
                <div
                  style={{
                    background:
                      v.semaforo.nivel === 'ROJO'
                        ? 'rgba(239, 68, 68, 0.1)'
                        : v.semaforo.nivel === 'AMARILLO'
                        ? 'rgba(245, 158, 11, 0.1)'
                        : 'rgba(16, 185, 129, 0.1)',
                    border: `1.5px solid ${
                      v.semaforo.nivel === 'ROJO'
                        ? '#ef4444'
                        : v.semaforo.nivel === 'AMARILLO'
                        ? '#f59e0b'
                        : '#10b981'
                    }`,
                    borderRadius: '12px',
                    padding: '10px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 900,
                        color:
                          v.semaforo.nivel === 'ROJO'
                            ? '#dc2626'
                            : v.semaforo.nivel === 'AMARILLO'
                            ? '#d97706'
                            : '#059669',
                      }}
                    >
                      {v.semaforo.nivel === 'ROJO' ? '🔴' : v.semaforo.nivel === 'AMARILLO' ? '🟡' : '🟢'} Pre-validación automática: {v.semaforo.label}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-main)', marginTop: '2px' }}>
                      {(v.semaforo.alertas || []).join(' • ')}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '8px',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      background:
                        v.estado_calidad_checklist === 'APROBADO'
                          ? '#10b981'
                          : v.estado_calidad_checklist === 'APROBADO_OBS'
                          ? '#f59e0b'
                          : v.estado_calidad_checklist === 'NO_PASA'
                          ? '#ef4444'
                          : '#64748b',
                      color: 'white',
                    }}
                  >
                    Estado actual: {v.estado_calidad_checklist || 'PENDIENTE'}
                  </span>
                </div>
              )}

              {/* 1. Datos Generales */}
              <div style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '0.82rem' }}>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Contrato N°:</span> <strong>#{v.contrato || 'S/C'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Fecha:</span> <strong>{v.fecha_programada || '—'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Servicio:</span> <strong>{v.servicio || v.producto || '—'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Tipo Gestión:</span> <strong>{v.es_instalacion ? 'INSTALACIÓN' : (v.problema || 'VISITA TÉCNICA')}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Solicitante:</span> <strong>{v.creado_por || v.vendedor || 'Call Center'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Sector / Zona:</span> <strong>{v.sector || '—'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Técnico 1:</span> <strong>{v.tecnico_principal || '—'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Técnico 2:</span> <strong>{v.tecnico_apoyo || 'N/A'}</strong></div>
                </div>
                {v.observacion_callcenter && (
                  <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px dashed var(--border-color)', fontSize: '0.8rem' }}>
                    <strong style={{ color: 'var(--sidebar-text)' }}>Observación Call Center:</strong> {v.observacion_callcenter}
                  </div>
                )}
              </div>

              {/* Historial previo */}
              {historialPrevio.length > 0 && (
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '12px' }}>
                  <strong style={{ fontSize: '0.8rem', display: 'block', marginBottom: '6px', color: 'var(--sidebar-text)' }}>
                    HISTORIAL DE SOPORTE TÉCNICO PREVIO (Últimas {historialPrevio.length})
                  </strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.78rem' }}>
                    {historialPrevio.map((h) => (
                      <div key={h.id_visita} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', padding: '4px 8px', background: 'var(--profile-bg)', borderRadius: '6px' }}>
                        <span><strong>{h.fecha_programada}</strong> (VT-{h.id_visita}) — {h.tecnico_principal}</span>
                        <span style={{ color: 'var(--sidebar-text)' }}>{h.problema} {h.solucion_tecnico ? `→ ${h.solucion_tecnico}` : ''}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Conectividad, Equipos y WiFi */}
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '0.86rem', color: '#0284c7', fontWeight: 900 }}>
                  CONECTIVIDAD, EQUIPOS Y WIFI DEL CLIENTE
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', fontSize: '0.8rem' }}>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>ONU / ONT:</span> <strong>{v.modelo_onu || 'N/D'}</strong> {v.numero_serie_onu ? `(${v.numero_serie_onu})` : ''}</div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Router Principal:</span> <strong>{v.modelo_router || 'N/D'}</strong> {v.numero_serie_router ? `(${v.numero_serie_router})` : ''}</div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Red Mesh:</span> <strong>{v.router_secundario ? `Sí (${v.router_secundario} • ${v.tipo_mesh || ''})` : 'No'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>IP Designada:</span> <strong>{v.info_ip || 'Dinámica / N/D'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>Nombre WiFi (SSID):</span> <strong>{v.ssid_wifi || 'N/D'}</strong></div>
                  <div><span style={{ color: 'var(--sidebar-text)' }}>DNS Primario / Sec.:</span> <strong>{v.dns_primario || '—'} / {v.dns_secundario || '—'}</strong></div>
                </div>

                {wifiZonas.length > 0 && (
                  <WifiHeatmapCard
                    wifiZonas={wifiZonas}
                    titulo={`Mapa de Cobertura WiFi por Pisos${ck.mapa_wifi_meta?.duracion_recorrido_seg ? ` (${ck.mapa_wifi_meta.duracion_recorrido_seg}s de recorrido)` : ''}`}
                    dark={false}
                  />
                )}
              </div>

              {/* 3. Potencias Última Milla + Autorizaciones + Materiales */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
                {/* Última Milla */}
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <h4 style={{ margin: 0, fontSize: '0.84rem', color: '#0284c7', fontWeight: 900 }}>ÚLTIMA MILLA (ÓPTICA)</h4>
                    {v.potencia_fuera_rango === 1 && (
                      <span style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', padding: '2px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 900 }}>
                        ⚠️ FUERA DE RANGO (OTP)
                      </span>
                    )}
                  </div>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '6px 0' }}>Caja NAP</td>
                        <td style={{ padding: '6px 0', fontWeight: 800, textAlign: 'right' }}>{v.potencia_nap_dbm !== null && v.potencia_nap_dbm !== undefined ? `${v.potencia_nap_dbm} dBm` : '—'}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right', width: '44px' }}>{v.potencia_nap_ok ? '✅' : '—'}</td>
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '6px 0' }}>Conector Domicilio</td>
                        <td style={{ padding: '6px 0', fontWeight: 800, textAlign: 'right' }}>{v.potencia_conector_dbm !== null && v.potencia_conector_dbm !== undefined ? `${v.potencia_conector_dbm} dBm` : '—'}</td>
                        <td style={{ padding: '6px 0', textAlign: 'right' }}>{v.potencia_conector_ok ? '✅' : '—'}</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '6px 0' }}>Equipo ONU (RX / TX)</td>
                        <td style={{ padding: '6px 0', fontWeight: 800, textAlign: 'right' }}>
                          {v.potencia_onu_rx_dbm !== null && v.potencia_onu_rx_dbm !== undefined ? `${v.potencia_onu_rx_dbm}` : '—'} / {v.potencia_onu_tx_dbm !== null && v.potencia_onu_tx_dbm !== undefined ? `${v.potencia_onu_tx_dbm} dBm` : '—'}
                        </td>
                        <td style={{ padding: '6px 0', textAlign: 'right' }}>{v.potencia_onu_ok ? '✅' : '—'}</td>
                      </tr>
                    </tbody>
                  </table>

                  {autorizaciones.length > 0 && (
                    <div style={{ marginTop: '10px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', borderRadius: '8px', padding: '8px', fontSize: '0.74rem' }}>
                      <strong>Autorización OTP:</strong> {autorizaciones[0].motivo_excepcion} • Estado: <strong>{autorizaciones[0].estado}</strong> {autorizaciones[0].aprobado_por ? `• Aprobó: ${autorizaciones[0].aprobado_por}` : ''}
                    </div>
                  )}
                </div>

                {/* Materiales */}
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px' }}>
                  <h4 style={{ margin: '0 0 8px 0', fontSize: '0.84rem', color: '#0284c7', fontWeight: 900 }}>MATERIALES UTILIZADOS</h4>
                  {materiales.length === 0 ? (
                    <span style={{ fontSize: '0.78rem', color: 'var(--sidebar-text)', fontStyle: 'italic' }}>Sin materiales registrados.</span>
                  ) : (
                    <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                      <tbody>
                        {materiales.map((m, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid var(--border-color)' }}>
                            <td style={{ padding: '5px 0' }}>
                              <div style={{ fontWeight: 700 }}>{m.nombre_material}</div>
                              <small style={{ color: 'var(--sidebar-text)' }}>{m.categoria}</small>
                            </td>
                            <td style={{ padding: '5px 0', fontWeight: 900, textAlign: 'right' }}>
                              {m.cantidad_usada} {m.unidad_medida}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* 4. CATV & Smart Home (si aplica) */}
              {(showCatv || ck.aplica_smart_home) && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
                  {showCatv && (
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '12px', fontSize: '0.78rem' }}>
                      <strong style={{ display: 'block', marginBottom: '6px', color: '#d97706' }}>📺 CATV EN FIBRA Y HFC</strong>
                      <div>{catvChecks.senal_tvs ? '✅' : '⬜'} Señal correcta en todas las TV's</div>
                      <div>{catvChecks.conectores_rg6 ? '✅' : '⬜'} Conectores RG6 correctos</div>
                      <div>{catvChecks.distribucion_tvs ? '✅' : '⬜'} Distribución correcta para TV's</div>
                      <div>{catvChecks.grilla_canales ? '✅' : '⬜'} Entrega de grilla de canales</div>
                    </div>
                  )}
                  {ck.aplica_smart_home && (
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '12px', fontSize: '0.78rem' }}>
                      <strong style={{ display: 'block', marginBottom: '6px', color: '#059669' }}>🏠 SMART HOME</strong>
                      <div>{smartChecks.pruebas_funcionamiento ? '✅' : '⬜'} Pruebas de funcionamiento correcto</div>
                      <div>{smartChecks.senal_wifi_adecuada ? '✅' : '⬜'} Señal WiFi adecuada</div>
                      <div>{smartChecks.equipos_perfectas_condiciones ? '✅' : '⬜'} Equipos en perfectas condiciones</div>
                    </div>
                  )}
                </div>
              )}

              {/* 5. Actividades Checklist */}
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px' }}>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '0.84rem', color: '#0284c7', fontWeight: 900 }}>
                  ACTIVIDADES VERIFICADAS POR EL TÉCNICO
                </h4>
                <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--profile-bg)', textAlign: 'left' }}>
                      <th style={{ padding: '7px 8px' }}>Actividad</th>
                      <th style={{ padding: '7px 8px', textAlign: 'center', width: '70px' }}>Estado</th>
                      <th style={{ padding: '7px 8px', width: '32%' }}>Observaciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ACTIVIDADES_CHECKLIST_CATALOGO.map((act) => {
                      const ans = actividades[act.num] || actividades[String(act.num)] || {};
                      const resp = ans.respuesta || (act.autoPorApp ? 'SI' : '—');
                      const esAlerta = resp === act.alertaSi;
                      return (
                        <tr key={act.num} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '6px 8px' }}><strong>{act.num}.</strong> {act.texto}</td>
                          <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 900, color: resp === '—' ? 'var(--sidebar-text)' : esAlerta ? '#d97706' : '#059669' }}>
                            {resp}
                          </td>
                          <td style={{ padding: '6px 8px', color: 'var(--sidebar-text)' }}>{ans.observacion || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* 6. Solución, Observación Técnico, Evidencias y Firma */}
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '0.82rem' }}>
                  <strong>🛠️ Solución Aplicada:</strong> {v.solucion_tecnico || '—'}
                </div>
                <div style={{ fontSize: '0.82rem', whiteSpace: 'pre-wrap', background: 'var(--profile-bg)', padding: '10px', borderRadius: '8px' }}>
                  <strong style={{ display: 'block', marginBottom: '4px' }}>📝 Observaciones y Recomendaciones del Técnico:</strong>
                  {v.observacion_tecnico || '—'}
                </div>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {v.foto_equipos && (
                    <img
                      src={`/static/uploads/${v.foto_equipos}`}
                      alt="Equipos"
                      onClick={() => window.open(`/static/uploads/${v.foto_equipos}`)}
                      style={{ height: '90px', borderRadius: '8px', border: '1px solid var(--border-color)', cursor: 'pointer' }}
                    />
                  )}
                  {v.foto_equipos_2 && (
                    <img
                      src={`/static/uploads/${v.foto_equipos_2}`}
                      alt="Equipos 2"
                      onClick={() => window.open(`/static/uploads/${v.foto_equipos_2}`)}
                      style={{ height: '90px', borderRadius: '8px', border: '1px solid var(--border-color)', cursor: 'pointer' }}
                    />
                  )}
                  {v.firma_cliente && !String(v.firma_cliente).startsWith('SIN_FIRMA') && (
                    <img
                      src={`/static/uploads/${v.firma_cliente}`}
                      alt="Firma"
                      onClick={() => window.open(`/static/uploads/${v.firma_cliente}`)}
                      style={{ height: '80px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'white', padding: '4px', cursor: 'pointer' }}
                    />
                  )}
                  {v.firma_cliente && String(v.firma_cliente).startsWith('SIN_FIRMA') && (
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#d97706' }}>{v.firma_cliente}</span>
                  )}
                </div>
              </div>

              {/* 7. Dictamen de Calidad y Observaciones del Supervisor */}
              <div style={{ background: 'rgba(2, 132, 199, 0.06)', border: '1.5px solid rgba(2, 132, 199, 0.3)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  <strong style={{ fontSize: '0.84rem', color: '#0284c7' }}>👮 DICTAMEN Y OBSERVACIONES DEL SUPERVISOR</strong>
                  {v.supervisor_reviso && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--sidebar-text)' }}>
                      Última revisión: <strong>{v.supervisor_reviso}</strong> ({v.fecha_revision_supervisor || ''})
                    </span>
                  )}
                </div>

                {canEditSupervisor && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                    {[
                      { id: 'APROBADO', label: '✅ Pasa Calidad', color: '#059669', bg: 'rgba(16, 185, 129, 0.16)' },
                      { id: 'APROBADO_OBS', label: '⚠️ Pasa con Obs.', color: '#d97706', bg: 'rgba(245, 158, 11, 0.16)' },
                      { id: 'NO_PASA', label: '❌ No Pasa Calidad', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.16)' },
                    ].map((opt) => {
                      const active = estadoCalidad === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEstadoCalidad(opt.id)}
                          style={{
                            padding: '9px 8px',
                            borderRadius: '9px',
                            border: active ? `2px solid ${opt.color}` : '1px solid var(--border-color)',
                            background: active ? opt.bg : 'var(--card-bg)',
                            color: active ? opt.color : 'var(--sidebar-text)',
                            fontWeight: 900,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {canEditSupervisor && (estadoCalidad === 'NO_PASA' || estadoCalidad === 'APROBADO_OBS') && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>
                      Motivo estandarizado {estadoCalidad === 'NO_PASA' ? '(Obligatorio)' : '(Opcional)'}:
                    </label>
                    <select
                      value={motivoNoPasa}
                      onChange={(e) => setMotivoNoPasa(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--card-bg)',
                        color: 'var(--text-main)',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                      }}
                    >
                      {MOTIVOS_NO_PASA_CHECKLIST.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                )}

                <textarea
                  value={obsSupervisor}
                  onChange={(e) => setObsSupervisor(e.target.value)}
                  readOnly={!canEditSupervisor}
                  rows={2}
                  placeholder={estadoCalidad === 'NO_PASA' ? 'Detalla qué debe corregir o reforzar el técnico (obligatorio)...' : 'Comentario opcional de revisión del supervisor...'}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--card-bg)',
                    color: 'var(--text-main)',
                    fontSize: '0.82rem',
                    boxSizing: 'border-box',
                  }}
                />
                {canEditSupervisor && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: supMsg.startsWith('⚠️') ? '#dc2626' : '#059669' }}>{supMsg}</span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={savingSup}
                        onClick={() => guardarObsSupervisor(false)}
                        style={{
                          background: 'var(--card-bg)',
                          color: '#0284c7',
                          border: '1px solid #0284c7',
                          padding: '8px 14px',
                          borderRadius: '8px',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                        }}
                      >
                        {savingSup ? 'Guardando...' : '💾 Guardar Revisión'}
                      </button>
                      {hasNext && (
                        <button
                          type="button"
                          disabled={savingSup}
                          onClick={() => guardarObsSupervisor(true)}
                          style={{
                            background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                            color: 'white',
                            border: 'none',
                            padding: '8px 16px',
                            borderRadius: '8px',
                            fontWeight: 900,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                          }}
                        >
                          {savingSup ? 'Guardando...' : 'Guardar y Siguiente →'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default ChecklistDigitalModal;
