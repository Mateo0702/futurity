import React, { useState, useEffect, useRef } from 'react';
import html2canvas from 'html2canvas';
import { motion } from 'framer-motion';

export default function ReporteSegundaZonaSubTab({ token, initialFecha }) {
  const getTodayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const [fecha, setFecha] = useState(initialFecha || getTodayStr());
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [visitasDia, setVisitasDia] = useState([]);
  const [savingId, setSavingId] = useState(null);
  const [capturing, setCapturing] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState('');
  const [manualVisitId, setManualVisitId] = useState('');

  const captureRef = useRef(null);

  const loadData = async (targetFecha = fecha) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/reporte_segunda_zona/preview?fecha=${encodeURIComponent(targetFecha)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.status === 'ok') {
        setRows(data.rows || []);
        setVisitasDia(data.visitas_dia || []);
      }
    } catch (e) {
      console.error('Error cargando reporte segunda zona:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(fecha);
  }, [fecha]);

  const handleUpdateRow = async (idVisita, payload) => {
    setSavingId(idVisita);
    try {
      const res = await fetch('/api/admin/reporte_segunda_zona/actualizar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ id_visita: idVisita, ...payload })
      });
      const data = await res.json();
      if (data.status === 'ok') {
        await loadData(fecha);
      } else {
        alert(data.message || 'No se pudo actualizar.');
      }
    } catch (e) {
      alert('Error de conexión al actualizar registro.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDownloadExcel = async () => {
    try {
      const res = await fetch(`/api/admin/reporte_segunda_zona/excel?fecha=${encodeURIComponent(fecha)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Error generando Excel');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Reporte_Segunda_Zona_WiFi_${fecha}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      alert('Error al descargar el archivo Excel.');
    }
  };

  const renderCaptureCanvas = async () => {
    if (!captureRef.current) return null;
    return html2canvas(captureRef.current, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      onclone: (clonedDoc) => {
        clonedDoc.querySelectorAll('[data-no-capture="true"]').forEach(el => {
          el.style.display = 'none';
        });
        // Mostrar versión limpia de texto para categoría en vez de select dropdown
        clonedDoc.querySelectorAll('[data-capture-text="true"]').forEach(el => {
          el.style.display = 'inline';
        });
        clonedDoc.querySelectorAll('[data-hide-on-capture="true"]').forEach(el => {
          el.style.display = 'none';
        });
      }
    });
  };

  const handleDownloadImage = async () => {
    setCapturing(true);
    try {
      const canvas = await renderCaptureCanvas();
      if (!canvas) return;
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `Segunda_Zona_WiFi_${fecha}.png`;
      a.click();
    } finally {
      setCapturing(false);
    }
  };

  const handleCopyImage = async () => {
    setCapturing(true);
    try {
      const canvas = await renderCaptureCanvas();
      if (!canvas) return;
      canvas.toBlob(async (blob) => {
        try {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
          setCopyFeedback('¡Imagen copiada!');
          setTimeout(() => setCopyFeedback(''), 2500);
        } catch (err) {
          handleDownloadImage();
        } finally {
          setCapturing(false);
        }
      }, 'image/png');
    } catch (e) {
      setCapturing(false);
    }
  };

  const grupos = ['REVISIÓN', 'INSTALACIÓN'].filter(g => rows.some(r => r.grupo === g));
  const includedIds = new Set(rows.map(r => r.id_visita));
  const candidatasAgregar = visitasDia.filter(v => !includedIds.has(v.id_visita));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Barra de Filtros y Acciones */}
      <div style={{ background: 'var(--card-bg)', padding: '20px 24px', borderRadius: '20px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '14px' }}>
          <div style={{ minWidth: '200px' }}>
            <label style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.8rem', marginBottom: '6px', display: 'block', textTransform: 'uppercase' }}>
              Fecha del Reporte:
            </label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700 }}
            />
          </div>

          {candidatasAgregar.length > 0 && (
            <div style={{ flex: 1, minWidth: '260px' }}>
              <label style={{ fontWeight: 800, color: 'var(--sidebar-text)', fontSize: '0.76rem', marginBottom: '6px', display: 'block', textTransform: 'uppercase' }}>
                Incluir manualmente otra visita del día (si faltó token):
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <select
                  value={manualVisitId}
                  onChange={(e) => setManualVisitId(e.target.value)}
                  style={{ flex: 1, padding: '10px 12px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontSize: '0.82rem', fontWeight: 600 }}
                >
                  <option value="">-- Seleccionar visita finalizada ({candidatasAgregar.length}) --</option>
                  {candidatasAgregar.map(v => (
                    <option key={v.id_visita} value={v.id_visita}>
                      #{v.contrato} · {v.cliente} ({v.problema})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!manualVisitId || savingId !== null}
                  onClick={() => {
                    if (manualVisitId) {
                      handleUpdateRow(parseInt(manualVisitId, 10), { incluir: true });
                      setManualVisitId('');
                    }
                  }}
                  style={{ background: '#0284c7', color: '#fff', border: 'none', borderRadius: '12px', padding: '0 14px', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer' }}
                >
                  + Agregar
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => loadData(fecha)}
              style={{ background: 'var(--profile-bg)', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '10px 16px', borderRadius: '12px', fontWeight: 800, fontSize: '0.86rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
            >
              <i className="fa-solid fa-arrows-rotate"></i> Actualizar
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleCopyImage}
              disabled={capturing || rows.length === 0}
              style={{ background: '#111827', color: '#ffffff', border: 'none', padding: '10px 16px', borderRadius: '12px', fontWeight: 800, fontSize: '0.86rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
            >
              <i className="fa-regular fa-copy"></i> {copyFeedback || 'Copiar Imagen'}
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleDownloadImage}
              disabled={capturing || rows.length === 0}
              style={{ background: '#4f46e5', color: '#ffffff', border: 'none', padding: '10px 16px', borderRadius: '12px', fontWeight: 800, fontSize: '0.86rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
            >
              <i className="fa-solid fa-image"></i> Descargar PNG
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleDownloadExcel}
              disabled={rows.length === 0}
              style={{ background: '#059669', color: '#ffffff', border: 'none', padding: '10px 16px', borderRadius: '12px', fontWeight: 800, fontSize: '0.86rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px' }}
            >
              <i className="fa-solid fa-file-excel"></i> Excel (.xlsx)
            </motion.button>
          </div>
        </div>
      </div>

      {/* Tabla de Reporte (Listo para captura PNG / Excel) */}
      <div className="card" style={{ padding: '22px', overflowX: 'auto' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '50px 0' }}>
            <div className="spinner"></div>
            <p style={{ marginTop: '12px', color: 'var(--sidebar-text)', fontWeight: 600 }}>Consultando instalaciones de segunda zona WiFi...</p>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '50px 20px', color: 'var(--sidebar-text)' }}>
            <i className="fa-solid fa-wifi" style={{ fontSize: '2.2rem', opacity: 0.4, marginBottom: '10px' }}></i>
            <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-main)' }}>
              No hay instalaciones de Segunda Zona WiFi detectadas para el {fecha}
            </div>
            <p style={{ fontSize: '0.84rem', marginTop: '6px' }}>
              Cuando un técnico incremente la cantidad de routers al cerrar una visita (revisión o instalación) aparecerá aquí automáticamente.
            </p>
          </div>
        ) : (
          <div ref={captureRef} style={{ background: '#ffffff', padding: '4px', minWidth: '860px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'Calibri, Inter, sans-serif', fontSize: '0.92rem', color: '#111827' }}>
              <thead>
                <tr>
                  <th style={{ width: '48px', background: '#ffffff', border: 'none' }}></th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 10px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>Contrato</th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 14px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>Cliente</th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 10px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>Fecha Instalación</th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 10px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>Valor mensual<br />(SIN IVA)</th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 12px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>SOLUCIÓN</th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 12px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>Categoría</th>
                  <th style={{ background: '#000000', color: '#ffffff', padding: '11px 12px', border: '1px solid #8ea9db', fontWeight: 800, textAlign: 'center' }}>Técnico</th>
                  <th data-no-capture="true" style={{ background: '#1e293b', color: '#ffffff', padding: '11px 8px', border: '1px solid #8ea9db', fontWeight: 700, textAlign: 'center', fontSize: '0.78rem' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map(grupo => {
                  const gRows = rows.filter(r => r.grupo === grupo);
                  return gRows.map((r, idx) => (
                    <tr key={r.id_visita} style={{ background: '#d9e1f2' }}>
                      {idx === 0 && (
                        <td
                          rowSpan={gRows.length}
                          style={{
                            background: '#e9edf4',
                            border: '1px solid #8ea9db',
                            textAlign: 'center',
                            verticalAlign: 'middle',
                            fontWeight: 800,
                            fontSize: gRows.length === 1 ? '0.68rem' : '0.78rem',
                            color: '#1e293b',
                            padding: '8px 6px'
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1px', lineHeight: 1.05 }}>
                            {grupo.split('').map((ch, cIdx) => (
                              <span key={cIdx}>{ch}</span>
                            ))}
                          </div>
                        </td>
                      )}
                      <td style={{ border: '1px solid #8ea9db', padding: '12px 10px', textAlign: 'center', fontWeight: 700 }}>
                        {r.contrato}
                      </td>
                      <td style={{ border: '1px solid #8ea9db', padding: '12px 14px', textAlign: 'center', fontWeight: 600 }}>
                        {r.cliente}
                      </td>
                      <td style={{ border: '1px solid #8ea9db', padding: '12px 10px', textAlign: 'center' }}>
                        {r.fecha_instalacion}
                      </td>
                      <td style={{ border: '1px solid #8ea9db', padding: '12px 10px', textAlign: 'center', fontWeight: 700 }}>
                        ${Number(r.valor_sin_iva || 0).toFixed(2)}
                      </td>
                      <td style={{ border: '1px solid #8ea9db', padding: '12px 12px', textAlign: 'center', fontWeight: 700 }}>
                        {r.solucion}
                      </td>
                      <td style={{ border: '1px solid #8ea9db', padding: '8px 10px', textAlign: 'center' }}>
                        <span data-capture-text="true" style={{ display: 'none', fontWeight: 700 }}>
                          {r.categoria}
                        </span>
                        <select
                          data-hide-on-capture="true"
                          value={r.categoria === 'Por definir' ? '' : r.categoria.toUpperCase()}
                          disabled={savingId === r.id_visita}
                          onChange={(e) => handleUpdateRow(r.id_visita, { categoria: e.target.value })}
                          style={{
                            padding: '5px 8px',
                            borderRadius: '8px',
                            border: r.categoria === 'Por definir' ? '1.5px solid #d97706' : '1px solid #94a3b8',
                            background: r.categoria === 'Por definir' ? '#fffbeb' : '#ffffff',
                            color: '#111827',
                            fontWeight: 700,
                            fontSize: '0.84rem',
                            cursor: 'pointer'
                          }}
                        >
                          <option value="">Por definir</option>
                          <option value="COMODATO">Comodato</option>
                          <option value="VENTA">Venta</option>
                          <option value="ALQUILER">Alquiler</option>
                        </select>
                      </td>
                      <td style={{ border: '1px solid #8ea9db', padding: '12px 12px', textAlign: 'center', fontWeight: 600 }}>
                        {r.tecnico}
                      </td>
                      <td data-no-capture="true" style={{ border: '1px solid #8ea9db', padding: '8px', textAlign: 'center', background: '#f8fafc' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'center' }}>
                          {r.token_motivo && (
                            <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '2px 6px', borderRadius: '6px', whiteSpace: 'nowrap' }}>
                              {r.token_motivo}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleUpdateRow(r.id_visita, { incluir: false })}
                            disabled={savingId === r.id_visita}
                            title="Quitar del reporte diario"
                            style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '6px', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Quitar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
