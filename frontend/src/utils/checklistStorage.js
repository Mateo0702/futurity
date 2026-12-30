// Utilidad de almacenamiento offline (IndexedDB + localStorage) y reglas del Checklist Digital Modular

const DB_NAME = 'futurity_checklist_db';
const DB_VERSION = 1;
const STORE_NAME = 'borradores';

function openChecklistDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id_visita' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
  });
}

export async function saveDraftLocal(idVisita, payload) {
  const key = String(idVisita);
  const record = {
    id_visita: key,
    updatedAt: Date.now(),
    data: payload,
  };
  try {
    localStorage.setItem(
      `futurity_draft_meta_${key}`,
      JSON.stringify({ updatedAt: record.updatedAt, modulo: payload?.modulo_actual || 1 })
    );
  } catch (_) {}

  try {
    const db = await openChecklistDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    // Fallback ligero sin base64 si IndexedDB falla
    try {
      const light = stripBase64FromDraft(payload);
      localStorage.setItem(`futurity_draft_fallback_${key}`, JSON.stringify({ updatedAt: record.updatedAt, data: light }));
    } catch (_) {}
  }
}

export async function loadDraftLocal(idVisita) {
  const key = String(idVisita);
  try {
    const db = await openChecklistDB();
    const rec = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (rec && rec.data) return rec;
  } catch (_) {}

  try {
    const raw = localStorage.getItem(`futurity_draft_fallback_${key}`);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}

export async function clearDraftLocal(idVisita) {
  const key = String(idVisita);
  try {
    localStorage.removeItem(`futurity_draft_meta_${key}`);
    localStorage.removeItem(`futurity_draft_fallback_${key}`);
  } catch (_) {}

  try {
    const db = await openChecklistDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (_) {}
}

export function stripBase64FromDraft(formObj) {
  if (!formObj || typeof formObj !== 'object') return {};
  const copy = { ...formObj };
  const heavyKeys = [
    'foto_equipos_base64',
    'foto_equipos_2_base64',
    'firma_cliente_base64',
    'foto_extra_1_base64',
    'foto_extra_2_base64',
    'foto_extra_3_base64',
    'foto_extra_4_base64',
  ];
  heavyKeys.forEach((k) => {
    if (copy[k]) delete copy[k];
  });
  return copy;
}

export const ACTIVIDADES_CHECKLIST_CATALOGO = [
  {
    num: 1,
    texto: 'Ha enviado al operador todo el material fotográfico, coordenadas y potencia de esta actividad.',
    autoPorApp: true,
    alertaSi: 'NO',
    placeholderObs: 'Explique por qué no se adjuntó evidencia...',
  },
  {
    num: 2,
    texto: 'Presentó al cliente pruebas del ancho de banda contratado en el domicilio sin novedades.',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Detalle la velocidad medida o novedad presentada...',
  },
  {
    num: 3,
    texto: 'Instaló y enseñó el funcionamiento del aplicativo para administrar el router al cliente.',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Indique motivo por el cual no se instaló/enseñó el aplicativo...',
  },
  {
    num: 4,
    texto: 'Tomó una prueba fotográfica del lugar y estado de cómo se deja el equipo en préstamo.',
    autoPorApp: true,
    alertaSi: 'NO',
    placeholderObs: 'Indique novedad respecto al estado del equipo o fotografía...',
  },
  {
    num: 5,
    texto: 'El cliente aprueba el trabajo realizado en su domicilio sin novedades.',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Detalle la inconformidad o novedad indicada por el cliente...',
  },
  {
    num: 6,
    texto: 'El router se ubicó en un punto estratégico recomendado por el técnico.',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Explique dónde pidió ubicarlo el cliente o restricción del lugar...',
  },
  {
    num: 7,
    texto: 'Se cableó todos los dispositivos que permitan conexión Ethernet (TV, consolas, PC, etc.).',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Indique qué dispositivos quedaron por WiFi y el motivo...',
  },
  {
    num: 8,
    texto: '¿El cliente requiere equipos adicionales para estabilidad del servicio?',
    autoPorApp: false,
    alertaSi: 'SI', // Polaridad inversa: NO = normal, SI = obliga a especificar
    placeholderObs: 'Especifique qué equipo adicional requiere (Mesh, Router, Switch, etc.)...',
  },
  {
    num: 9,
    texto: 'El ancho de banda satura correctamente en todos los dispositivos del cliente.',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Indique limitación del dispositivo del cliente o novedad detectada...',
  },
  {
    num: 10,
    texto: 'Se configuró los equipos de acuerdo a los parámetros indicados como DNS, WiFi, etc.',
    autoPorApp: false,
    alertaSi: 'NO',
    placeholderObs: 'Especifique qué parámetro no se pudo configurar...',
  },
];

export const CATV_CHECKS_DEFAULT = {
  senal_tvs: false,
  conectores_rg6: false,
  distribucion_tvs: false,
  grilla_canales: false,
};

export const SMART_HOME_CHECKS_DEFAULT = {
  pruebas_funcionamiento: false,
  senal_wifi_adecuada: false,
  equipos_perfectas_condiciones: false,
};

export const WIFI_ZONAS_DEFAULT = [
  { zona: 'Sala', piso: 1, es_router: true, es_mesh: false, dbm: '', ssid: '', band: '' },
  { zona: 'Cocina', piso: 1, es_router: false, es_mesh: false, dbm: '', ssid: '', band: '' },
  { zona: 'Cuarto Principal', piso: 1, es_router: false, es_mesh: false, dbm: '', ssid: '', band: '' },
  { zona: '2do Piso', piso: 2, es_router: false, es_mesh: false, dbm: '', ssid: '', band: '' },
];

export function clasificarSenalWifi(dbmRaw) {
  if (dbmRaw === null || dbmRaw === undefined || String(dbmRaw).trim() === '') {
    return { nivel: 'PENDIENTE', label: 'Sin medir', color: '#64748b', bg: 'rgba(100, 116, 139, 0.14)', border: 'rgba(100, 116, 139, 0.35)' };
  }
  const num = Number(normalizarDbmJS(dbmRaw));
  if (Number.isNaN(num)) {
    return { nivel: 'PENDIENTE', label: 'Inválido', color: '#64748b', bg: 'rgba(100, 116, 139, 0.14)', border: 'rgba(100, 116, 139, 0.35)' };
  }
  if (num >= -60) {
    return { nivel: 'OPTIMA', label: 'Óptima', color: '#10b981', bg: 'rgba(16, 185, 129, 0.18)', border: '#10b981' };
  }
  if (num >= -70) {
    return { nivel: 'ACEPTABLE', label: 'Aceptable', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.18)', border: '#f59e0b' };
  }
  return { nivel: 'DEBIL', label: 'Débil / Mesh', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.18)', border: '#ef4444' };
}

export function buildMapaWifiMeta(wifiZonas = []) {
  const zonas = Array.isArray(wifiZonas) ? wifiZonas : [];
  const pisos = zonas.reduce((mx, z) => Math.max(mx, Number(z.piso) || 1), 1);
  const routerZ = zonas.find((z) => z.es_router)?.zona || '';
  const meshZonas = zonas.filter((z) => z.es_mesh).map((z) => z.zona);
  const timestamps = zonas
    .map((z) => (z.capturado_en ? Date.parse(z.capturado_en) : NaN))
    .filter((t) => !Number.isNaN(t));
  const duracionSeg =
    timestamps.length >= 2
      ? Math.max(0, Math.round((Math.max(...timestamps) - Math.min(...timestamps)) / 1000))
      : 0;
  return {
    pisos,
    router_zona: routerZ,
    mesh_zonas: meshZonas,
    duracion_recorrido_seg: duracionSeg,
  };
}

export function buildDefaultActividades() {
  const map = {};
  ACTIVIDADES_CHECKLIST_CATALOGO.forEach((a) => {
    map[a.num] = {
      respuesta: a.autoPorApp ? 'SI' : a.alertaSi === 'SI' ? 'NO' : 'SI',
      observacion: '',
    };
  });
  return map;
}

export function esServicioConTV(servicioStr = '') {
  const s = String(servicioStr || '').toUpperCase();
  return ['TV', 'CABLE', 'COMBO', 'CATV', 'HFC'].some((k) => s.includes(k));
}

export function esVisitaExentaPotencia(visita, solucion = '') {
  if (!visita) return false;
  const est = String(visita.estado || '').toUpperCase();
  if (est === 'CANCELADA' || est === 'REAGENDADA') return true;

  const prob = String(visita.problema || '').toUpperCase();
  const sol = String(solucion || visita.solucion_tecnico || '').toUpperCase();
  if (['RETIRO', 'RETIRAR', 'CANCELAD', 'REAGEND'].some((t) => prob.includes(t) || sol.includes(t))) {
    return true;
  }

  const serv = String(visita.servicio || visita.producto || '').toUpperCase();
  const tieneTv = ['TV', 'CABLE', 'CATV', 'HFC'].some((k) => serv.includes(k));
  const tieneNet = ['INTERNET', 'FIBRA', 'GPON', 'COMBO', 'FTTH', 'PYME', 'DEDICADO'].some((k) => serv.includes(k));
  return tieneTv && !tieneNet;
}

export function normalizarDbmJS(val) {
  if (val === null || val === undefined || String(val).trim() === '') return '';
  const cleaned = String(val).trim().replace(',', '.');
  const num = Number(cleaned);
  if (Number.isNaN(num)) return String(val);
  const norm = num > 0 ? -Math.abs(num) : num;
  return String(Number(norm.toFixed(2)));
}

export function evaluarPotenciasCliente(form, visita, configOperativa = {}) {
  const exento = esVisitaExentaPotencia(visita, form?.solucion_tecnico);
  const rxMax = Number(configOperativa.potencia_rx_max_dbm ?? -24.0);
  const txMax = Number(configOperativa.potencia_tx_max_dbm ?? -27.0);
  const napMax = Number(configOperativa.potencia_nap_max_dbm ?? -24.0);
  const conMax = Number(configOperativa.potencia_conector_max_dbm ?? -24.0);

  const parseN = (v) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(normalizarDbmJS(v));
    return Number.isNaN(n) ? null : n;
  };

  const nap = parseN(form?.potencia_nap_dbm);
  const con = parseN(form?.potencia_conector_dbm);
  const rx = parseN(form?.potencia_onu_rx_dbm);
  const tx = parseN(form?.potencia_onu_tx_dbm);

  const motivos = [];
  if (!exento) {
    if (nap !== null && (nap === 0 || nap < napMax)) motivos.push(`Caja NAP (${nap} dBm < ${napMax})`);
    if (con !== null && (con === 0 || con < conMax)) motivos.push(`Conector (${con} dBm < ${conMax})`);
    if (rx !== null && (rx === 0 || rx < rxMax)) motivos.push(`ONU RX (${rx} dBm < ${rxMax})`);
    if (tx !== null && (tx === 0 || tx < txMax)) motivos.push(`ONU TX (${tx} dBm < ${txMax})`);
  }

  return {
    exento,
    fueraRango: motivos.length > 0,
    motivos,
    rxMax,
    txMax,
    napMax,
    conMax,
  };
}

export function generarResumenChecklist(form, visita, inventarioMateriales = []) {
  const lines = [];
  if (form?.modelo_onu || form?.modelo_router) {
    lines.push(
      `Equipos: ${form.modelo_onu ? `ONU ${form.modelo_onu}${form.numero_serie_onu ? ` (${form.numero_serie_onu})` : ''}` : ''}${form.modelo_onu && form.modelo_router ? ' | ' : ''}${form.modelo_router ? `Router ${form.modelo_router}` : ''}`
    );
  }
  if (form?.ssid_wifi || form?.dns_primario) {
    lines.push(`Red: WiFi "${form.ssid_wifi || 'N/D'}" | DNS ${form.dns_primario || '-'}/${form.dns_secundario || '-'}`);
  }
  if (form?.potencia_onu_rx_dbm || form?.potencia_nap_dbm) {
    lines.push(
      `Potencias: NAP ${form.potencia_nap_dbm || '-'} dBm | Conector ${form.potencia_conector_dbm || '-'} dBm | ONU RX ${form.potencia_onu_rx_dbm || '-'} / TX ${form.potencia_onu_tx_dbm || '-'} dBm`
    );
  }
  const zonasConDato = (form?.wifi_zonas || []).filter((z) => z.dbm !== '' && z.dbm !== null && z.dbm !== undefined);
  if (zonasConDato.length > 0) {
    lines.push(`WiFi Zonas: ${zonasConDato.map((z) => `${z.zona}: ${z.dbm} dBm`).join(', ')}`);
  }
  if (form?.materiales?.length > 0) {
    const matsTxt = form.materiales
      .map((m) => {
        const info = (inventarioMateriales || []).find((x) => String(x.id_material) === String(m.id_material));
        return `${info ? info.nombre_material : `#${m.id_material}`} x${m.cantidad}`;
      })
      .join(', ');
    lines.push(`Materiales: ${matsTxt}`);
  }
  const novedades = [];
  ACTIVIDADES_CHECKLIST_CATALOGO.forEach((act) => {
    const ans = form?.actividades_checklist?.[act.num];
    if (ans && ans.respuesta === act.alertaSi && ans.observacion) {
      novedades.push(`#${act.num}: ${ans.observacion}`);
    }
  });
  if (novedades.length > 0) {
    lines.push(`Novedades: ${novedades.join(' | ')}`);
  }
  if (esServicioConTV(visita?.servicio || visita?.producto)) {
    lines.push('CATV revisado en domicilio.');
  }
  if (form?.aplica_smart_home) {
    lines.push('Smart Home verificado.');
  }
  return lines.join('\n');
}
