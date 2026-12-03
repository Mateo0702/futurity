import React, { useState, useEffect, useMemo } from 'react';
import { obtenerDuracionSugerida } from './HorarioSelector';

const DURACIONES_REAGENDAR = [
  { label: '45 min', min: 45 },
  { label: '1 hora', min: 60 },
  { label: '1h 30m', min: 90 },
  { label: '2 horas', min: 120 },
  { label: '2h 30m', min: 150 },
  { label: '3 horas', min: 180 },
];

const MOTIVOS_RAPIDOS = [
  'Cliente solicita otro día',
  'Cliente no estaba en domicilio',
  'No pudo recibir en horario ajustado',
  'Por tiempo en ruta / fin de jornada',
];

const HORAS_INICIO = [];
for (let h = 7; h <= 19; h++) {
  const hh = String(h).padStart(2, '0');
  HORAS_INICIO.push(`${hh}:00`);
  HORAS_INICIO.push(`${hh}:15`);
  HORAS_INICIO.push(`${hh}:30`);
  HORAS_INICIO.push(`${hh}:45`);
}

function getLocalDateStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addMinutesToHHMM(hhmm, durMin) {
  const [h, m] = (hhmm || '09:00').split(':').map(Number);
  const total = h * 60 + m + Number(durMin || 60);
  const fh = Math.floor(total / 60);
  const fm = total % 60;
  return `${String(fh).padStart(2, '0')}:${String(fm).padStart(2, '0')}`;
}

function hhmmToMin(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function extraerDuracionInicial(visita, area) {
  const pref = String(visita?.preferencia_horaria || '').toLowerCase();
  const match = pref.match(/(\d{1,2})(?:[:h](\d{2}))?\s*(?:-|a|hasta)\s*(\d{1,2})(?:[:h](\d{2}))?/);
  if (match) {
    const h1 = parseInt(match[1], 10);
    const m1 = parseInt(match[2] || '0', 10);
    const h2 = parseInt(match[3], 10);
    const m2 = parseInt(match[4] || '0', 10);
    const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diff >= 60 && diff <= 180) {
      return Math.round(diff / 30) * 30 || 60;
    }
  }
  const vIni = Number(visita?.ventana_inicio_min || 0);
  const vFin = Number(visita?.ventana_fin_min || 0);
  if (vFin > vIni && (vFin - vIni) >= 60 && (vFin - vIni) <= 180) {
    return Math.round((vFin - vIni) / 30) * 30 || 60;
  }
  const sugerida = obtenerDuracionSugerida(visita?.servicio || '', visita?.problema || '', area);
  return Math.max(60, Math.min(sugerida, 180));
}

function openWhatsAppReagendado(visita, nuevaVisita) {
  const rawPhones = visita?.telefonos || '';
  const match = rawPhones.match(/\d{9,10}/);
  let cleanPhone = match ? match[0] : '';
  if (cleanPhone.startsWith('0')) cleanPhone = '593' + cleanPhone.substring(1);
  else if (cleanPhone.length === 9) cleanPhone = '593' + cleanPhone;
  if (!cleanPhone) return;

  const tipoVisita = visita?.es_instalacion ? 'INSTALACIÓN DE SERVICIO' : 'VISITA TÉCNICA DE SOPORTE';
  const esCoordinar = (nuevaVisita?.preferencia_horaria || '').toUpperCase().includes('COORDINAR');
  const horarioTexto = esCoordinar
    ? 'Por coordinar (nos comunicaremos para confirmar la hora exacta)'
    : nuevaVisita?.preferencia_horaria;
  const techTxt = (nuevaVisita?.tecnico_principal && nuevaVisita.tecnico_principal !== 'NO TECNICO')
    ? `\n👤 Técnico asignado: *${nuevaVisita.tecnico_principal}*`
    : '';
  const trackingLink = nuevaVisita?.token_rastreo
    ? `\n📲 *Seguimiento en vivo:*\n${window.location.origin}/seguimiento/${nuevaVisita.token_rastreo}\n`
    : '';

  const msg =
    `Estimado/a *${visita?.cliente || 'Cliente'}*,\n` +
    `Le saludamos de *Futurity*.\n\n` +
    `Su *${tipoVisita}* (#${visita?.contrato || visita?.id_visita}) ha sido reagendada:\n` +
    `📅 Nueva fecha: *${nuevaVisita?.fecha_programada}*\n` +
    `⏰ Horario: *${horarioTexto}*${techTxt}\n` +
    `${trackingLink}\n` +
    `¡Muchas gracias por su comprensión!`;

  window.open(`https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`, '_blank');
}

export default function ReagendarPanel({
  visita,
  token,
  activeArea = 'SOPORTE',
  initialMotivo = '',
  onSuccess,
  onCancel,
  compact = false
}) {
  const areaVisita = visita?.es_instalacion ? 'INSTALACIONES' : (activeArea === 'TODAS' ? 'SOPORTE' : (activeArea || 'SOPORTE'));
  const todayStr = getLocalDateStr(0);
  const mananaStr = getLocalDateStr(1);
  const pasadoStr = getLocalDateStr(2);

  const [fecha, setFecha] = useState(mananaStr);
  const [prioridad, setPrioridad] = useState(visita?.prioridad || 'MEDIA');
  const [motivo, setMotivo] = useState(initialMotivo || '');
  const [modoHorario, setModoHorario] = useState('ESPECIFICO'); // 'ESPECIFICO' | 'COORDINAR'
  const [horaInicio, setHoraInicio] = useState('09:00');
  const [duracionMin, setDuracionMin] = useState(() => extraerDuracionInicial(visita, areaVisita));
  const [tecnicoElegido, setTecnicoElegido] = useState('NO TECNICO');
  const [abrirWhatsAppAlGuardar, setAbrirWhatsAppAlGuardar] = useState(false);

  // Disponibilidad del día elegido
  const [dispData, setDispData] = useState(null);
  const [loadingDisp, setLoadingDisp] = useState(false);
  const [vistaDisp, setVistaDisp] = useState('FRANJAS'); // 'FRANJAS' | 'TECNICOS'

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setFecha(mananaStr);
    setPrioridad(visita?.prioridad || 'MEDIA');
    setMotivo(initialMotivo || '');
    setDuracionMin(extraerDuracionInicial(visita, areaVisita));
    setTecnicoElegido('NO TECNICO');
    setErrorMsg('');
  }, [visita?.id_visita]);

  // Cargar disponibilidad cuando cambia fecha, área o duración
  useEffect(() => {
    if (!fecha || !token || modoHorario !== 'ESPECIFICO') return;
    let active = true;
    const loadDisp = async () => {
      setLoadingDisp(true);
      try {
        const res = await fetch(
          `/api/visitas/disponibilidad?fecha=${encodeURIComponent(fecha)}&area=${encodeURIComponent(areaVisita)}&duracion=${encodeURIComponent(duracionMin)}`,
          { headers: { 'Authorization': `Bearer ${token}` } }
        );
        const data = await res.json();
        if (active && data.status === 'success') {
          setDispData(data);
        }
      } catch (err) {
        console.warn('Error cargando disponibilidad:', err);
      } finally {
        if (active) setLoadingDisp(false);
      }
    };
    loadDisp();
    return () => { active = false; };
  }, [fecha, areaVisita, duracionMin, modoHorario, token]);

  const horaFinCalculada = addMinutesToHHMM(horaInicio, duracionMin);
  const rangoElegido = `${horaInicio} - ${horaFinCalculada}`;

  // Determinar qué técnicos están libres exactamente en el rangoElegido
  const estadoTecnicosEnRango = useMemo(() => {
    const selIni = hhmmToMin(horaInicio);
    const selFin = selIni + Number(duracionMin || 60);
    const lista = dispData?.tecnicos || [];
    return lista.map(t => {
      const libreEnRango = (t.huecos || []).some(h => h.inicio_min <= selIni && h.fin_min >= selFin);
      return { ...t, libreEnRango };
    }).sort((a, b) => {
      if (a.libreEnRango !== b.libreEnRango) return a.libreEnRango ? -1 : 1;
      return (a.visitas_asignadas - b.visitas_asignadas) || a.nombre.localeCompare(b.nombre);
    });
  }, [dispData, horaInicio, duracionMin]);

  const franjaActual = useMemo(() => {
    return (dispData?.franjas_globales || []).find(f => f.rango === rangoElegido) || null;
  }, [dispData, rangoElegido]);

  const handleSelectFranjaGlobal = (fg) => {
    const iniStr = fg.rango.split(' - ')[0];
    setHoraInicio(iniStr);
    // Si el técnico actual no está libre en esa franja, mantener NO TECNICO o sugerir el más liviano opcionalmente
    if (tecnicoElegido !== 'NO TECNICO') {
      const sigueLibre = (fg.tecnicos || []).some(t => t.nombre === tecnicoElegido);
      if (!sigueLibre) setTecnicoElegido('NO TECNICO');
    }
  };

  const handleSelectHuecoTecnico = (nombreTec, slotOrGapStartMin) => {
    const fh = String(Math.floor(slotOrGapStartMin / 60)).padStart(2, '0');
    const fm = String(slotOrGapStartMin % 60).padStart(2, '0');
    setHoraInicio(`${fh}:${fm}`);
    setTecnicoElegido(nombreTec);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fecha) {
      setErrorMsg('Selecciona una fecha válida.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');

    const prefEnviar = modoHorario === 'COORDINAR' ? 'COORDINAR' : rangoElegido;
    const tecEnviar = modoHorario === 'COORDINAR' ? 'NO TECNICO' : (tecnicoElegido || 'NO TECNICO');

    try {
      const res = await fetch(`/api/visitas/reagendar/${visita.id_visita}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          nueva_fecha: fecha,
          nueva_prioridad: prioridad || 'MEDIA',
          observacion_reagendado: motivo || '',
          nueva_preferencia_horaria: prefEnviar,
          nuevo_tecnico: tecEnviar
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        if (abrirWhatsAppAlGuardar && data.visita_nueva) {
          openWhatsAppReagendado(visita, data.visita_nueva);
        }
        if (onSuccess) onSuccess(data);
      } else {
        setErrorMsg(data.message || 'No se pudo reagendar la visita.');
      }
    } catch (err) {
      console.error('Error reagendando:', err);
      setErrorMsg('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const franjasGlobales = dispData?.franjas_globales || [];

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {/* Fila 1: Fecha + Chips rápidos + Prioridad */}
      <div style={{ display: 'grid', gridTemplateColumns: compact ? '1.3fr 1fr' : '1.4fr 1fr', gap: '8px', alignItems: 'end' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px', gap: '4px', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#78350f', margin: 0 }}>
              Nueva Fecha:
            </label>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                onClick={() => setFecha(mananaStr)}
                style={{
                  padding: '2px 7px',
                  fontSize: '0.67rem',
                  fontWeight: 700,
                  borderRadius: '6px',
                  border: fecha === mananaStr ? '1px solid #d97706' : '1px solid #cbd5e1',
                  background: fecha === mananaStr ? '#fef3c7' : '#ffffff',
                  color: '#78350f',
                  cursor: 'pointer'
                }}
              >
                Mañana
              </button>
              <button
                type="button"
                onClick={() => setFecha(pasadoStr)}
                style={{
                  padding: '2px 7px',
                  fontSize: '0.67rem',
                  fontWeight: 700,
                  borderRadius: '6px',
                  border: fecha === pasadoStr ? '1px solid #d97706' : '1px solid #cbd5e1',
                  background: fecha === pasadoStr ? '#fef3c7' : '#ffffff',
                  color: '#78350f',
                  cursor: 'pointer'
                }}
              >
                Pasado
              </button>
            </div>
          </div>
          <input
            type="date"
            min={todayStr}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            required
            style={{
              width: '100%',
              padding: '7px 9px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.8rem',
              fontWeight: 700,
              boxSizing: 'border-box'
            }}
          />
        </div>

        <div>
          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#78350f', display: 'block', marginBottom: '4px' }}>
            Prioridad:
          </label>
          <select
            value={prioridad}
            onChange={(e) => setPrioridad(e.target.value)}
            style={{
              width: '100%',
              padding: '7px 9px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.8rem',
              fontWeight: 700,
              boxSizing: 'border-box'
            }}
          >
            <option value="BAJA">Baja</option>
            <option value="MEDIA">Media</option>
            <option value="ALTA">Alta</option>
          </select>
        </div>
      </div>

      {/* Fila 2: Selector de Modo de Horario */}
      <div style={{ background: '#ffffff', border: '1px solid #fde68a', borderRadius: '10px', padding: '10px' }}>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '9px' }}>
          <button
            type="button"
            onClick={() => setModoHorario('ESPECIFICO')}
            style={{
              flex: 1,
              padding: '7px 8px',
              borderRadius: '8px',
              border: modoHorario === 'ESPECIFICO' ? '2px solid #d97706' : '1px solid #cbd5e1',
              background: modoHorario === 'ESPECIFICO' ? '#fffbeb' : '#f8fafc',
              color: modoHorario === 'ESPECIFICO' ? '#b45309' : '#475569',
              fontWeight: 800,
              fontSize: '0.75rem',
              cursor: 'pointer'
            }}
          >
            🕒 Hora Acordada / Disponibilidad
          </button>
          <button
            type="button"
            onClick={() => {
              setModoHorario('COORDINAR');
              setTecnicoElegido('NO TECNICO');
            }}
            style={{
              flex: 1,
              padding: '7px 8px',
              borderRadius: '8px',
              border: modoHorario === 'COORDINAR' ? '2px solid #0284c7' : '1px solid #cbd5e1',
              background: modoHorario === 'COORDINAR' ? '#f0f9ff' : '#f8fafc',
              color: modoHorario === 'COORDINAR' ? '#0369a1' : '#475569',
              fontWeight: 800,
              fontSize: '0.75rem',
              cursor: 'pointer'
            }}
          >
            📞 Dejar Por Coordinar
          </button>
        </div>

        {modoHorario === 'COORDINAR' ? (
          <div style={{
            background: '#f0f9ff',
            border: '1px solid #bae6fd',
            borderRadius: '8px',
            padding: '8px 10px',
            fontSize: '0.75rem',
            color: '#0c4a6e'
          }}>
            La visita pasará al <strong>{fecha}</strong> como <strong>POR COORDINAR</strong> en la{' '}
            <strong>Bandeja de Pendientes</strong> (sin técnico asignado) hasta acordar hora exacta con el cliente.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {/* Hora, Duración y Técnico */}
            <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : '1fr 1fr 1.3fr', gap: '8px' }}>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '2px' }}>
                  Hora Inicio:
                </label>
                <select
                  value={horaInicio}
                  onChange={(e) => setHoraInicio(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 700 }}
                >
                  {!HORAS_INICIO.includes(horaInicio) && (
                    <option value={horaInicio}>{horaInicio}</option>
                  )}
                  {HORAS_INICIO.map(h => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '2px' }}>
                  Duración:
                </label>
                <select
                  value={duracionMin}
                  onChange={(e) => setDuracionMin(Number(e.target.value))}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 700 }}
                >
                  {DURACIONES_REAGENDAR.map(d => (
                    <option key={d.min} value={d.min}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div style={compact ? { gridColumn: '1 / -1' } : undefined}>
                <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '2px' }}>
                  Técnico para el {fecha}:
                </label>
                <select
                  value={tecnicoElegido}
                  onChange={(e) => setTecnicoElegido(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 700 }}
                >
                  <option value="NO TECNICO">📋 Sin Asignar (Bandeja del {fecha})</option>
                  {estadoTecnicosEnRango.map(t => (
                    <option key={t.id_tecnico} value={t.nombre}>
                      {t.libreEnRango ? '🟢' : '🔴'} {t.nombre} ({t.visitas_asignadas} vis.) {t.libreEnRango ? '· Libre' : '· Ocupado'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Franja resultante */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: '#fffbeb',
              border: '1px dashed #f59e0b',
              borderRadius: '7px',
              padding: '5px 10px',
              fontSize: '0.75rem'
            }}>
              <span style={{ color: '#78350f', fontWeight: 600 }}>
                Nuevo pactado: <strong style={{ color: '#b45309' }}>⏰ {rangoElegido}</strong>
              </span>
              <span style={{ color: franjaActual ? '#059669' : '#b45309', fontWeight: 700, fontSize: '0.72rem' }}>
                {loadingDisp
                  ? 'Consultando...'
                  : franjaActual
                    ? `🟢 ${franjaActual.cantidad_tecnicos} téc. libre(s)`
                    : '⚠️ Sin hueco completo (se agendará igual)'}
              </span>
            </div>

            {/* Panel de Disponibilidad del día elegido */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a' }}>
                  📅 Disponibilidad {fecha} ({areaVisita}):
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setVistaDisp('FRANJAS')}
                    style={{
                      padding: '2px 8px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: vistaDisp === 'FRANJAS' ? '1px solid #0284c7' : '1px solid #cbd5e1',
                      background: vistaDisp === 'FRANJAS' ? '#e0f2fe' : '#ffffff',
                      color: vistaDisp === 'FRANJAS' ? '#0369a1' : '#64748b',
                      cursor: 'pointer'
                    }}
                  >
                    Por Horario
                  </button>
                  <button
                    type="button"
                    onClick={() => setVistaDisp('TECNICOS')}
                    style={{
                      padding: '2px 8px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: vistaDisp === 'TECNICOS' ? '1px solid #0284c7' : '1px solid #cbd5e1',
                      background: vistaDisp === 'TECNICOS' ? '#e0f2fe' : '#ffffff',
                      color: vistaDisp === 'TECNICOS' ? '#0369a1' : '#64748b',
                      cursor: 'pointer'
                    }}
                  >
                    Por Técnico
                  </button>
                </div>
              </div>

              {loadingDisp ? (
                <div style={{ fontSize: '0.74rem', color: '#64748b', padding: '6px 0' }}>
                  <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '6px' }}></i>
                  Calculando huecos disponibles...
                </div>
              ) : vistaDisp === 'FRANJAS' ? (
                franjasGlobales.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', maxHeight: '125px', overflowY: 'auto' }}>
                    {franjasGlobales.map(fg => {
                      const active = fg.rango === rangoElegido;
                      return (
                        <button
                          key={fg.rango}
                          type="button"
                          onClick={() => handleSelectFranjaGlobal(fg)}
                          title={`Libres: ${fg.tecnicos.map(t => t.nombre).join(', ')}`}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '7px',
                            border: active ? '2px solid #059669' : '1px solid #bbf7d0',
                            background: active ? '#059669' : '#f0fdf4',
                            color: active ? '#ffffff' : '#166534',
                            fontSize: '0.71rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <span>{fg.rango}</span>
                          <span style={{ opacity: active ? 0.9 : 0.75, fontSize: '0.66rem' }}>
                            ({fg.cantidad_tecnicos})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.73rem', color: '#b45309', padding: '4px 0' }}>
                    No hay franjas libres completas de {duracionMin} min para el {fecha}. Puedes dejar Por Coordinar o elegir una hora manualmente.
                  </div>
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '145px', overflowY: 'auto' }}>
                  {(dispData?.tecnicos || []).map(t => (
                    <div
                      key={t.id_tecnico}
                      style={{
                        background: '#f8fafc',
                        border: tecnicoElegido === t.nombre ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                        borderRadius: '7px',
                        padding: '5px 8px',
                        fontSize: '0.72rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                        <strong style={{ color: '#0f172a' }}>{t.nombre}</strong>
                        <span style={{ color: '#64748b', fontSize: '0.67rem' }}>
                          {t.turno} · {t.visitas_asignadas} visita(s)
                        </span>
                      </div>
                      {t.huecos && t.huecos.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {t.huecos.map((h, idx) => {
                            const hIniStr = `${String(Math.floor(h.inicio_min / 60)).padStart(2, '0')}:${String(h.inicio_min % 60).padStart(2, '0')}`;
                            const isSelected = tecnicoElegido === t.nombre && horaInicio === hIniStr;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleSelectHuecoTecnico(t.nombre, h.inicio_min)}
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: '5px',
                                  border: isSelected ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                                  background: isSelected ? '#0284c7' : '#ffffff',
                                  color: isSelected ? '#ffffff' : '#0f172a',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                                title={`Pre-asignar a ${t.nombre} iniciando a las ${hIniStr} (hueco hasta ${h.label.split(' - ')[1]})`}
                              >
                                Libre {h.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span style={{ color: '#ef4444', fontSize: '0.68rem', fontWeight: 600 }}>
                          Agenda llena para bloques de {duracionMin}m
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Fila 3: Motivo del cambio + chips rápidos */}
      <div>
        <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#78350f', display: 'block', marginBottom: '4px' }}>
          Motivo de Reagendamiento:
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '5px' }}>
          {MOTIVOS_RAPIDOS.map(m => (
            <button
              key={m}
              type="button"
              onClick={() => setMotivo(m)}
              style={{
                padding: '2px 7px',
                fontSize: '0.67rem',
                borderRadius: '6px',
                border: motivo === m ? '1px solid #d97706' : '1px solid #e2e8f0',
                background: motivo === m ? '#fef3c7' : '#ffffff',
                color: '#78350f',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {m}
            </button>
          ))}
        </div>
        <input
          type="text"
          placeholder="Ej: Cliente solicita mañana a las 10:00 / No había moradores"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          style={{
            width: '100%',
            padding: '7px 9px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#0f172a',
            fontSize: '0.8rem',
            boxSizing: 'border-box'
          }}
        />
      </div>

      {errorMsg && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '7px 10px', borderRadius: '7px', fontSize: '0.75rem', fontWeight: 700 }}>
          ❌ {errorMsg}
        </div>
      )}

      {/* Opcional: abrir WhatsApp + botones */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '2px' }}>
        {visita?.telefonos ? (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', fontWeight: 700, color: '#065f46', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={abrirWhatsAppAlGuardar}
              onChange={(e) => setAbrirWhatsAppAlGuardar(e.target.checked)}
            />
            📲 Notificar por WhatsApp al confirmar
          </label>
        ) : <span />}

        <div style={{ display: 'flex', gap: '8px' }}>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: '6px 12px',
                borderRadius: '7px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            style={{
              padding: '7px 14px',
              borderRadius: '7px',
              border: 'none',
              background: '#d97706',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 800,
              cursor: submitting ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            {submitting ? <i className="fa-solid fa-spinner fa-spin"></i> : <i className="fa-solid fa-check"></i>}
            Confirmar Reagendamiento
          </button>
        </div>
      </div>
    </form>
  );
}
