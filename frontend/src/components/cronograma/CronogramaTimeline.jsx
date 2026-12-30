import React, { useState, useEffect, useMemo, useRef } from 'react';
import './cronograma.css';
import TimelineHeader from './TimelineHeader';
import TimelineResourcesList from './TimelineResourcesList';
import TimelineGrid from './TimelineGrid';
import UnassignedBacklogDrawer from './UnassignedBacklogDrawer';
import ModalAsignacionDoble from './ModalAsignacionDoble';
import FichaVisitaDrawer from './FichaVisitaDrawer';
import { calculateOverdueMinutes } from './telegramAlertHelper';
import {
  computeTechLanes,
  computeVisitTimes,
  formatMinutesToTime,
  isCoordinarHorario,
  parseRealTimeToMinutes,
  stripApoyoTag
} from './timelineLayoutHelper';

export default function CronogramaTimeline({
  visitas = [],
  tecnicos = [],
  fechaFiltro,
  setFechaFiltro,
  stats,
  token,
  user,
  activeArea,
  onRefresh,
  loading,
  vistaModo,
  setVistaModo,
  onOpenEditModal
}) {
  const [localVisitas, setLocalVisitas] = useState(visitas);
  const [now, setNow] = useState(new Date());
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [selectedVisitForModal, setSelectedVisitForModal] = useState(null);
  const [selectedVisitForFicha, setSelectedVisitForFicha] = useState(null);
  const [fichaInitialAction, setFichaInitialAction] = useState(null);
  const [dragOverTecnico, setDragOverTecnico] = useState(null);
  const [customLunches, setCustomLunches] = useState({});
  const [pendingMoveConfirm, setPendingMoveConfirm] = useState(null);
  const [undoMoveToast, setUndoMoveToast] = useState(null);
  const undoTimerRef = useRef(null);

  // Mantener localVisitas sincronizado cuando se recargan las visitas del servidor
  useEffect(() => {
    setLocalVisitas(visitas);
    setSelectedVisitForFicha(prev => {
      if (!prev) return null;
      const updated = visitas.find(v => v.id_visita === prev.id_visita);
      return updated ? { ...prev, ...updated } : prev;
    });
  }, [visitas]);

  // Cargar almuerzos personalizados (movibles) del día seleccionado
  useEffect(() => {
    let active = true;
    const fetchAlmuerzos = async () => {
      try {
        const res = await fetch(`/api/cronograma/almuerzos?fecha=${encodeURIComponent(fechaFiltro)}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (active && data.status === 'success') {
          setCustomLunches(data.almuerzos || {});
        }
      } catch (e) {
        console.warn("No se pudieron cargar almuerzos personalizados:", e);
      }
    };
    if (fechaFiltro) fetchAlmuerzos();
    return () => { active = false; };
  }, [fechaFiltro, token]);

  // Reloj en vivo que se actualiza cada 30 segundos
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const getTodayLocal = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const isToday = fechaFiltro === getTodayLocal();

  // Filtrar técnicos visibles según área activa + incluir dinámicamente técnicos de otra área que tengan visita asignada hoy
  const tecnicosVisibles = useMemo(() => {
    const nombresConVisita = new Set();
    const ignorados = new Set(['', 'NO TECNICO', 'SIN ASIGNAR', 'AUTO', 'TECNOLOGIA']);

    localVisitas.forEach(v => {
      const estado = (v.estado || 'PENDIENTE').toUpperCase();
      if (estado === 'CANCELADA' || estado === 'SOLVENTADA_REMOTA') return;
      const pref = (v.preferencia_horaria || '').trim().toUpperCase();
      const isCoordinar = pref.includes('COORDINAR') || pref === 'FLEXIBLE';
      const tp = (v.tecnico_principal || '').trim();
      const ta = (v.tecnico_apoyo || '').trim();
      if (!(estado === 'PENDIENTE' && isCoordinar)) {
        if (!ignorados.has(tp.toUpperCase())) nombresConVisita.add(tp);
        if (!ignorados.has(ta.toUpperCase())) nombresConVisita.add(ta);
      }
    });

    const delArea = [];
    const apoyoOtraArea = [];
    const yaIncluidos = new Set();

    tecnicos.forEach(t => {
      const nombre = (t.nombre || '').trim();
      if (ignorados.has(nombre.toUpperCase())) return;

      const perteneceAlArea =
        (activeArea === 'INSTALACIONES' && (t.area_trabajo === 'INSTALACIONES' || t.area_trabajo === 'MIXTO' || !t.area_trabajo)) ||
        (activeArea === 'SOPORTE' && (t.area_trabajo === 'SOPORTE' || t.area_trabajo === 'MIXTO' || !t.area_trabajo)) ||
        (activeArea !== 'INSTALACIONES' && activeArea !== 'SOPORTE');

      if (t.activo && perteneceAlArea) {
        delArea.push({ ...t, _esApoyoDeOtraArea: false });
        yaIncluidos.add(nombre);
      } else if (nombresConVisita.has(nombre)) {
        apoyoOtraArea.push({
          ...t,
          _esApoyoDeOtraArea: true,
          _areaOrigen: t.area_trabajo || 'OTRA ÁREA'
        });
        yaIncluidos.add(nombre);
      }
    });

    // Fallback por si un técnico tiene visita hoy pero no figuraba en el catálogo activo
    nombresConVisita.forEach(nombre => {
      if (!yaIncluidos.has(nombre)) {
        apoyoOtraArea.push({
          id_tecnico: `extra-${nombre}`,
          nombre,
          activo: 1,
          placa_vehiculo: 'S/P',
          _esApoyoDeOtraArea: true,
          _areaOrigen: 'APOYO'
        });
      }
    });

    return [...delArea, ...apoyoOtraArea];
  }, [tecnicos, activeArea, localVisitas]);

  // Agrupar visitas por técnico principal y calcular atrasos
  const { visitasPorTecnico, cantAtrasadas, cantSinAsignar } = useMemo(() => {
    const map = {};
    let atrasadasCount = 0;
    let sinAsignarCount = 0;

    tecnicosVisibles.forEach(t => {
      map[t.nombre] = [];
    });

    localVisitas.forEach(v => {
      const estado = (v.estado || 'PENDIENTE').toUpperCase();
      // Si la visita está cancelada o solventada por otro depto, no entra al cronograma activo ni a la bandeja
      if (estado === 'CANCELADA' || estado === 'SOLVENTADA_REMOTA') {
        return;
      }

      const tech = (v.tecnico_principal || '').trim();
      const pref = (v.preferencia_horaria || '').trim().toUpperCase();
      const isCoordinar = pref.includes('COORDINAR') || pref === 'FLEXIBLE';
      const isUnassigned = (estado === 'PENDIENTE') && (!tech || tech === 'NO TECNICO' || tech === 'SIN ASIGNAR' || tech === 'AUTO' || isCoordinar);

      if (isUnassigned) {
        sinAsignarCount++;
      }

      let overdueMin = 0;
      if (isToday && !isUnassigned) {
        const nowMin = now.getHours() * 60 + now.getMinutes();
        if (estado === 'PENDIENTE' || estado === 'ASIGNADA') {
          const diffIni = calculateOverdueMinutes(v, now);
          if (diffIni >= 5) overdueMin = diffIni;
        } else if (estado === 'EN_RUTA' || estado === 'EN_SITIO' || estado === 'EN_PROGRESO') {
          const tCalc = computeVisitTimes(v, 7, 21);
          if (tCalc.endMin && nowMin >= tCalc.endMin + 5) {
            overdueMin = nowMin - tCalc.endMin;
          }
        }
      }
      const isOverdue = overdueMin > 0;
      if (isOverdue) atrasadasCount++;

      const vEnriched = {
        ...v,
        _isOverdue: isOverdue,
        _overdueMin: overdueMin
      };

      // 1. Agregar a la fila del Técnico Principal (Titular)
      if (!isUnassigned && map[tech]) {
        map[tech].push({
          ...vEnriched,
          _esApoyo: false,
          _rolCuadrilla: 'TITULAR'
        });
      }

      // 2. Si tiene Técnico de Apoyo, duplicar/reflejar en la fila del Técnico de Apoyo
      const apoyo = (v.tecnico_apoyo || '').trim();
      const hasValidApoyo = apoyo && apoyo !== 'NO TECNICO' && apoyo !== 'SIN ASIGNAR' && apoyo !== tech;
      if (hasValidApoyo && map[apoyo]) {
        // Detectar si fue refuerzo a media visita
        let inicioApoyoMin = null;
        if (v.hora_inicio_apoyo) {
          inicioApoyoMin = parseRealTimeToMinutes(v.hora_inicio_apoyo);
        }
        if (!inicioApoyoMin) {
          const allNotes = `${v.observacion_callcenter || ''} ${v.preferencia_horaria || ''} ${v.informacion_tecnico || ''}`;
          const refuerzoMatch = allNotes.match(/(?:refuerzo|apoyo).*?(?:(?:desde|a\s+partir\s+de)\s*(?:las?)?|a\s+las?|inicia(?:\s+a)?|:)?\s*(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm)?/i);
          if (refuerzoMatch) {
            let rh = parseInt(refuerzoMatch[1], 10);
            const rm = refuerzoMatch[2] ? parseInt(refuerzoMatch[2], 10) : 0;
            const ampm = refuerzoMatch[3] ? refuerzoMatch[3].toLowerCase() : '';
            if (ampm === 'pm' && rh < 12) rh += 12;
            else if (ampm === 'am' && rh === 12) rh = 0;
            else if (allNotes.toLowerCase().includes('tarde') && rh < 12) rh += 12;
            inicioApoyoMin = rh * 60 + rm;
          }
        }

        map[apoyo].push({
          ...vEnriched,
          _esApoyo: true,
          _rolCuadrilla: 'APOYO',
          _titularNombre: tech,
          _inicioApoyoMin: inicioApoyoMin
        });
      }
    });

    return {
      visitasPorTecnico: map,
      cantAtrasadas: atrasadasCount,
      cantSinAsignar: sinAsignarCount
    };
  }, [localVisitas, tecnicosVisibles, isToday, now]);

  // Distribución automática en sub-carriles para evitar que visitas se monten una sobre otra
  const techLayoutMap = useMemo(() => {
    const layout = {};
    const nowMin = isToday ? (now.getHours() * 60 + now.getMinutes()) : null;
    tecnicosVisibles.forEach(t => {
      const list = visitasPorTecnico[t.nombre] || [];
      const cLunch = customLunches[t.nombre] || null;
      layout[t.nombre] = computeTechLanes(list, 7, 21, cLunch, { isToday, nowMin });
    });
    return layout;
  }, [visitasPorTecnico, tecnicosVisibles, customLunches, isToday, now]);

  // Guardar / mover / ocultar bloque de almuerzo de un técnico (optimista + BD)
  const handleSaveLunch = async (techNombre, inicioMin, finMin, oculto = false) => {
    const nuevoAlmuerzo = { inicio_min: inicioMin, fin_min: finMin, oculto: !!oculto };
    setCustomLunches(prev => ({
      ...prev,
      [techNombre]: nuevoAlmuerzo
    }));

    try {
      const res = await fetch('/api/cronograma/almuerzos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          fecha: fechaFiltro,
          tecnico: techNombre,
          inicio_min: inicioMin,
          fin_min: finMin,
          oculto: oculto ? 1 : 0
        })
      });
      const data = await res.json();
      if (data.status !== 'success') {
        console.warn("Error guardando almuerzo:", data.message);
      }
    } catch (e) {
      console.error("Error de red al guardar almuerzo:", e);
    }
  };

  // Extender o reducir duración de una visita arrastrando el borde derecho (Resize)
  const handleResizeVisit = async (visitaObj, newEndMin) => {
    const startMin = visitaObj.startMin;
    const clampedEnd = Math.max(startMin + 30, Math.min(newEndMin, 21 * 60));
    let nuevaPref = `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(clampedEnd)}`;
    const hApoyo = visitaObj.hora_inicio_apoyo || (visitaObj._inicioApoyoMin ? formatMinutesToTime(visitaObj._inicioApoyoMin) : null);
    if (hApoyo && visitaObj.tecnico_apoyo) {
      nuevaPref = `${nuevaPref} (Apoyo desde las ${hApoyo})`;
    } else {
      const matchApoyo = String(visitaObj.preferencia_horaria || '').match(/\((?:apoyo|refuerzo)[^)]*\)/i);
      if (matchApoyo) {
        nuevaPref = `${nuevaPref} ${matchApoyo[0]}`;
      }
    }

    // Optimistic update
    setLocalVisitas(prev => prev.map(v => {
      if (v.id_visita === visitaObj.id_visita) {
        return {
          ...v,
          preferencia_horaria: nuevaPref,
          ventana_inicio_min: startMin,
          ventana_fin_min: clampedEnd
        };
      }
      return v;
    }));

    try {
      const res = await fetch(`/api/visitas/${visitaObj.id_visita}/extender_horario`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          nuevo_fin_min: clampedEnd,
          recorrer_siguientes: false
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        onRefresh();
      } else {
        alert("Error al ajustar duración: " + (data.message || ''));
        onRefresh();
      }
    } catch (e) {
      console.error("Error al redimensionar visita:", e);
      onRefresh();
    }
  };

  const openWhatsAppCambioHorario = (visita, nuevoHorario) => {
    const rawTel = String(visita?.telefonos || '').split(/[\/,\s-]+/)[0].replace(/\D/g, '');
    let telWa = rawTel;
    if (telWa.length === 10 && telWa.startsWith('0')) {
      telWa = '593' + telWa.slice(1);
    } else if (telWa.length === 9 && !telWa.startsWith('593')) {
      telWa = '593' + telWa;
    }
    if (!telWa || telWa.length < 9) {
      alert('El cliente no tiene un número celular válido registrado para WhatsApp.');
      return;
    }
    const horarioLimpio = stripApoyoTag(nuevoHorario);
    const msg = `Hola ${visita.cliente || 'estimado cliente'}, le saludamos de *Futurity* respecto a su visita técnica (#${visita.contrato || visita.id_visita}). Le informamos que su horario de atención fue ajustado para hoy en la franja *${horarioLimpio}*. ¿Nos confirma por favor si podrá recibirnos en ese horario?`;
    window.open(`https://wa.me/${telWa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  // Ejecuta el movimiento en backend y guarda snapshot para poder deshacer en 1 clic
  const executeMoveVisit = async (payload, visitaTarget, { isUndo = false, openWhatsApp = false } = {}) => {
    const prevSnapshot = visitaTarget ? {
      id_visita: visitaTarget.id_visita,
      nuevo_tecnico: visitaTarget.tecnico_principal || 'NO TECNICO',
      tecnico_apoyo: visitaTarget.tecnico_apoyo || '',
      hora_inicio_apoyo: visitaTarget.hora_inicio_apoyo || '',
      nueva_preferencia_horaria: visitaTarget.preferencia_horaria || '',
      ventana_inicio_min: visitaTarget.ventana_inicio_min || 0,
      ventana_fin_min: visitaTarget.ventana_fin_min || 0
    } : null;

    // 1. Actualización optimista inmediata en la UI para respuesta instantánea y fluida
    setLocalVisitas(prev => prev.map(v => {
      if (v.id_visita === payload.id_visita) {
        return {
          ...v,
          tecnico_principal: payload.nuevo_tecnico,
          tecnico_apoyo: payload.tecnico_apoyo || '',
          hora_inicio_apoyo: payload.hora_inicio_apoyo !== undefined ? payload.hora_inicio_apoyo : v.hora_inicio_apoyo,
          horario_comprometido: v.horario_comprometido || v.preferencia_horaria || '',
          preferencia_horaria: payload.nueva_preferencia_horaria || v.preferencia_horaria,
          ventana_inicio_min: payload.ventana_inicio_min,
          ventana_fin_min: payload.ventana_fin_min
        };
      }
      return v;
    }));

    try {
      const formData = new URLSearchParams({
        tecnico_principal: payload.nuevo_tecnico,
        tecnico_apoyo: payload.tecnico_apoyo || '',
        hora_inicio_apoyo: payload.hora_inicio_apoyo || '',
        preferencia_horaria: payload.nueva_preferencia_horaria || '',
        ventana_inicio_min: String(payload.ventana_inicio_min || 0),
        ventana_fin_min: String(payload.ventana_fin_min || 0)
      });

      const res = await fetch(`/api/visitas/${payload.id_visita}/reasignar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      const data = await res.json();
      if (data.status === 'success' || data.status === 'ok') {
        if (!isUndo && prevSnapshot && visitaTarget) {
          if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
          setUndoMoveToast({
            visita: visitaTarget,
            prevSnapshot,
            newHorario: stripApoyoTag(payload.nueva_preferencia_horaria || visitaTarget.preferencia_horaria),
            newTech: payload.nuevo_tecnico
          });
          undoTimerRef.current = setTimeout(() => {
            setUndoMoveToast(null);
          }, 8000);
        } else if (isUndo) {
          setUndoMoveToast(null);
        }

        if (openWhatsApp && visitaTarget) {
          openWhatsAppCambioHorario(visitaTarget, payload.nueva_preferencia_horaria || visitaTarget.preferencia_horaria);
        }
        onRefresh();
      } else {
        alert("Error al mover visita: " + (data.message || ''));
        onRefresh();
      }
    } catch (e) {
      console.error("Error en drag & drop de visita:", e);
      alert("Error de conexión al actualizar el cronograma.");
      onRefresh();
    }
  };

  // Manejador de Drop desde Timeline o Backlog (con confirmación si mueve una hora fija pactada)
  const handleDropVisit = async (payload) => {
    const visitaTarget = localVisitas.find(v => v.id_visita === payload.id_visita);
    if (!visitaTarget) return;

    const est = (visitaTarget.estado || '').toUpperCase();
    if (est === 'FINALIZADA' || est === 'EN_SITIO' || est === 'EN_PROGRESO') {
      return;
    }

    const prevTimes = computeVisitTimes(visitaTarget, 7, 21);
    const oldStart = prevTimes.startMin;
    const oldEnd = prevTimes.endMin;
    const newStart = payload.ventana_inicio_min || 0;
    const newEnd = payload.ventana_fin_min || 0;

    const timeChanged = newStart > 0 && (Math.abs(newStart - oldStart) >= 5 || Math.abs(newEnd - oldEnd) >= 5);
    const techChanged = (payload.nuevo_tecnico || '') !== (visitaTarget.tecnico_principal || '');
    if (!timeChanged && !techChanged) return;

    // Verificar si la visita tenía un horario fijo acordado (no COORDINAR/FLEXIBLE)
    const oldPrefClean = stripApoyoTag(visitaTarget.preferencia_horaria);
    const pactadoClean = stripApoyoTag(visitaTarget.horario_comprometido || visitaTarget.preferencia_horaria);
    const hasFixedCommittedHour = !isCoordinarHorario(visitaTarget.preferencia_horaria) || !isCoordinarHorario(pactadoClean);

    if (timeChanged && hasFixedCommittedHour) {
      setPendingMoveConfirm({
        payload,
        visita: visitaTarget,
        pactado: pactadoClean,
        oldPref: oldPrefClean || `${formatMinutesToTime(oldStart)} - ${formatMinutesToTime(oldEnd)}`,
        newPref: stripApoyoTag(payload.nueva_preferencia_horaria),
        oldTech: visitaTarget.tecnico_principal || 'Sin asignar',
        newTech: payload.nuevo_tecnico,
        techChanged
      });
      return;
    }

    await executeMoveVisit(payload, visitaTarget);
  };

  // Manejador para confirmar asignación desde Modal (doble técnico)
  const handleAssignFromModal = async (data) => {
    const formData = new URLSearchParams({
      tecnico_principal: data.tecnico_principal,
      tecnico_apoyo: data.tecnico_apoyo || '',
      hora_inicio_apoyo: data.hora_inicio_apoyo || data.hora_inicio_refuerzo || '',
      preferencia_horaria: data.preferencia_horaria || ''
    });

    const res = await fetch(`/api/visitas/${data.id_visita}/reasignar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });

    const resData = await res.json();
    if (resData.status === 'success' || resData.status === 'ok') {
      onRefresh();
    } else {
      throw new Error(resData.message || 'Error en el servidor');
    }
  };

  return (
    <div className="cronograma-container">
      {/* Barra de herramientas superior */}
      <TimelineHeader
        fechaFiltro={fechaFiltro}
        setFechaFiltro={setFechaFiltro}
        stats={stats}
        cantAtrasadas={cantAtrasadas}
        cantSinAsignar={cantSinAsignar}
        backlogOpen={backlogOpen}
        setBacklogOpen={setBacklogOpen}
        vistaModo={vistaModo}
        setVistaModo={setVistaModo}
        onRefresh={onRefresh}
        loading={loading}
      />

      {/* Banner informativo de modo prueba Beta */}
      <div style={{
        background: 'rgba(99, 102, 241, 0.08)',
        borderBottom: '1px solid rgba(99, 102, 241, 0.2)',
        padding: '8px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: '0.8rem',
        color: '#4f46e5'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{
            background: '#6366f1',
            color: 'white',
            padding: '2px 6px',
            borderRadius: '6px',
            fontSize: '0.68rem',
            fontWeight: 800
          }}>
            BETA PRUEBAS
          </span>
          <span>
            <strong>Cronograma Gantt Interactivo:</strong> Arrastra tarjetas entre técnicos para reasignar o en la línea de tiempo para reprogramar la hora estimada.
          </span>
        </div>

        <span style={{ fontSize: '0.75rem', opacity: 0.9 }}>
          💡 Tip: Abre la <strong>Bandeja Backlog</strong> para ubicar tickets pendientes.
        </span>
      </div>

      {/* Viewport del Gantt (Recursos a la izquierda + Grilla horizontal) */}
      <div className="cronograma-viewport">
        {/* Eje Vertical: Lista de Técnicos */}
        <TimelineResourcesList
          tecnicos={tecnicosVisibles}
          visitasPorTecnico={visitasPorTecnico}
          techLayoutMap={techLayoutMap}
          dragOverTecnico={dragOverTecnico}
          activeArea={activeArea}
          onAddLunch={(techNombre) => handleSaveLunch(techNombre, 13 * 60, 14 * 60, false)}
        />

        {/* Eje Horizontal: Canvas con Horas y Visitas */}
        <TimelineGrid
          tecnicos={tecnicosVisibles}
          visitasPorTecnico={visitasPorTecnico}
          techLayoutMap={techLayoutMap}
          isToday={isToday}
          now={now}
          startHour={7}
          endHour={21}
          dragOverTecnico={dragOverTecnico}
          setDragOverTecnico={setDragOverTecnico}
          onDropVisit={handleDropVisit}
          onSaveLunch={handleSaveLunch}
          onResizeVisit={handleResizeVisit}
          onOpenEdit={(v) => {
            setFichaInitialAction(null);
            setSelectedVisitForFicha(v);
          }}
        />
      </div>

      {/* Bandeja de Visitas Sin Asignar (Slide-over Drawer independiente, fuera del viewport con scroll) */}
      <UnassignedBacklogDrawer
        isOpen={backlogOpen}
        onClose={() => setBacklogOpen(false)}
        visitas={localVisitas}
        onOpenAssignModal={(v) => {
          setFichaInitialAction(null);
          setSelectedVisitForFicha(v);
        }}
      />

      {/* Ficha Operativa Lateral (Slide-over Drawer) con Toda la Información Técnica */}
      <FichaVisitaDrawer
        isOpen={!!selectedVisitForFicha}
        onClose={() => {
          setSelectedVisitForFicha(null);
          setFichaInitialAction(null);
        }}
        visita={selectedVisitForFicha}
        initialAction={fichaInitialAction}
        token={token}
        activeArea={activeArea}
        tecnicos={tecnicos}
        onRefresh={onRefresh}
        onOpenAssignCuadrilla={(v) => {
          setSelectedVisitForFicha(null);
          setFichaInitialAction(null);
          setSelectedVisitForModal(v);
        }}
        onOpenEditModal={onOpenEditModal}
      />

      {/* Modal de Asignación / Cuadrilla Doble */}
      <ModalAsignacionDoble
        isOpen={!!selectedVisitForModal}
        onClose={() => setSelectedVisitForModal(null)}
        visita={selectedVisitForModal}
        tecnicos={tecnicos}
        onConfirm={handleAssignFromModal}
      />

      {/* Modal de Confirmación al Mover una Visita con Horario Pactado */}
      {pendingMoveConfirm && (
        <div
          className="crono-modal-overlay"
          style={{ zIndex: 9999 }}
          onClick={() => setPendingMoveConfirm(null)}
        >
          <div
            className="crono-modal-box"
            style={{ maxWidth: '470px', width: '92%', borderRadius: '18px', overflow: 'hidden', background: '#ffffff' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              padding: '16px 20px',
              background: 'linear-gradient(135deg, #b45309 0%, #d97706 100%)',
              color: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="fa-solid fa-clock-rotate-left"></i> Confirmar Cambio de Horario
                </h4>
                <span style={{ fontSize: '0.78rem', opacity: 0.92 }}>
                  Ticket #{pendingMoveConfirm.visita.contrato || pendingMoveConfirm.visita.id_visita} • {pendingMoveConfirm.visita.cliente}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPendingMoveConfirm(null)}
                style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800 }}
              >
                &times;
              </button>
            </div>

            <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px', color: '#1e293b' }}>
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '12px', padding: '12px 14px', fontSize: '0.84rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ color: '#92400e', fontWeight: 700 }}>📌 Pactado con cliente:</span>
                  <strong style={{ color: '#b45309' }}>{pendingMoveConfirm.pactado}</strong>
                </div>
                {pendingMoveConfirm.oldPref !== pendingMoveConfirm.pactado && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.8rem' }}>
                    <span style={{ color: '#64748b' }}>Horario anterior en Gantt:</span>
                    <span>{pendingMoveConfirm.oldPref}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px dashed #fcd34d' }}>
                  <span style={{ color: '#0f172a', fontWeight: 700 }}>➡️ Nuevo horario:</span>
                  <strong style={{ color: '#4f46e5' }}>{pendingMoveConfirm.newPref}</strong>
                </div>
                {pendingMoveConfirm.techChanged && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.8rem' }}>
                    <span style={{ color: '#64748b' }}>Técnico asignado:</span>
                    <strong>{pendingMoveConfirm.oldTech} → {pendingMoveConfirm.newTech}</strong>
                  </div>
                )}
              </div>

              <p style={{ margin: 0, fontSize: '0.8rem', color: '#475569', lineHeight: 1.4 }}>
                El cliente espera la visita en el horario pactado. El sistema conservará la referencia original por si necesitas restaurarla luego.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={async () => {
                      const { payload, visita } = pendingMoveConfirm;
                      setPendingMoveConfirm(null);
                      await executeMoveVisit(payload, visita);
                    }}
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#4f46e5',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer'
                    }}
                  >
                    ✓ Confirmar Movimiento
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const { payload, visita } = pendingMoveConfirm;
                      setPendingMoveConfirm(null);
                      await executeMoveVisit(payload, visita, { openWhatsApp: true });
                    }}
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#16a34a',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    <i className="fa-brands fa-whatsapp"></i> Mover y Avisar
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const { visita } = pendingMoveConfirm;
                      setPendingMoveConfirm(null);
                      setFichaInitialAction('reagendar');
                      setSelectedVisitForFicha(visita);
                    }}
                    style={{
                      background: '#fff7ed',
                      border: '1px solid #fed7aa',
                      color: '#c2410c',
                      padding: '7px 10px',
                      borderRadius: '8px',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    📅 Cliente no recibe → Reagendar otro día
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingMoveConfirm(null)}
                    style={{
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      color: '#475569',
                      padding: '7px 14px',
                      borderRadius: '8px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast flotante para Deshacer el último movimiento */}
      {undoMoveToast && (
        <div style={{
          position: 'fixed',
          bottom: '22px',
          right: '24px',
          zIndex: 9998,
          background: '#0f172a',
          color: '#ffffff',
          padding: '11px 16px',
          borderRadius: '12px',
          boxShadow: '0 10px 25px rgba(0,0,0,0.28)',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          fontSize: '0.82rem',
          border: '1px solid rgba(255,255,255,0.12)'
        }}>
          <span>
            <i className="fa-solid fa-arrows-up-down-left-right" style={{ color: '#38bdf8', marginRight: '6px' }}></i>
            <strong>#{undoMoveToast.visita.contrato || undoMoveToast.visita.id_visita}</strong> movida a{' '}
            <strong>{undoMoveToast.newHorario}</strong> ({undoMoveToast.newTech.split(' ')[0]})
          </span>
          <button
            type="button"
            onClick={() => executeMoveVisit(undoMoveToast.prevSnapshot, undoMoveToast.visita, { isUndo: true })}
            style={{
              background: '#f59e0b',
              color: '#0f172a',
              border: 'none',
              borderRadius: '8px',
              padding: '5px 11px',
              fontWeight: 800,
              fontSize: '0.76rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            ↩️ Deshacer
          </button>
          <button
            type="button"
            onClick={() => setUndoMoveToast(null)}
            style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1rem', lineHeight: 1 }}
            title="Cerrar aviso"
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
}
