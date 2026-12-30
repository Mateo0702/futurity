import React, { useState, useEffect } from 'react';

function ExcepcionesPotenciaModal({ token, user, onClose, onVerChecklist }) {
  const today = new Date().toISOString().slice(0, 10);
  const firstDay = `${today.slice(0, 8)}01`;

  const [tab, setTab] = useState('pendientes'); // 'pendientes' | 'reporte'
  const [pendientes, setPendientes] = useState([]);
  const [excepciones, setExcepciones] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fechaInicio, setFechaInicio] = useState(firstDay);
  const [fechaFin, setFechaFin] = useState(today);
  const [otpGeneradoInfo, setOtpGeneradoInfo] = useState(null);

  const userRole = String(user?.rol || user?.role || user?.user_role || '').toUpperCase();
  const canAuthorizeOtp = userRole === 'ADMIN' || userRole === 'ASESOR';

  const cargarPendientes = async () => {
    if (!canAuthorizeOtp) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/autorizaciones_potencia/pendientes', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setPendientes(data.autorizaciones || []);
      }
    } catch (e) {
      console.error('Error cargando autorizaciones:', e);
    } finally {
      setLoading(false);
    }
  };

  const cargarReporte = async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/reportes/excepciones_potencia?fecha_inicio=${encodeURIComponent(fechaInicio)}&fecha_fin=${encodeURIComponent(fechaFin)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setExcepciones(data.excepciones || []);
      }
    } catch (e) {
      console.error('Error cargando reporte excepciones:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'pendientes') {
      if (canAuthorizeOtp) cargarPendientes();
      else setTab('reporte');
    } else {
      cargarReporte();
    }
  }, [tab]);

  const generarOtp = async (idVisita, motivo) => {
    if (!canAuthorizeOtp) return;
    try {
      const res = await fetch(`/api/admin/visita/${idVisita}/generar_otp_potencia`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ motivo_excepcion: motivo }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setOtpGeneradoInfo({
          idVisita,
          codigo: data.codigo_otp,
          motivo: data.motivo_excepcion,
        });
        cargarPendientes();
      } else {
        alert(data.message || 'No se pudo generar el OTP.');
      }
    } catch (e) {
      alert('Error de conexión generando OTP.');
    }
  };

  const rechazarOtp = async (idVisita) => {
    if (!canAuthorizeOtp) return;
    try {
      const res = await fetch(`/api/admin/visita/${idVisita}/rechazar_otp_potencia`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) cargarPendientes();
    } catch (_) {}
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(4px)',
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
          maxWidth: '920px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--border-color)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
        }}
      >
        <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900 }}>
              ⚡ Autorizaciones OTP y Excepciones de Potencia
            </h3>
            <small style={{ color: 'var(--sidebar-text)' }}>
              Solo ADMIN y ASESOR pueden aprobar cierres con potencia fuera de rango.
            </small>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: 'var(--sidebar-text)' }}>
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '8px', padding: '12px 22px', borderBottom: '1px solid var(--border-color)', background: 'var(--profile-bg)' }}>
          {canAuthorizeOtp && (
            <button
              type="button"
              onClick={() => setTab('pendientes')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: 'none',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
                background: tab === 'pendientes' ? '#f59e0b' : 'transparent',
                color: tab === 'pendientes' ? '#0f172a' : 'var(--sidebar-text)',
              }}
            >
              🔐 Solicitudes / OTP Activos ({pendientes.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('reporte')}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: 'none',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
              background: tab === 'reporte' ? '#0284c7' : 'transparent',
              color: tab === 'reporte' ? 'white' : 'var(--sidebar-text)',
            }}
          >
            📊 Reporte de Visitas Fuera de Rango
          </button>
        </div>

        <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {otpGeneradoInfo && (
            <div style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1.5px solid #10b981', borderRadius: '12px', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <div style={{ fontWeight: 900, color: '#059669', fontSize: '0.9rem' }}>
                  ✅ OTP Generado para VT-{otpGeneradoInfo.idVisita}: <span style={{ fontSize: '1.15rem', letterSpacing: '3px', background: '#059669', color: 'white', padding: '2px 10px', borderRadius: '6px' }}>{otpGeneradoInfo.codigo}</span>
                </div>
                <small style={{ color: 'var(--sidebar-text)' }}>Motivo: {otpGeneradoInfo.motivo} • Enviado también por Telegram.</small>
              </div>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(otpGeneradoInfo.codigo)}
                style={{ background: '#059669', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '8px', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}
              >
                Copiar Código
              </button>
            </div>
          )}

          {tab === 'pendientes' ? (
            loading ? (
              <div style={{ textAlign: 'center', padding: '30px' }}>Cargando solicitudes...</div>
            ) : pendientes.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--sidebar-text)', fontStyle: 'italic' }}>
                No hay solicitudes pendientes ni códigos OTP activos en este momento.
              </div>
            ) : (
              pendientes.map((a) => (
                <div key={a.id_autorizacion} style={{ border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px', background: 'var(--profile-bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ flex: 1, minWidth: '240px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <strong style={{ fontSize: '0.92rem' }}>VT-{a.id_visita} • {a.cliente}</strong>
                      <span style={{ padding: '2px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 900, background: a.estado === 'APROBADO' ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.2)', color: a.estado === 'APROBADO' ? '#059669' : '#d97706' }}>
                        {a.estado}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--sidebar-text)' }}>
                      Contrato #{a.contrato} • Técnico: <strong>{a.tecnico_solicita}</strong> • Sector: {a.sector || 'N/D'}
                    </div>
                    <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>
                      <strong>Motivo:</strong> {a.motivo_excepcion} {a.detalle_solicitud ? `(${a.detalle_solicitud})` : ''}
                    </div>
                    <div style={{ fontSize: '0.75rem', marginTop: '4px', color: '#dc2626', fontWeight: 700 }}>
                      NAP: {a.potencia_nap_dbm ?? '-'} dBm | Conector: {a.potencia_conector_dbm ?? '-'} dBm | ONU RX: {a.potencia_onu_rx_dbm ?? '-'} dBm | TX: {a.potencia_onu_tx_dbm ?? '-'} dBm
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    {a.estado === 'APROBADO' && a.codigo_otp ? (
                      <div style={{ textAlign: 'center', background: '#059669', color: 'white', padding: '6px 12px', borderRadius: '8px', fontWeight: 900, letterSpacing: '2px' }}>
                        {a.codigo_otp}
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => generarOtp(a.id_visita, a.motivo_excepcion)}
                          style={{ background: '#10b981', color: 'white', border: 'none', padding: '8px 14px', borderRadius: '8px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                        >
                          ✅ Aprobar y Generar OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => rechazarOtp(a.id_visita)}
                          style={{ background: '#ef4444', color: 'white', border: 'none', padding: '8px 12px', borderRadius: '8px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                        >
                          Rechazar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )
          ) : (
            <>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
                <span>a</span>
                <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-color)' }} />
                <button type="button" onClick={cargarReporte} style={{ background: '#0284c7', color: 'white', border: 'none', padding: '7px 14px', borderRadius: '8px', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}>
                  Buscar
                </button>
              </div>
              {loading ? (
                <div style={{ textAlign: 'center', padding: '30px' }}>Cargando reporte...</div>
              ) : excepciones.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--sidebar-text)', fontStyle: 'italic' }}>
                  No hay visitas registradas fuera de rango en este período.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--profile-bg)', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>
                      <th style={{ padding: '8px' }}>Visita / Fecha</th>
                      <th style={{ padding: '8px' }}>Cliente</th>
                      <th style={{ padding: '8px' }}>Técnico</th>
                      <th style={{ padding: '8px' }}>Potencias (dBm)</th>
                      <th style={{ padding: '8px' }}>Motivo / Aprobó</th>
                      <th style={{ padding: '8px', textAlign: 'right' }}>Checklist</th>
                    </tr>
                  </thead>
                  <tbody>
                    {excepciones.map((ex) => (
                      <tr key={ex.id_visita} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '8px' }}>
                          <strong>VT-{ex.id_visita}</strong>
                          <div style={{ color: 'var(--sidebar-text)' }}>{ex.fecha_programada}</div>
                        </td>
                        <td style={{ padding: '8px' }}>
                          <div style={{ fontWeight: 700 }}>{ex.cliente}</div>
                          <small style={{ color: 'var(--sidebar-text)' }}>#{ex.contrato} • {ex.sector}</small>
                        </td>
                        <td style={{ padding: '8px' }}>{ex.tecnico_cierre || ex.tecnico_principal}</td>
                        <td style={{ padding: '8px', color: '#dc2626', fontWeight: 700 }}>
                          RX: {ex.potencia_onu_rx_dbm ?? '-'} | TX: {ex.potencia_onu_tx_dbm ?? '-'} | NAP: {ex.potencia_nap_dbm ?? '-'}
                        </td>
                        <td style={{ padding: '8px' }}>
                          <div>{ex.motivo_excepcion || 'Fuera de rango'}</div>
                          <small style={{ color: '#059669', fontWeight: 700 }}>{ex.aprobado_por ? `Aprobó: ${ex.aprobado_por} (${ex.estado_otp})` : ex.estado_otp || ''}</small>
                        </td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onVerChecklist(ex.id_visita);
                            }}
                            style={{ background: '#0f172a', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '6px', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}
                          >
                            Ver Checklist
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default ExcepcionesPotenciaModal;
