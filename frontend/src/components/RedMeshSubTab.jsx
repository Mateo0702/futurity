import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { GlassStatsCard } from './ui/MotionPrimitives';
import {
  getDataLabelsPlugins,
  getChartThemeColors,
  buildDoughnutOptions,
  buildHorizontalBarDatalabels
} from '../utils/chartHelpers';

const CHART_PALETTE = [
  '#dc2626', '#2563eb', '#10b981', '#f59e0b', '#8b5cf6',
  '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1',
  '#14b8a6', '#eab308'
];

export default function RedMeshSubTab({ token }) {
  const [empresa, setEmpresa] = useState('TODAS');
  const [loading, setLoading] = useState(true);
  const [exportingSinReg, setExportingSinReg] = useState(false);
  const [data, setData] = useState(null);
  const [vistaUnEquipo, setVistaUnEquipo] = useState('grafico'); // 'grafico' | 'tabla'
  const [vistaMesh, setVistaMesh] = useState('grafico'); // 'grafico' | 'tabla'

  const doughnutGlobalRef = useRef(null);
  const barSingleRef = useRef(null);
  const barMeshRef = useRef(null);
  const chartsRef = useRef({});

  const destroyCharts = () => {
    Object.values(chartsRef.current).forEach(c => {
      if (c && typeof c.destroy === 'function') c.destroy();
    });
    chartsRef.current = {};
  };

  const fetchMeshData = async (emp = empresa) => {
    setLoading(true);
    destroyCharts();
    try {
      const res = await fetch(`/api/admin/metricas_equipos_mesh?empresa=${encodeURIComponent(emp)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.status === 'ok') {
        setData(json);
      }
    } catch (e) {
      console.error('Error al cargar métricas Red Mesh:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeshData(empresa);
    return () => destroyCharts();
  }, [empresa]);

  useEffect(() => {
    if (!data || !window.Chart) return;
    const timer = setTimeout(() => {
      destroyCharts();
      const { textColor, strongTextColor, gridColor, isDark, surfaceBorder } = getChartThemeColors();

      // 1. Dona Global: 1 Equipo vs Red Mesh
      if (doughnutGlobalRef.current && data.resumen) {
        const ctx = doughnutGlobalRef.current.getContext('2d');
        chartsRef.current.global = new window.Chart(ctx, {
          type: 'doughnut',
          plugins: getDataLabelsPlugins(),
          data: {
            labels: ['1 Solo Equipo', 'Red Mesh 2+ Equipos'],
            datasets: [{
              data: [data.resumen.con_un_equipo || 0, data.resumen.con_mesh || 0],
              backgroundColor: ['#3b82f6', '#8b5cf6'],
              borderWidth: isDark ? 2 : 1,
              borderColor: surfaceBorder
            }]
          },
          options: buildDoughnutOptions({
            legendPosition: 'bottom',
            cutout: '64%',
            legendFontSize: 11,
            legendPadding: 14,
            tooltipFormatter: (ctxItem) => ` ${ctxItem.label}: ${ctxItem.parsed?.toLocaleString()} clientes`
          })
        });
      }

      // 2. Barras Sección 1: Modelos con 1 Solo Equipo
      if (barSingleRef.current && vistaUnEquipo === 'grafico' && Array.isArray(data.seccion_un_equipo)) {
        const items = data.seccion_un_equipo.slice(0, 15);
        const ctx = barSingleRef.current.getContext('2d');
        chartsRef.current.single = new window.Chart(ctx, {
          type: 'bar',
          plugins: getDataLabelsPlugins(),
          data: {
            labels: items.map(i => i.modelo),
            datasets: [{
              label: 'Clientes con 1 equipo',
              data: items.map(i => i.cantidad),
              backgroundColor: items.map((_, idx) => CHART_PALETTE[idx % CHART_PALETTE.length]),
              borderRadius: 6
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 92 } },
            plugins: {
              legend: { display: false },
              datalabels: buildHorizontalBarDatalabels({
                textColor: strongTextColor,
                formatter: (val, ctxItem) => {
                  const it = items[ctxItem.dataIndex];
                  const cant = Number(val || 0).toLocaleString();
                  return it ? `${cant} (${it.porcentaje_grupo}%)` : cant;
                }
              }),
              tooltip: {
                callbacks: {
                  label: (ctxItem) => {
                    const it = items[ctxItem.dataIndex];
                    return [
                      ` Cantidad: ${it.cantidad.toLocaleString()} clientes`,
                      ` % en 1 Equipo: ${it.porcentaje_grupo}%`,
                      ` % con Equipo Registrado: ${it.porcentaje_total}%`
                    ];
                  }
                }
              }
            },
            scales: {
              x: { beginAtZero: true, grace: '15%', grid: { color: gridColor }, ticks: { color: textColor, font: { family: 'Inter', size: 10 } } },
              y: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Inter', size: 10, weight: 700 }, autoSkip: false } }
            }
          }
        });
      }

      // 3. Barras Sección 2: Combinaciones Red Mesh
      if (barMeshRef.current && vistaMesh === 'grafico' && Array.isArray(data.seccion_mesh)) {
        const items = data.seccion_mesh.slice(0, 18);
        const ctx = barMeshRef.current.getContext('2d');
        chartsRef.current.mesh = new window.Chart(ctx, {
          type: 'bar',
          plugins: getDataLabelsPlugins(),
          data: {
            labels: items.map(i => i.combinacion),
            datasets: [{
              label: 'Clientes en Red Mesh',
              data: items.map(i => i.cantidad),
              backgroundColor: '#8b5cf6',
              borderRadius: 6
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 92 } },
            plugins: {
              legend: { display: false },
              datalabels: buildHorizontalBarDatalabels({
                textColor: strongTextColor,
                formatter: (val, ctxItem) => {
                  const it = items[ctxItem.dataIndex];
                  const cant = Number(val || 0).toLocaleString();
                  return it ? `${cant} (${it.porcentaje_mesh}%)` : cant;
                }
              }),
              tooltip: {
                callbacks: {
                  label: (ctxItem) => {
                    const it = items[ctxItem.dataIndex];
                    return [
                      ` Cantidad: ${it.cantidad.toLocaleString()} clientes`,
                      ` % dentro de Mesh: ${it.porcentaje_mesh}%`,
                      ` % con Equipo Registrado: ${it.porcentaje_total}%`
                    ];
                  }
                }
              }
            },
            scales: {
              x: { beginAtZero: true, grace: '15%', grid: { color: gridColor }, ticks: { color: textColor, font: { family: 'Inter', size: 10 } } },
              y: { grid: { display: false }, ticks: { color: textColor, font: { family: 'Inter', size: 10, weight: 700 }, autoSkip: false } }
            }
          }
        });
      }
    }, 80);

    return () => clearTimeout(timer);
  }, [data, vistaUnEquipo, vistaMesh]);

  const handleExportSinRegistro = async () => {
    setExportingSinReg(true);
    try {
      const res = await fetch(`/api/admin/exportar_clientes_sin_equipo?empresa=${encodeURIComponent(empresa)}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Error al exportar faltantes');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Clientes_Activos_Sin_Equipo_${empresa}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      alert('No se pudo descargar el Excel de clientes sin equipo registrado.');
    } finally {
      setExportingSinReg(false);
    }
  };

  if (loading && !data) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 20px', background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
        <div className="spinner"></div>
        <p style={{ marginTop: '15px', color: 'var(--sidebar-text)', fontWeight: 600 }}>Analizando topología de routers y redes Mesh...</p>
      </div>
    );
  }

  const resumen = data?.resumen || {};
  const singleList = data?.seccion_un_equipo || [];
  const meshList = data?.seccion_mesh || [];
  const tiposMesh = data?.tipos_mesh || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header + Filtro de Empresa */}
      <div className="card" style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)' }}>
            🌐 Distribución de Equipos WiFi: 1 Equipo vs Red Mesh
          </h3>
          <p style={{ margin: '4px 0 0 0', fontSize: '0.84rem', color: 'var(--sidebar-text)' }}>
            Desglose sobre clientes activos de Internet (excluyendo solo-TV/Cable). <span style={{ fontWeight: 700, color: '#7c3aed' }}>· 📸 Inventario actual (no depende de fechas)</span>
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {['TODAS', 'SERVICABLE', 'FIBRACOM'].map(emp => (
            <button
              key={emp}
              type="button"
              onClick={() => setEmpresa(emp)}
              style={{
                padding: '7px 14px',
                borderRadius: '10px',
                border: empresa === emp ? '1.5px solid #8b5cf6' : '1px solid var(--border-color)',
                background: empresa === emp ? 'rgba(139, 92, 246, 0.14)' : 'var(--profile-bg)',
                color: empresa === emp ? '#7c3aed' : 'var(--sidebar-text)',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer'
              }}
            >
              {emp === 'TODAS' ? 'Todas las Empresas' : emp}
            </button>
          ))}
        </div>
      </div>

      {/* Alerta de Clientes Activos Sin Registro de Equipo */}
      {resumen.sin_registro > 0 && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.12) 0%, rgba(234, 88, 12, 0.08) 100%)',
          border: '1.5px solid rgba(245, 158, 11, 0.45)',
          borderRadius: '16px',
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.2)', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', flexShrink: 0 }}>
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-main)' }}>
                Alerta: {resumen.sin_registro.toLocaleString()} clientes activos ({resumen.pct_sin_registro}%) sin modelo de router/ONT registrado
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--sidebar-text)', marginTop: '2px' }}>
                Los porcentajes principales se calculan sobre los {(resumen.total_con_equipo || 0).toLocaleString()} activos con equipo identificado; descarga esta lista para completar sus fichas.
              </div>
            </div>
          </div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleExportSinRegistro}
            disabled={exportingSinReg}
            style={{
              background: '#d97706',
              color: '#ffffff',
              border: 'none',
              padding: '9px 16px',
              borderRadius: '10px',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <i className="fa-solid fa-file-excel"></i>
            {exportingSinReg ? 'Generando...' : 'Descargar Faltantes (.xlsx)'}
          </motion.button>
        </div>
      )}

      {/* KPIs */}
      <div className="metric-kpi-grid">
        <GlassStatsCard delay={0}>
          <div className="metric-kpi-icon" style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#2563eb' }}>
            <i className="fa-solid fa-wifi"></i>
          </div>
          <div className="metric-kpi-info">
            <h3 style={{ color: '#2563eb' }}>{(resumen.con_un_equipo || 0).toLocaleString()}</h3>
            <p>1 Solo Equipo ({resumen.pct_un_equipo || 0}%)</p>
          </div>
        </GlassStatsCard>
        <GlassStatsCard delay={0.05}>
          <div className="metric-kpi-icon" style={{ background: 'rgba(139, 92, 246, 0.12)', color: '#7c3aed' }}>
            <i className="fa-solid fa-diagram-project"></i>
          </div>
          <div className="metric-kpi-info">
            <h3 style={{ color: '#7c3aed' }}>{(resumen.con_mesh || 0).toLocaleString()}</h3>
            <p>Con Red Mesh 2+ ({resumen.pct_mesh || 0}%)</p>
          </div>
        </GlassStatsCard>
        <GlassStatsCard delay={0.1}>
          <div className="metric-kpi-icon" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#059669' }}>
            <i className="fa-solid fa-check-double"></i>
          </div>
          <div className="metric-kpi-info">
            <h3 style={{ color: 'var(--text-main)' }}>{(resumen.total_con_equipo || 0).toLocaleString()}</h3>
            <p>Activos con Equipo Identificado</p>
          </div>
        </GlassStatsCard>
        <GlassStatsCard delay={0.15}>
          <div className="metric-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#d97706' }}>
            <i className="fa-solid fa-circle-question"></i>
          </div>
          <div className="metric-kpi-info">
            <h3 style={{ color: '#d97706' }}>{(resumen.sin_registro || 0).toLocaleString()}</h3>
            <p>Sin Registro ({resumen.pct_sin_registro || 0}% total)</p>
          </div>
        </GlassStatsCard>
      </div>

      {/* SECCIÓN 1: 1 SOLO EQUIPO */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(360px, 2fr)', gap: '20px' }}>
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column' }}>
          <h4 style={{ margin: '0 0 12px 0', fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-main)' }}>
            Proporción 1 Equipo vs Red Mesh
          </h4>
          <div style={{ position: 'relative', height: '270px', flex: 1 }}>
            <canvas ref={doughnutGlobalRef}></canvas>
          </div>
        </div>

        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-main)' }}>
                Sección 1 · Clientes Activos con 1 Solo Equipo ({(resumen.con_un_equipo || 0).toLocaleString()})
              </h4>
              <span style={{ fontSize: '0.76rem', color: 'var(--sidebar-text)' }}>Distribución por modelo de router / ONT</span>
            </div>
            <div style={{ display: 'flex', gap: '4px', background: 'var(--profile-bg)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <button type="button" onClick={() => setVistaUnEquipo('grafico')} style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', background: vistaUnEquipo === 'grafico' ? '#2563eb' : 'transparent', color: vistaUnEquipo === 'grafico' ? '#fff' : 'var(--sidebar-text)' }}>
                Gráfica
              </button>
              <button type="button" onClick={() => setVistaUnEquipo('tabla')} style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', background: vistaUnEquipo === 'tabla' ? '#2563eb' : 'transparent', color: vistaUnEquipo === 'tabla' ? '#fff' : 'var(--sidebar-text)' }}>
                Tabla ({singleList.length})
              </button>
            </div>
          </div>

          {vistaUnEquipo === 'grafico' ? (
            <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
              <div style={{ position: 'relative', height: `${Math.max(250, Math.min(15, singleList.length) * 26)}px` }}>
                <canvas ref={barSingleRef}></canvas>
              </div>
            </div>
          ) : (
            <div style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '10px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ background: 'var(--profile-bg)', borderBottom: '1px solid var(--border-color)', position: 'sticky', top: 0 }}>
                    <th style={{ padding: '8px 12px', textAlign: 'left' }}>Modelo de Equipo</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center' }}>Clientes</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center' }}>% en 1 Equipo</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center' }}>% Red</th>
                  </tr>
                </thead>
                <tbody>
                  {singleList.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '7px 12px', fontWeight: 700 }}>{item.modelo}</td>
                      <td style={{ padding: '7px 12px', textAlign: 'center', fontWeight: 800 }}>{item.cantidad.toLocaleString()}</td>
                      <td style={{ padding: '7px 12px', textAlign: 'center', color: '#2563eb', fontWeight: 700 }}>{item.porcentaje_grupo}%</td>
                      <td style={{ padding: '7px 12px', textAlign: 'center', color: 'var(--sidebar-text)' }}>{item.porcentaje_total}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* SECCIÓN 2: CLIENTES CON RED MESH (2+ EQUIPOS) */}
      <div className="card" style={{ padding: '22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-main)' }}>
              Sección 2 · Clientes con Red Mesh / 2+ Equipos ({(resumen.con_mesh || 0).toLocaleString()} · {resumen.pct_mesh || 0}%)
            </h4>
            <span style={{ fontSize: '0.78rem', color: 'var(--sidebar-text)' }}>
              Combinaciones de equipos instaladas (ej: 2x EX511, 2x AX3, XX530v + EX511)
            </span>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {tiposMesh.map((tm, idx) => (
                <span key={idx} style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(139, 92, 246, 0.1)', color: '#7c3aed', border: '1px solid rgba(139, 92, 246, 0.25)' }}>
                  {tm.tipo}: {tm.cantidad} ({tm.porcentaje}%)
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '4px', background: 'var(--profile-bg)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <button type="button" onClick={() => setVistaMesh('grafico')} style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', background: vistaMesh === 'grafico' ? '#7c3aed' : 'transparent', color: vistaMesh === 'grafico' ? '#fff' : 'var(--sidebar-text)' }}>
                Gráfica
              </button>
              <button type="button" onClick={() => setVistaMesh('tabla')} style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', background: vistaMesh === 'tabla' ? '#7c3aed' : 'transparent', color: vistaMesh === 'tabla' ? '#fff' : 'var(--sidebar-text)' }}>
                Tabla ({meshList.length})
              </button>
            </div>
          </div>
        </div>

        {vistaMesh === 'grafico' ? (
          <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
            <div style={{ position: 'relative', height: `${Math.max(260, Math.min(18, meshList.length) * 26)}px` }}>
              <canvas ref={barMeshRef}></canvas>
            </div>
          </div>
        ) : (
          <div style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '10px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: 'var(--profile-bg)', borderBottom: '1px solid var(--border-color)', position: 'sticky', top: 0 }}>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Combinación de Equipos</th>
                  <th style={{ padding: '9px 12px', textAlign: 'center' }}>Clientes</th>
                  <th style={{ padding: '9px 12px', textAlign: 'center' }}>% dentro de Mesh</th>
                  <th style={{ padding: '9px 12px', textAlign: 'center' }}>% Red con Equipo</th>
                </tr>
              </thead>
              <tbody>
                {meshList.map((item, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '7px 12px', fontWeight: 700 }}>{item.combinacion}</td>
                    <td style={{ padding: '7px 12px', textAlign: 'center', fontWeight: 800, color: '#7c3aed' }}>{item.cantidad.toLocaleString()}</td>
                    <td style={{ padding: '7px 12px', textAlign: 'center', fontWeight: 700 }}>{item.porcentaje_mesh}%</td>
                    <td style={{ padding: '7px 12px', textAlign: 'center', color: 'var(--sidebar-text)' }}>{item.porcentaje_total}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
