import React from 'react';
import { clasificarSenalWifi } from '../utils/checklistStorage';

function WifiHeatmapCard({ wifiZonas = [], titulo = 'Mapa de Cobertura WiFi por Pisos', dark = false }) {
  const zonas = Array.isArray(wifiZonas) ? wifiZonas : [];
  if (zonas.length === 0) return null;

  const pisosMap = {};
  zonas.forEach((z) => {
    const p = Number(z.piso) || 1;
    if (!pisosMap[p]) pisosMap[p] = [];
    pisosMap[p].push(z);
  });
  const pisosOrdenados = Object.keys(pisosMap)
    .map(Number)
    .sort((a, b) => a - b);

  const bssids = Array.from(new Set(zonas.map((z) => z.bssid).filter(Boolean)));

  return (
    <div
      style={{
        marginTop: '10px',
        paddingTop: '10px',
        borderTop: `1px solid ${dark ? 'rgba(255,255,255,0.1)' : 'var(--border-color)'}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
        <span style={{ fontSize: '0.76rem', fontWeight: 800, color: dark ? '#cbd5e1' : 'var(--sidebar-text)' }}>
          🗺️ {titulo}
        </span>
        <div style={{ display: 'flex', gap: '6px', fontSize: '0.66rem', fontWeight: 800 }}>
          <span style={{ color: '#10b981' }}>🟢 ≥ -60</span>
          <span style={{ color: '#f59e0b' }}>🟡 -61 a -70</span>
          <span style={{ color: '#ef4444' }}>🔴 &lt; -70 dBm</span>
        </div>
      </div>

      {pisosOrdenados.map((piso) => (
        <div
          key={piso}
          style={{
            background: dark ? 'rgba(15, 23, 42, 0.55)' : 'var(--profile-bg)',
            border: `1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'var(--border-color)'}`,
            borderRadius: '10px',
            padding: '10px',
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 900, color: dark ? '#38bdf8' : '#0284c7', marginBottom: '7px', textTransform: 'uppercase' }}>
            {piso === 1 ? '🏠 Planta Baja (Piso 1)' : `🏢 Piso ${piso}`}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
            {pisosMap[piso].map((z, idx) => {
              const cls = clasificarSenalWifi(z.dbm);
              const tieneMovimientoAlerta = z.dbm && z.movimiento_ok === false;
              return (
                <div
                  key={`${piso}-${z.zona}-${idx}`}
                  style={{
                    background: cls.bg,
                    border: `1.5px solid ${cls.border}`,
                    borderRadius: '10px',
                    padding: '8px 10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 900, color: dark ? '#f8fafc' : 'var(--text-main)' }}>
                      {z.zona}
                    </span>
                    <span style={{ fontSize: '0.84rem', fontWeight: 900, color: cls.color }}>
                      {z.dbm ? `${z.dbm} dBm` : '—'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
                    {z.es_router && (
                      <span style={{ fontSize: '0.62rem', fontWeight: 900, background: '#111827', color: '#fff', padding: '1px 5px', borderRadius: '4px' }}>
                        📍 Router
                      </span>
                    )}
                    {z.es_mesh && (
                      <span style={{ fontSize: '0.62rem', fontWeight: 900, background: '#6d28d9', color: '#fff', padding: '1px 5px', borderRadius: '4px' }}>
                        🟣 Mesh
                      </span>
                    )}
                    <span style={{ fontSize: '0.64rem', fontWeight: 800, color: cls.color }}>
                      {cls.label}
                    </span>
                    {z.band && (
                      <span style={{ fontSize: '0.62rem', color: dark ? '#94a3b8' : 'var(--sidebar-text)' }}>
                        • {z.band}
                      </span>
                    )}
                  </div>

                  {(z.dbm_min !== undefined || z.bssid || tieneMovimientoAlerta) && (
                    <div style={{ fontSize: '0.62rem', color: dark ? '#94a3b8' : 'var(--sidebar-text)', marginTop: '2px' }}>
                      {z.dbm_min !== undefined && z.dbm_max !== undefined && (
                        <span>Rango: {z.dbm_min}..{z.dbm_max} dBm ({z.muestras || 1}m) </span>
                      )}
                      {z.bssid && <span style={{ fontFamily: 'monospace' }}>• {z.bssid.slice(-8)}</span>}
                      {tieneMovimientoAlerta && (
                        <div style={{ color: '#f59e0b', fontWeight: 800 }}>
                          ⚠️ Sin desplazamiento detectado ({z.segundos_previos ?? 0}s / {z.pasos_previos ?? 0} pasos)
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {bssids.length > 1 && (
        <div style={{ fontSize: '0.7rem', color: '#10b981', fontWeight: 800 }}>
          ✓ Roaming detectado entre {bssids.length} puntos de acceso distintos ({bssids.map((b) => b.slice(-8)).join(' • ')}).
        </div>
      )}
    </div>
  );
}

export default WifiHeatmapCard;
