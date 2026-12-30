/**
 * Helper para cálculo de tiempos, detección de solapamientos (conflictos)
 * y empaquetado inteligente en sub-carriles (multi-lane interval packing).
 */

// Convierte hora real ("HH:MM:SS", "HH:MM", "YYYY-MM-DD HH:MM:SS") a minutos desde 00:00
export function parseRealTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const s = String(timeStr).trim();
  const match = s.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

// Extrae minuto de inicio (0-1440), duración y porcentajes horizontal (leftPct, widthPct)
export function computeVisitTimes(v, startHour = 7, endHour = 21, options = {}) {
  const { isToday = false, nowMin = null } = options || {};
  const totalMinutes = (endHour - startHour) * 60;
  let startMin = null;
  let endMin = null;
  let durationMin = 90; // Duración base por defecto

  let hasExplicitRange = false;

  // 1. Extraer rango horario desde preferencia_horaria (ej: "08:00 - 10:00", "09:15 - 10:45", "11:30 - 14:00", "11h30 - 14h00")
  if (v.preferencia_horaria) {
    const raw = String(v.preferencia_horaria).toLowerCase().trim();
    const rangeMatch = raw.match(/(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm)?\s*(?:-|a|hasta|\/)\s*(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm)?/i);

    if (rangeMatch) {
      let h1 = parseInt(rangeMatch[1], 10);
      const m1 = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : 0;
      const mod1 = rangeMatch[3] ? rangeMatch[3].toLowerCase() : '';
      let h2 = parseInt(rangeMatch[4], 10);
      const m2 = rangeMatch[5] ? parseInt(rangeMatch[5], 10) : 0;
      const mod2 = rangeMatch[6] ? rangeMatch[6].toLowerCase() : '';

      if ((mod1 === 'pm' || raw.includes('tarde')) && h1 < 12 && !raw.startsWith('12')) h1 += 12;
      if ((mod2 === 'pm' || h2 < h1 || (h2 >= 1 && h2 <= 7 && h1 >= 8)) && h2 < 12) h2 += 12;

      startMin = h1 * 60 + m1;
      endMin = h2 * 60 + m2;
      hasExplicitRange = true;
    } else {
      const singleMatch = raw.match(/(\d{1,2})(?:[:hH](\d{2}))?/);
      if (singleMatch) {
        let h = parseInt(singleMatch[1], 10);
        const m = singleMatch[2] ? parseInt(singleMatch[2], 10) : 0;
        if (raw.includes('pm') && h < 12) h += 12;
        else if (raw.includes('tarde') && h < 12) h += 12;
        startMin = h * 60 + m;
      } else if (raw.includes('mañana') || raw.includes('manana')) {
        startMin = 9 * 60;
        endMin = 12 * 60;
        hasExplicitRange = true;
      } else if (raw.includes('tarde')) {
        startMin = 14 * 60;
        endMin = 18 * 60;
        hasExplicitRange = true;
      }
    }
  }

  // 2. Si la visita NO tiene un rango de texto explícito pero tiene ventana en BD (o fue arrastrada)
  const prefUpper = String(v.preferencia_horaria || '').trim().toUpperCase();
  const isCoordinar = prefUpper === '' || prefUpper.includes('COORDINAR') || prefUpper.includes('CUALQUIER');
  if (!hasExplicitRange && v.ventana_inicio_min && v.ventana_inicio_min > 0) {
    startMin = v.ventana_inicio_min;
    if (v.ventana_fin_min && v.ventana_fin_min > v.ventana_inicio_min) {
      const dbDur = v.ventana_fin_min - v.ventana_inicio_min;
      // Si es ventana abierta de COORDINAR (> 4h, ej: 08:00-18:00 = 600m), usar bloque estimado realista de 90 min
      endMin = (isCoordinar && dbDur > 240) ? (startMin + 90) : v.ventana_fin_min;
    }
  }

  if (startMin === null) {
    startMin = 8 * 60 + 30; // 08:30 por defecto
  }

  // 3. Caso especial: Técnico de apoyo como refuerzo
  let inicioApoyoMin = v._inicioApoyoMin;
  if (!inicioApoyoMin && v.hora_inicio_apoyo) {
    inicioApoyoMin = parseRealTimeToMinutes(v.hora_inicio_apoyo);
  }
  if (!inicioApoyoMin && v._esApoyo) {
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

  if (v._esApoyo && inicioApoyoMin && inicioApoyoMin > startMin) {
    startMin = inicioApoyoMin;
  }

  if (endMin !== null && endMin > startMin) {
    durationMin = endMin - startMin;
  } else {
    endMin = startMin + durationMin;
  }

  // 4. Tiempos reales de campo (en ruta, inicio en sitio y fin real)
  const enRutaMin = parseRealTimeToMinutes(v.hora_en_ruta);
  const realIniMin = parseRealTimeToMinutes(v.hora_inicio_visita);
  const realFinMin = parseRealTimeToMinutes(v.hora_fin_visita);

  let adjustedByFinish = false;
  let adjustedByLive = false;
  let realFinStr = null;
  let realWorkMin = null;
  let realRouteMin = null;
  const estadoUpper = (v.estado || '').toUpperCase();

  if (enRutaMin !== null) {
    if (realIniMin !== null && realIniMin >= enRutaMin) {
      realRouteMin = realIniMin - enRutaMin;
    } else if (isToday && estadoUpper === 'EN_RUTA' && nowMin !== null && nowMin >= enRutaMin) {
      realRouteMin = nowMin - enRutaMin;
    }
  }

  // Si ya está FINALIZADA, ajustar inicio Y fin reales (tanto si terminó antes como si se extendió después)
  if (estadoUpper === 'FINALIZADA' && realFinMin !== null && realFinMin >= startHour * 60) {
    const clampedFinMin = Math.min(realFinMin, endHour * 60);
    realFinStr = formatMinutesToTime(realFinMin);

    if (realIniMin !== null && realIniMin >= startHour * 60 && realIniMin <= realFinMin) {
      const effectiveStart = (v._esApoyo && inicioApoyoMin && inicioApoyoMin > realIniMin && inicioApoyoMin < realFinMin)
        ? inicioApoyoMin
        : realIniMin;
      startMin = Math.max(startHour * 60, Math.min(effectiveStart, endHour * 60 - 25));
      realWorkMin = Math.max(0, realFinMin - effectiveStart);
      endMin = Math.max(startMin + 25, clampedFinMin);
      durationMin = endMin - startMin;
      adjustedByFinish = true;
    } else {
      realWorkMin = Math.max(0, realFinMin - startMin);
      endMin = Math.max(startMin + 25, clampedFinMin);
      durationMin = endMin - startMin;
      adjustedByFinish = true;
    }
  } else if (isToday && (estadoUpper === 'EN_SITIO' || estadoUpper === 'EN_PROGRESO') && nowMin !== null) {
    // En progreso hoy: ajustar inicio si ya arrancó y estirar el fin en vivo si ya rebasó el estimado
    if (realIniMin !== null && realIniMin >= startHour * 60 && realIniMin <= endHour * 60 - 25) {
      const effectiveStart = (v._esApoyo && inicioApoyoMin && inicioApoyoMin > realIniMin)
        ? inicioApoyoMin
        : realIniMin;
      startMin = effectiveStart;
      realWorkMin = Math.max(0, nowMin - effectiveStart);
    }
    if (nowMin > endMin && nowMin > startMin) {
      endMin = Math.min(endHour * 60, Math.max(startMin + 25, nowMin));
      adjustedByLive = true;
    }
    durationMin = Math.max(25, endMin - startMin);
  }

  // Limitar duración para que no sobrepase el final operativo del timeline (endHour * 60)
  const minDur = (adjustedByFinish || adjustedByLive) ? 25 : 30;
  const maxDur = Math.max(minDur, endHour * 60 - startMin);
  durationMin = Math.max(minDur, Math.min(durationMin, maxDur));
  const calculatedEndMin = startMin + durationMin;

  const startOffset = Math.max(0, startMin - startHour * 60);
  const leftPct = Math.max(0, Math.min((startOffset / totalMinutes) * 100, 96));
  const widthPct = Math.max(3.0, Math.min((durationMin / totalMinutes) * 100, 100 - leftPct));

  return {
    startMin,
    endMin: calculatedEndMin,
    durationMin,
    realWorkMin,
    realRouteMin,
    leftPct,
    widthPct,
    adjustedByFinish,
    adjustedByLive,
    realFinStr,
    displayTimeStr: adjustedByFinish
      ? `✓ ${formatMinutesToTime(startMin)} - ${realFinStr}`
      : adjustedByLive
        ? `● ${formatMinutesToTime(startMin)} - ${formatMinutesToTime(calculatedEndMin)}`
        : (v._esApoyo && inicioApoyoMin
          ? `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(calculatedEndMin)} (Apoyo)`
          : (v.preferencia_horaria || `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(calculatedEndMin)}`))
  };
}

/**
 * Organiza las visitas de un técnico en sub-carriles para que NUNCA se monten una sobre otra.
 * Detecta si hay solapamientos reales y asigna índices de carril (laneIndex: 0, 1, 2...).
 */
export function computeTechLanes(visitas = [], startHour = 7, endHour = 21, customLunch = null, options = {}) {
  if (!visitas || visitas.length === 0) {
    const lunchOnly = computeLunchSlot([], startHour, endHour, customLunch, options);
    return {
      visitasConLayout: [],
      maxLanes: 1,
      rowHeight: 94,
      conflictCount: 0,
      lunchSlot: lunchOnly,
      travelSegments: [],
      workSummary: {
        siteMinutesTotal: 0,
        siteMinutesReal: 0,
        siteMinutesPlanned: 0,
        routeMinutesReal: 0,
        routeSegmentsMin: 0,
        hasRealSite: false,
        hasRealRoute: false
      }
    };
  }

  // 1. Calcular tiempos iniciales para cada visita
  const list = visitas.map(v => {
    const times = computeVisitTimes(v, startHour, endHour, options);
    return {
      ...v,
      ...times,
      hasConflict: false,
      laneIndex: 0
    };
  });

  // 2. Detectar solapamientos (conflictos) entre visitas del mismo técnico
  let conflictCount = 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const vA = list[i];
      const vB = list[j];
      // Se solapan si el inicio de A es menor al fin de B y el inicio de B es menor al fin de A
      // (con 2 min de tolerancia para visitas consecutivas como 10:00 y 10:00)
      if (vA.startMin < vB.endMin - 2 && vB.startMin < vA.endMin - 2) {
        vA.hasConflict = true;
        vB.hasConflict = true;
        conflictCount++;
      }
    }
  }

  // 3. Ordenar cronológicamente por hora de inicio
  list.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  // 4. Algoritmo de empaquetado en sub-carriles (Greedy Interval Coloring)
  // lanesEndMin guarda el minuto visual en que se desocupa cada sub-carril
  // (incluye el ancho mínimo visual de ~3.0% + margen para evitar que tarjetas cortas queden debajo de la siguiente)
  const totalGridMinutes = Math.max(60, (endHour - startHour) * 60);
  const minVisualSpanMin = Math.ceil(totalGridMinutes * 0.032) + 2;
  const lanesEndMin = [];

  list.forEach(v => {
    const visualEndMin = Math.max(v.endMin, v.startMin + minVisualSpanMin);
    let placed = false;
    for (let l = 0; l < lanesEndMin.length; l++) {
      // Si el carril se desocupa antes o justo cuando empieza la visita, lo reutilizamos
      if (lanesEndMin[l] <= v.startMin) {
        v.laneIndex = l;
        lanesEndMin[l] = visualEndMin;
        placed = true;
        break;
      }
    }
    if (!placed) {
      // Necesita un nuevo sub-carril paralelo
      v.laneIndex = lanesEndMin.length;
      lanesEndMin.push(visualEndMin);
    }
  });

  const maxLanes = Math.max(1, lanesEndMin.length);
  // Si maxLanes === 1: altura estándar de 94px
  // Si maxLanes > 1: 16px padding + maxLanes * 46px
  const rowHeight = maxLanes > 1 ? Math.max(94, 16 + maxLanes * 46) : 94;

  const visitasConLayout = list.map(v => ({
    ...v,
    maxLanes
  }));

  const computedLunch = computeLunchSlot(list, startHour, endHour, customLunch, options);
  const travelSegments = computeTravelSegments(list, computedLunch, startHour, endHour, options);

  // 5. Resumen operativo de horas en sitio vs horas en ruta
  let siteMinutesReal = 0;
  let siteMinutesPlanned = 0;
  let routeMinutesReal = 0;
  let hasRealSite = false;
  let hasRealRoute = false;

  list.forEach(v => {
    if (v.realWorkMin !== null && v.realWorkMin !== undefined) {
      siteMinutesReal += v.realWorkMin;
      hasRealSite = true;
    } else {
      siteMinutesPlanned += v.durationMin || 0;
    }
    if (v.realRouteMin !== null && v.realRouteMin !== undefined) {
      routeMinutesReal += v.realRouteMin;
      hasRealRoute = true;
    }
  });

  const routeSegmentsMin = travelSegments.reduce((acc, seg) => acc + (seg.kind === 'wait' ? 0 : (seg.durationMin || 0)), 0);

  return {
    visitasConLayout,
    maxLanes,
    rowHeight,
    conflictCount,
    lunchSlot: computedLunch,
    travelSegments,
    workSummary: {
      siteMinutesTotal: siteMinutesReal + siteMinutesPlanned,
      siteMinutesReal,
      siteMinutesPlanned,
      routeMinutesReal,
      routeSegmentsMin,
      hasRealSite,
      hasRealRoute
    }
  };
}

export function formatMinutesToTime(totalMin) {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Calcula el bloque dinámico o personalizado de almuerzo (movible) para un técnico.
 */
export function computeLunchSlot(visitas = [], startHour = 7, endHour = 21, customLunch = null, options = {}) {
  const items = (visitas || []).map(v =>
    (v.startMin !== undefined && v.endMin !== undefined)
      ? v
      : { ...v, ...computeVisitTimes(v, startHour, endHour, options) }
  );
  items.sort((a, b) => a.startMin - b.startMin);

  let lunchStartMin = null;
  let lunchEndMin = null;
  let isCustom = false;

  if (customLunch) {
    if (customLunch.oculto) {
      return null;
    }
    lunchStartMin = customLunch.inicio_min;
    lunchEndMin = customLunch.fin_min || (lunchStartMin + 60);
    isCustom = true;
  } else {
    if (!items.length) return null;

    const earliestStart = items[0].startMin;
    // Si la primera visita del día inicia a las 12:00 (720 min) o más tarde: viene almorzado
    if (earliestStart >= 12 * 60) {
      return null;
    }

    // Buscar la última visita de la mañana (que inicie antes de las 14:00)
    const morningVisits = items.filter(it => it.startMin < 14 * 60);
    if (morningVisits.length === 0) {
      return null;
    }

    const lastMorning = morningVisits[morningVisits.length - 1];
    lunchStartMin = lastMorning.endMin;

    // Ajustes de sentido común: si la visita terminó antes de las 11:30, almuerzo estándar 12:30-13:30
    if (lunchStartMin < 11 * 60 + 30) {
      lunchStartMin = 12 * 60 + 30;
    }
    lunchEndMin = lunchStartMin + 60;
  }

  const lunchDuration = Math.max(30, lunchEndMin - lunchStartMin);
  const totalMinutes = (endHour - startHour) * 60;
  const startOffset = Math.max(0, lunchStartMin - startHour * 60);
  const leftPct = Math.max(0, Math.min((startOffset / totalMinutes) * 100, 96));
  const widthPct = Math.max(3, Math.min((lunchDuration / totalMinutes) * 100, 100 - leftPct));

  // Buscar la siguiente visita para el recordatorio de salida
  const nextVisitItem = items.find(it => it.startMin >= lunchEndMin - 15);

  return {
    startMin: lunchStartMin,
    endMin: lunchEndMin,
    durationMin: lunchDuration,
    leftPct,
    widthPct,
    isCustom,
    horaInicioStr: formatMinutesToTime(lunchStartMin),
    horaFinStr: formatMinutesToTime(lunchEndMin),
    horaStr: `${formatMinutesToTime(lunchStartMin)} - ${formatMinutesToTime(lunchEndMin)}`,
    nextVisit: nextVisitItem || null
  };
}

/**
 * Obtiene el rango real [rStart, rEnd] desde que el técnico presiona "En camino" (hora_en_ruta)
 * hasta que inicia la visita en sitio (hora_inicio_visita o ahora si sigue EN_RUTA).
 */
function resolveRealRouteInterval(v, startHour, endHour, options = {}) {
  if (!v || v._esApoyo) return null;
  const enRutaMin = parseRealTimeToMinutes(v.hora_en_ruta);
  if (enRutaMin === null) return null;

  const { isToday = false, nowMin = null } = options || {};
  const realIniMin = parseRealTimeToMinutes(v.hora_inicio_visita);
  const estadoUpper = (v.estado || '').toUpperCase();
  const minBound = startHour * 60;
  const maxBound = endHour * 60;

  let routeEnd = null;
  if (realIniMin !== null && realIniMin > enRutaMin) {
    routeEnd = Math.min(v.startMin ?? realIniMin, realIniMin);
  } else if (estadoUpper === 'EN_RUTA') {
    const liveEnd = (isToday && nowMin !== null) ? nowMin : (v.startMin ?? enRutaMin);
    routeEnd = Math.min(v.startMin ?? liveEnd, Math.max(enRutaMin + 2, liveEnd));
  }
  if (routeEnd === null) return null;

  const rStart = Math.max(minBound, enRutaMin);
  const rEnd = Math.min(maxBound, routeEnd);
  if (rEnd - rStart < 2) return null;

  return { rStart, rEnd, isLive: estadoUpper === 'EN_RUTA' && realIniMin === null };
}

function buildSegmentObj({ id, kind, startMin, endMin, startHour, totalMinutes, fromSector, toSector, sameSector = false, visitaTarget = null }) {
  const dur = Math.max(1, endMin - startMin);
  return {
    id,
    kind, // 'wait' | 'route-real' | 'route-est'
    startMin,
    endMin,
    durationMin: dur,
    leftPct: ((startMin - startHour * 60) / totalMinutes) * 100,
    widthPct: (dur / totalMinutes) * 100,
    fromSector: fromSector || 'S/S',
    toSector: toSector || 'S/S',
    sameSector,
    isShort: dur < 25,
    horaStr: `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(endMin)}`,
    enRutaStr: formatMinutesToTime(startMin),
    llegadaStr: formatMinutesToTime(endMin),
    contrato: visitaTarget ? (visitaTarget.contrato || visitaTarget.id_visita) : '',
    cliente: visitaTarget ? (visitaTarget.cliente || '') : ''
  };
}

function appendIntervalSegments(segments, {
  baseId,
  gapStart,
  gapEnd,
  fromSector,
  toSector,
  targetVisit = null,
  startHour,
  endHour,
  totalMinutes,
  options,
  minEstGap = 10
}) {
  if (gapEnd <= gapStart) return;
  const sameSector = Boolean(
    fromSector && toSector && fromSector.trim().toLowerCase() === toSector.trim().toLowerCase()
  );

  const realRoute = resolveRealRouteInterval(targetVisit, startHour, endHour, options);
  if (realRoute) {
    const rStart = Math.max(gapStart, realRoute.rStart);
    const rEnd = Math.min(gapEnd, realRoute.rEnd);

    if (rEnd - rStart >= 2) {
      if (rStart - gapStart >= 5) {
        segments.push(buildSegmentObj({
          id: `${baseId}-wait`,
          kind: 'wait',
          startMin: gapStart,
          endMin: rStart,
          startHour,
          totalMinutes,
          fromSector,
          toSector,
          sameSector,
          visitaTarget: targetVisit
        }));
      }

      segments.push(buildSegmentObj({
        id: `${baseId}-real`,
        kind: 'route-real',
        startMin: rStart,
        endMin: rEnd,
        startHour,
        totalMinutes,
        fromSector,
        toSector,
        sameSector,
        visitaTarget: targetVisit
      }));

      if (realRoute.isLive && gapEnd - rEnd >= 5) {
        segments.push(buildSegmentObj({
          id: `${baseId}-tail`,
          kind: 'wait',
          startMin: rEnd,
          endMin: gapEnd,
          startHour,
          totalMinutes,
          fromSector,
          toSector,
          sameSector,
          visitaTarget: targetVisit
        }));
      }
      return;
    }
  }

  if (gapEnd - gapStart >= minEstGap) {
    segments.push(buildSegmentObj({
      id: baseId,
      kind: 'route-est',
      startMin: gapStart,
      endMin: gapEnd,
      startHour,
      totalMinutes,
      fromSector,
      toSector,
      sameSector,
      visitaTarget: targetVisit
    }));
  }
}

/**
 * Detecta espacios entre visitas consecutivas y los divide en Espera (gris) y En Camino real (ámbar)
 * usando hora_en_ruta -> hora_inicio_visita cuando esté disponible.
 */
export function computeTravelSegments(visitas = [], lunchSlot = null, startHour = 7, endHour = 21, options = {}) {
  if (!visitas || visitas.length === 0) return [];

  const totalMinutes = (endHour - startHour) * 60;
  const sorted = [...visitas]
    .map(v => (
      (v.startMin !== undefined && v.endMin !== undefined)
        ? v
        : { ...v, ...computeVisitTimes(v, startHour, endHour, options) }
    ))
    .sort((a, b) => a.startMin - b.startMin);

  const segments = [];

  // 0. Tramo "En camino" previo a la primera visita del día (si presionó En camino antes de iniciar)
  const firstVisit = sorted[0];
  const firstRoute = resolveRealRouteInterval(firstVisit, startHour, endHour, options);
  if (firstRoute) {
    let rStart = firstRoute.rStart;
    const rEnd = Math.min(firstVisit.startMin, firstRoute.rEnd);
    if (lunchSlot && lunchSlot.endMin > rStart && lunchSlot.startMin < rEnd) {
      if (lunchSlot.endMin < rEnd) rStart = Math.max(rStart, lunchSlot.endMin);
    }
    if (rEnd - rStart >= 2) {
      segments.push(buildSegmentObj({
        id: `travel-first-${firstVisit.id_visita}-real`,
        kind: 'route-real',
        startMin: rStart,
        endMin: rEnd,
        startHour,
        totalMinutes,
        fromSector: 'Inicio jornada',
        toSector: firstVisit.sector || 'S/S',
        sameSector: false,
        visitaTarget: firstVisit
      }));
    }
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];

    const gapStart = curr.endMin;
    const gapEnd = next.startMin;

    if (gapEnd <= gapStart) continue; // No hay espacio libre (o están solapadas)

    // Si el almuerzo cae en medio de este hueco
    if (lunchSlot && lunchSlot.startMin >= gapStart && lunchSlot.endMin <= gapEnd) {
      if (lunchSlot.startMin - gapStart >= 12) {
        segments.push(buildSegmentObj({
          id: `travel-${curr.id_visita}-pre-lunch`,
          kind: 'route-est',
          startMin: gapStart,
          endMin: lunchSlot.startMin,
          startHour,
          totalMinutes,
          fromSector: curr.sector || 'S/S',
          toSector: 'Almuerzo'
        }));
      }
      appendIntervalSegments(segments, {
        baseId: `travel-post-lunch-${next.id_visita}`,
        gapStart: lunchSlot.endMin,
        gapEnd,
        fromSector: 'Almuerzo',
        toSector: next.sector || 'S/S',
        targetVisit: next,
        startHour,
        endHour,
        totalMinutes,
        options,
        minEstGap: 10
      });
      continue;
    }

    appendIntervalSegments(segments, {
      baseId: `travel-${curr.id_visita}-${next.id_visita}`,
      gapStart,
      gapEnd,
      fromSector: curr.sector || 'S/S',
      toSector: next.sector || 'S/S',
      targetVisit: next,
      startHour,
      endHour,
      totalMinutes,
      options,
      minEstGap: 10
    });
  }

  return segments;
}

export function stripApoyoTag(str) {
  return String(str || '').replace(/\s*\((?:apoyo|refuerzo)[^)]*\)/gi, '').trim();
}

export function isCoordinarHorario(pref) {
  const up = stripApoyoTag(pref).toUpperCase();
  return !up || up.includes('COORDINAR') || up.includes('FLEXIBLE') || up.includes('CUALQUIER') || up === 'SIN HORARIO';
}

export function getHorarioModificadoInfo(visita) {
  if (!visita) return { isModified: false, horarioPactado: '', horarioActual: '' };
  const horarioPactado = stripApoyoTag(visita.horario_comprometido);
  const horarioActual = stripApoyoTag(visita.preferencia_horaria);

  if (!horarioPactado || isCoordinarHorario(horarioPactado)) {
    return { isModified: false, horarioPactado, horarioActual };
  }

  const isModified = horarioActual.toLowerCase() !== horarioPactado.toLowerCase();
  return { isModified, horarioPactado, horarioActual };
}

