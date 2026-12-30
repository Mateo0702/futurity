import React, { useState, useEffect, useRef } from 'react';
import {
  ACTIVIDADES_CHECKLIST_CATALOGO,
  esServicioConTV,
  normalizarDbmJS,
  evaluarPotenciasCliente,
  generarResumenChecklist,
  clasificarSenalWifi,
} from '../utils/checklistStorage';
import WifiHeatmapCard from './WifiHeatmapCard';

const MOTIVOS_EXCEPCION_OTP = [
  'Caja NAP degradada',
  'Puerto OLT con atenuación',
  'Acometida de gran distancia / Empalmes',
  'Infraestructura externa compartida / Poste',
  'Otro motivo técnico justificado',
];

function ChecklistTecnicoModulo({
  activeVisita,
  activeFormState,
  updateFormState,
  onSwitchModule,
  draftSyncStatus,
  configOperativa,
  inventarioVehiculoData,
  catalogoOnt,
  catalogoRouter,
  soluciones,
  oltResult,
  tecnicoRealName,
  token,
  isFinalizing,
  normalizarGponSn,
  setModalSelectorEquipo,
  abrirEscanerEnVivo,
  procesarFotoBarcodeParaCampo,
  addMaterialRowWithId,
  removeMaterialRow,
  updateMaterialRow,
  comprimirYConvertirFoto,
  enviarLinkFirmaWhatsApp,
  mostrarQRDeFirma,
  canvasRef,
  startSignatureDrawing,
  drawSignatureLine,
  stopSignatureDrawing,
  limpiarCanvasFirma,
  guardarFirmaDirecta,
  captureGPSCoordinates,
  handleFinalizeSubmit,
  onOpenPosponer,
  onOpenSmartOLTTab,
}) {
  const [catMaterialFiltro, setCatMaterialFiltro] = useState('TODAS');
  const [materialASeleccionar, setMaterialASeleccionar] = useState('');
  const [nuevaZonaWifi, setNuevaZonaWifi] = useState('');
  const [pisoActivoWifi, setPisoActivoWifi] = useState(1);
  const [wifiFeedback, setWifiFeedback] = useState('');
  const [wifiScanState, setWifiScanState] = useState({ scanningIdx: null, pct: 0, liveDbm: null, muestras: 0 });
  const [motionStatus, setMotionStatus] = useState({ pasos: 0, segundos_desde_ultima: 0, has_sensor: false });
  const wifiZonasRef = useRef(activeFormState.wifi_zonas || []);
  wifiZonasRef.current = activeFormState.wifi_zonas || [];

  // Estados OTP Excepción Potencia
  const [motivoOtp, setMotivoOtp] = useState(MOTIVOS_EXCEPCION_OTP[0]);
  const [detalleOtp, setDetalleOtp] = useState('');
  const [otpInput, setOtpInput] = useState(activeFormState.otp_autorizacion || '');
  const [otpEnviando, setOtpEnviando] = useState(false);
  const [otpValidando, setOtpValidando] = useState(false);
  const [otpMsg, setOtpMsg] = useState({ type: '', text: '' });

  const idVisita = activeVisita.id_visita;
  const moduloActual = activeFormState.modulo_actual || 1;
  const showCatvBlock = esServicioConTV(activeVisita.servicio || activeVisita.producto);

  // Evaluación de potencias
  const evalPot = evaluarPotenciasCliente(activeFormState, activeVisita, configOperativa);
  const otpAutorizado = !!activeFormState.otp_autorizado_verificado && !!activeFormState.otp_autorizacion;

  // Inventario disponible en buseta
  const materialesBuseta = (inventarioVehiculoData?.materiales || []).filter(
    (m) => Number(m.cantidad_disponible || 0) > 0
  );
  const categoriasDisponibles = [
    'TODAS',
    ...Array.from(new Set(materialesBuseta.map((m) => (m.categoria || 'GENERAL').toUpperCase()))).sort(),
  ];
  const idsUsados = new Set((activeFormState.materiales || []).map((m) => String(m.id_material)));
  const materialesFiltradosDisponibles = materialesBuseta.filter((m) => {
    const cat = (m.categoria || 'GENERAL').toUpperCase();
    const coincideCat = catMaterialFiltro === 'TODAS' || cat === catMaterialFiltro;
    return coincideCat && !idsUsados.has(String(m.id_material));
  });

  // Validaciones de completitud ✓ por módulo
  const tieneFotoPrincipal = activeFormState.equipos_juntos
    ? !!activeFormState.foto_equipos_base64
    : !!(activeFormState.foto_equipos_base64 && activeFormState.foto_equipos_2_base64);

  const materialesValidos = !(activeFormState.materiales || []).some((m) => {
    const matVeh = (inventarioVehiculoData?.materiales || []).find(
      (it) => String(it.id_material) === String(m.id_material)
    );
    const maxD = matVeh ? Number(matVeh.cantidad_disponible || 0) : 0;
    return !matVeh || Number(m.cantidad || 0) <= 0 || Number(m.cantidad || 0) > maxD;
  });

  const mod1Ok =
    materialesValidos &&
    (evalPot.exento
      ? true
      : !!(activeFormState.modelo_onu || activeFormState.modelo_router || activeFormState.ssid_wifi));

  const mod2Ok =
    evalPot.exento ||
    (!!activeFormState.potencia_onu_rx_dbm && (!evalPot.fueraRango || otpAutorizado));

  const actividadesMap = activeFormState.actividades_checklist || {};
  const actividadesFaltantesObs = ACTIVIDADES_CHECKLIST_CATALOGO.filter((act) => {
    if (act.autoPorApp) return false;
    const ans = actividadesMap[act.num] || { respuesta: act.alertaSi === 'SI' ? 'NO' : 'SI', observacion: '' };
    return ans.respuesta === act.alertaSi && !String(ans.observacion || '').trim();
  });
  const mod3Ok = actividadesFaltantesObs.length === 0;

  const firmaOk = activeFormState.metodo_firma === 'SIN_FIRMA' || activeFormState.firma_recibida === '1';
  const mod4Ok =
    !!activeFormState.solucion_tecnico &&
    !!String(activeFormState.observacion_tecnico || '').trim() &&
    !!activeFormState.coordenadas_tecnico &&
    tieneFotoPrincipal &&
    firmaOk;

  const irAModulo = (targetMod) => {
    if (typeof onSwitchModule === 'function') {
      onSwitchModule(idVisita, targetMod);
    } else {
      updateFormState(idVisita, { modulo_actual: targetMod });
    }
  };

  // Usar DNS Futurity
  const aplicarDnsFuturity = () => {
    updateFormState(idVisita, {
      dns_primario: configOperativa?.dns_futurity_primario || '170.246.87.4',
      dns_secundario: configOperativa?.dns_futurity_secundario || '1.1.1.1',
    });
  };

  // Cargar potencias desde SmartOLT si ya se midió
  const importarDesdeSmartOLT = () => {
    if (!oltResult) return;
    const rxRaw = String(oltResult.potencia_rx || oltResult.rx_power || '').replace(/[^\d.,-]/g, '');
    const txRaw = String(oltResult.potencia_tx || oltResult.tx_power || '').replace(/[^\d.,-]/g, '');
    const rxNorm = normalizarDbmJS(rxRaw);
    const txNorm = normalizarDbmJS(txRaw);
    updateFormState(idVisita, {
      potencia_onu_rx_dbm: rxNorm || activeFormState.potencia_onu_rx_dbm,
      potencia_onu_tx_dbm: txNorm || activeFormState.potencia_onu_tx_dbm,
      potencia_onu_ok: rxNorm ? Number(rxNorm) >= evalPot.rxMax : activeFormState.potencia_onu_ok,
    });
  };

  useEffect(() => {
    if (moduloActual !== 2) return undefined;
    const refreshMotion = () => {
      if (window.AndroidBridge && typeof window.AndroidBridge.getMotionStatus === 'function') {
        try {
          const st = JSON.parse(window.AndroidBridge.getMotionStatus() || '{}');
          setMotionStatus(st);
        } catch (_) {}
      }
    };
    refreshMotion();
    const id = setInterval(refreshMotion, 1500);
    return () => clearInterval(id);
  }, [moduloActual]);

  // Capturar WiFi RSSI nativo en dBm por zona (muestreo continuo 5s + BSSID + sensor movimiento)
  const aplicarResultadoWifi = (idx, res) => {
    const nextZonas = [...(wifiZonasRef.current || [])];
    if (!nextZonas[idx]) return;
    const ssidConfigured = String(activeFormState.ssid_wifi || '').trim();
    const ssidMedido = String(res.ssid || '').trim();
    let ssidAlerta = '';
    if (ssidConfigured && ssidMedido) {
      const norm = (s) => s.toLowerCase().replace(/(_?5g|_?2\.4g|5g|2g|-5g|-2\.4g)/gi, '').trim();
      if (norm(ssidConfigured) !== norm(ssidMedido)) {
        ssidAlerta = ` ⚠️ SSID conectado (${ssidMedido}) no coincide con el cliente (${ssidConfigured}).`;
      }
    }

    nextZonas[idx] = {
      ...nextZonas[idx],
      dbm: String(res.rssi_dbm),
      dbm_min: res.dbm_min ?? res.rssi_dbm,
      dbm_max: res.dbm_max ?? res.rssi_dbm,
      muestras: res.muestras ?? 1,
      ssid: ssidMedido || nextZonas[idx].ssid || '',
      bssid: res.bssid || nextZonas[idx].bssid || '',
      band: res.band || '',
      link_speed_mbps: res.link_speed_mbps || null,
      capturado_en: new Date().toISOString(),
      pasos_previos: res.pasos_previos ?? 0,
      segundos_previos: res.segundos_previos ?? 0,
      movimiento_ok: res.movimiento_detectado !== false,
    };

    const patch = { wifi_zonas: nextZonas };
    if (ssidMedido && !activeFormState.ssid_wifi) {
      patch.ssid_wifi = ssidMedido;
    }
    updateFormState(idVisita, patch);
    setWifiFeedback(
      `📶 ${nextZonas[idx].zona}: ${res.rssi_dbm} dBm` +
        (res.muestras > 1 ? ` (${res.dbm_min}..${res.dbm_max} en ${res.muestras} muestras)` : '') +
        `${res.band ? ` • ${res.band}` : ''}${ssidAlerta}`
    );
  };

  const capturarWifiZona = (idx) => {
    setWifiFeedback('');
    const zonaObj = (activeFormState.wifi_zonas || [])[idx];
    if (!zonaObj) return;

    const otrasMedidas = (activeFormState.wifi_zonas || []).filter((z, i) => i !== idx && z.capturado_en);
    let forceNoMovementFlag = false;
    if (otrasMedidas.length > 0 && window.AndroidBridge && typeof window.AndroidBridge.getMotionStatus === 'function') {
      try {
        const ms = JSON.parse(window.AndroidBridge.getMotionStatus() || '{}');
        const pasos = Number(ms.pasos || 0);
        const seg = Number(ms.segundos_desde_ultima || 0);
        if (ms.has_sensor && pasos < 3 && seg < 12) {
          const seguir = window.confirm(
            `⚠️ Movimiento mínimo detectado (${pasos} pasos / ${seg}s desde la última zona).\n\n` +
              `Camina realmente hasta "${zonaObj.zona}" antes de medir. ¿Deseas iniciar igual? (Quedará registrado para revisión de Calidad).`
          );
          if (!seguir) return;
          forceNoMovementFlag = true;
        }
      } catch (_) {}
    }

    if (window.AndroidBridge && typeof window.AndroidBridge.startWifiZoneMeasurement === 'function') {
      setWifiScanState({ scanningIdx: idx, pct: 5, liveDbm: null, muestras: 0 });
      window.onWifiScanProgress = (rawStr) => {
        try {
          const p = JSON.parse(rawStr || '{}');
          setWifiScanState({
            scanningIdx: idx,
            pct: p.progress_pct || 0,
            liveDbm: p.current_dbm ?? null,
            muestras: p.muestras || 0,
          });
        } catch (_) {}
      };
      window.onWifiScanComplete = (rawStr) => {
        setWifiScanState({ scanningIdx: null, pct: 0, liveDbm: null, muestras: 0 });
        try {
          const res = JSON.parse(rawStr || '{}');
          if (res.ok && typeof res.rssi_dbm === 'number') {
            if (forceNoMovementFlag) res.movimiento_detectado = false;
            aplicarResultadoWifi(idx, res);
          } else {
            setWifiFeedback(`⚠️ ${res.message || 'No se pudo completar el muestreo WiFi.'}`);
          }
        } catch (_) {
          setWifiFeedback('⚠️ Error procesando lectura WiFi de 5 segundos.');
        }
      };
      window.AndroidBridge.startWifiZoneMeasurement(zonaObj.zona, 5000);
      return;
    }

    if (window.AndroidBridge && typeof window.AndroidBridge.getWifiSignalDbm === 'function') {
      try {
        const res = JSON.parse(window.AndroidBridge.getWifiSignalDbm() || '{}');
        if (res.ok && typeof res.rssi_dbm === 'number') {
          aplicarResultadoWifi(idx, res);
          return;
        }
        setWifiFeedback(`⚠️ ${res.message || 'No se pudo leer el WiFi. Ingresa el dBm manualmente.'}`);
      } catch (e) {
        setWifiFeedback('⚠️ Error leyendo sensor WiFi del teléfono. Ingresa manualmente.');
      }
    } else {
      setWifiFeedback('ℹ️ Captura automática de 5s disponible en la app Android. Ingresa el valor en dBm manualmente.');
    }
  };

  const agregarZonaWifi = () => {
    const zName = nuevaZonaWifi.trim();
    if (!zName) return;
    const prev = activeFormState.wifi_zonas || [];
    if (prev.some((z) => z.zona.toLowerCase() === zName.toLowerCase() && (Number(z.piso) || 1) === pisoActivoWifi)) {
      setWifiFeedback('Esa zona ya existe en este piso.');
      return;
    }
    updateFormState(idVisita, {
      wifi_zonas: [
        ...prev,
        { zona: zName, piso: pisoActivoWifi, es_router: false, es_mesh: false, dbm: '', ssid: '', band: '' },
      ],
    });
    setNuevaZonaWifi('');
  };

  const marcarEquipoEnZona = (idx, campo) => {
    const next = (activeFormState.wifi_zonas || []).map((z, i) => {
      if (campo === 'es_router') {
        return { ...z, es_router: i === idx ? !z.es_router : false };
      }
      return i === idx ? { ...z, es_mesh: !z.es_mesh } : z;
    });
    updateFormState(idVisita, { wifi_zonas: next });
  };

  const solicitarOtpSupervisor = async () => {
    setOtpEnviando(true);
    setOtpMsg({ type: '', text: '' });
    try {
      const res = await fetch(`/api/tecnico/visita/${idVisita}/solicitar_autorizacion_potencia`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          motivo_excepcion: motivoOtp,
          detalle_solicitud: detalleOtp,
          potencia_nap_dbm: activeFormState.potencia_nap_dbm,
          potencia_conector_dbm: activeFormState.potencia_conector_dbm,
          potencia_onu_rx_dbm: activeFormState.potencia_onu_rx_dbm,
          potencia_onu_tx_dbm: activeFormState.potencia_onu_tx_dbm,
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'ok') {
        updateFormState(idVisita, {
          otp_solicitado_estado: 'PENDIENTE',
          otp_motivo: motivoOtp,
        });
        setOtpMsg({ type: 'success', text: data.message || 'Solicitud enviada a Supervisión y Telegram.' });
      } else {
        setOtpMsg({ type: 'error', text: data.message || 'No se pudo enviar la solicitud.' });
      }
    } catch (err) {
      setOtpMsg({ type: 'error', text: 'Error de red al solicitar autorización OTP.' });
    } finally {
      setOtpEnviando(false);
    }
  };

  const verificarOtpSupervisor = async () => {
    const cleanOtp = otpInput.trim();
    if (cleanOtp.length !== 6) {
      setOtpMsg({ type: 'error', text: 'Ingresa el código OTP de 6 dígitos.' });
      return;
    }
    setOtpValidando(true);
    setOtpMsg({ type: '', text: '' });
    try {
      const res = await fetch(`/api/tecnico/visita/${idVisita}/validar_otp_potencia`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ codigo_otp: cleanOtp }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'ok' && data.autorizado) {
        updateFormState(idVisita, {
          otp_autorizacion: cleanOtp,
          otp_autorizado_verificado: true,
          otp_aprobado_por: data.aprobado_por,
          otp_motivo: data.motivo_excepcion,
        });
        setOtpMsg({ type: 'success', text: data.message || 'Código autorizado.' });
      } else {
        updateFormState(idVisita, { otp_autorizado_verificado: false });
        setOtpMsg({ type: 'error', text: data.message || 'Código OTP inválido.' });
      }
    } catch (err) {
      setOtpMsg({ type: 'error', text: 'Error de conexión validando OTP.' });
    } finally {
      setOtpValidando(false);
    }
  };

  const updateActividad = (num, patch) => {
    const prevMap = activeFormState.actividades_checklist || {};
    const current = prevMap[num] || { respuesta: 'SI', observacion: '' };
    updateFormState(idVisita, {
      actividades_checklist: {
        ...prevMap,
        [num]: { ...current, ...patch },
      },
    });
  };

  const steps = [
    { num: 1, label: 'Equipos y Mat.', ok: mod1Ok },
    { num: 2, label: 'Potencias/WiFi', ok: mod2Ok },
    { num: 3, label: 'Checklist', ok: mod3Ok },
    { num: 4, label: 'Fotos/Firma', ok: mod4Ok },
  ];

  const inputStyle = {
    width: '100%',
    padding: '9px 10px',
    borderRadius: '8px',
    border: '1px solid #475569',
    background: '#0f172a',
    color: 'white',
    fontSize: '0.84rem',
    boxSizing: 'border-box',
  };

  return (
    <form onSubmit={(e) => handleFinalizeSubmit(e, idVisita)} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* ENCABEZADO AUTOMÁTICO NO EDITABLE (DATOS ATLAS) */}
      <div
        style={{
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.95))',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          borderRadius: '12px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#38bdf8', letterSpacing: '0.3px' }}>
            📋 CHECKLIST VT-{idVisita}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {draftSyncStatus && (
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: '#34d399',
                  background: 'rgba(16, 185, 129, 0.14)',
                  padding: '2px 7px',
                  borderRadius: '999px',
                }}
              >
                {draftSyncStatus}
              </span>
            )}
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                background: 'rgba(56, 189, 248, 0.15)',
                color: '#7dd3fc',
                padding: '2px 8px',
                borderRadius: '6px',
              }}
            >
              Contrato #{activeVisita.contrato || 'S/C'}
            </span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '0.74rem', color: '#cbd5e1' }}>
          <div><strong style={{ color: '#94a3b8' }}>Fecha:</strong> {activeVisita.fecha_programada || 'Hoy'}</div>
          <div><strong style={{ color: '#94a3b8' }}>Servicio:</strong> {activeVisita.servicio || activeVisita.producto || 'INTERNET'}</div>
          <div style={{ gridColumn: 'span 2' }}><strong style={{ color: '#94a3b8' }}>Cliente:</strong> {activeVisita.cliente}</div>
          <div><strong style={{ color: '#94a3b8' }}>Solicitante:</strong> {activeVisita.creado_por || activeVisita.vendedor || 'Call Center'}</div>
          <div>
            <strong style={{ color: '#94a3b8' }}>Técnicos:</strong> {activeVisita.tecnico_principal || tecnicoRealName}
            {activeVisita.tecnico_apoyo ? ` / ${activeVisita.tecnico_apoyo}` : ''}
          </div>
          {activeVisita.observacion_callcenter && (
            <div style={{ gridColumn: 'span 2', background: 'rgba(255,255,255,0.04)', padding: '6px 8px', borderRadius: '6px', color: '#e2e8f0' }}>
              <strong style={{ color: '#fbbf24' }}>Obs. Call Center:</strong> {activeVisita.observacion_callcenter}
            </div>
          )}
        </div>
      </div>

      {/* STEPPER DE 4 MÓDULOS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
        {steps.map((s) => {
          const isCurrent = moduloActual === s.num;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => irAModulo(s.num)}
              style={{
                padding: '8px 4px',
                borderRadius: '10px',
                border: isCurrent ? '1.5px solid #38bdf8' : s.ok ? '1px solid rgba(16,185,129,0.45)' : '1px solid #334155',
                background: isCurrent
                  ? 'rgba(56, 189, 248, 0.18)'
                  : s.ok
                  ? 'rgba(16, 185, 129, 0.1)'
                  : 'rgba(15, 23, 42, 0.7)',
                color: isCurrent ? '#38bdf8' : s.ok ? '#34d399' : '#94a3b8',
                fontWeight: 800,
                fontSize: '0.69rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '3px',
                lineHeight: 1.15,
              }}
            >
              <span style={{ fontSize: '0.78rem' }}>
                {s.ok ? '✓ ' : `${s.num}. `}
              </span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* MÓDULO 1: EQUIPOS, RED Y MATERIALES                                */}
      {/* =================================================================== */}
      {moduloActual === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Equipos GPON y Router */}
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h6 style={{ margin: 0, fontSize: '0.86rem', fontWeight: 850, color: '#38bdf8' }}>
              <i className="fa-solid fa-server"></i> 1. Equipos Instalados / Configurados
            </h6>

            {/* ONU */}
            <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
              <label style={{ fontWeight: 800, fontSize: '0.8rem', color: '#10b981' }}>🟢 Modelo ONT / ONU:</label>
              <select
                value={activeFormState.modelo_onu}
                onChange={(e) => updateFormState(idVisita, { modelo_onu: e.target.value })}
                style={inputStyle}
              >
                <option value="">-- Ninguna --</option>
                {catalogoOnt.map((o, idx) => (
                  <option key={idx} value={o.nombre}>{o.nombre}</option>
                ))}
              </select>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                <label style={{ fontWeight: 700, fontSize: '0.75rem', color: '#94a3b8' }}>
                  Serie GPON (SN) {activeVisita.numero_serie ? `[Actual: ${activeVisita.numero_serie}]` : ''}:
                </label>
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  {inventarioVehiculoData.equipos_asignados?.some((e) => e.tipo_equipo === 'ONT') && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalSelectorEquipo({
                          abierto: true,
                          tipo: 'ONT',
                          campoSn: 'numero_serie_onu',
                          campoModelo: 'modelo_onu',
                          id_visita: idVisita,
                        })
                      }
                      style={{ background: '#0284c7', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      🚐 De mi Buseta ({inventarioVehiculoData.equipos_asignados.filter((e) => e.tipo_equipo === 'ONT').length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => abrirEscanerEnVivo(idVisita, 'numero_serie_onu', true, 'Escanear Serie GPON (ONU)')}
                    style={{ background: '#059669', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    📷 Cámara
                  </button>
                  <label style={{ background: 'rgba(255,255,255,0.08)', color: '#cbd5e1', border: '1px solid #475569', padding: '4px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                    🖼 Foto
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        if (e.target.files?.[0]) procesarFotoBarcodeParaCampo(e.target.files[0], idVisita, 'numero_serie_onu', true);
                      }}
                    />
                  </label>
                </div>
              </div>
              <input
                type="text"
                value={activeFormState.numero_serie_onu || ''}
                onChange={(e) => updateFormState(idVisita, { numero_serie_onu: e.target.value })}
                onBlur={(e) => {
                  if (e.target.value) updateFormState(idVisita, { numero_serie_onu: normalizarGponSn(e.target.value) });
                }}
                placeholder="Ej. CDKT2A187B7D"
                style={{ ...inputStyle, color: '#fbbf24', fontWeight: 800 }}
              />
            </div>

            {/* Router Principal */}
            <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
              <label style={{ fontWeight: 800, fontSize: '0.8rem', color: '#818cf8' }}>📶 Router Principal:</label>
              <select
                value={activeFormState.modelo_router}
                onChange={(e) => updateFormState(idVisita, { modelo_router: e.target.value })}
                style={inputStyle}
              >
                <option value="">-- Ninguno --</option>
                {catalogoRouter.map((r, idx) => (
                  <option key={idx} value={r.nombre}>{r.nombre}</option>
                ))}
              </select>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                <label style={{ fontWeight: 700, fontSize: '0.75rem', color: '#94a3b8' }}>
                  Serie Router {activeVisita.numero_serie_router ? `[Actual: ${activeVisita.numero_serie_router}]` : ''}:
                </label>
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  {inventarioVehiculoData.equipos_asignados?.some((e) => e.tipo_equipo === 'ROUTER') && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalSelectorEquipo({
                          abierto: true,
                          tipo: 'ROUTER',
                          campoSn: 'numero_serie_router',
                          campoModelo: 'modelo_router',
                          id_visita: idVisita,
                        })
                      }
                      style={{ background: '#0284c7', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      🚐 De mi Buseta ({inventarioVehiculoData.equipos_asignados.filter((e) => e.tipo_equipo === 'ROUTER').length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => abrirEscanerEnVivo(idVisita, 'numero_serie_router', false, 'Escanear Router Principal')}
                    style={{ background: '#4f46e5', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    📷 Cámara
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={activeFormState.numero_serie_router || ''}
                onChange={(e) => updateFormState(idVisita, { numero_serie_router: e.target.value.toUpperCase() })}
                placeholder="Serie / MAC Router Principal"
                style={inputStyle}
              />
            </div>

            {/* Mesh / Router Secundario */}
            {!activeFormState.tiene_mesh ? (
              <button
                type="button"
                onClick={() => updateFormState(idVisita, { tiene_mesh: true, cantidad_routers: 2, tipo_mesh: activeFormState.tipo_mesh || 'CABLEADO' })}
                style={{ width: '100%', padding: '9px', borderRadius: '8px', border: '1px dashed #8b5cf6', background: 'rgba(139, 92, 246, 0.08)', color: '#c4b5fd', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
              >
                + Existe Red Mesh / Router Secundario
              </button>
            ) : (
              <div style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.35)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: '0.78rem', color: '#c4b5fd' }}>🌐 Red Mesh / Router Secundario</span>
                  <button
                    type="button"
                    onClick={() => updateFormState(idVisita, { tiene_mesh: false, router_secundario: '', numero_serie_router_secundario: '', cantidad_routers: 1 })}
                    style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Quitar
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <select
                    value={activeFormState.tipo_mesh || 'CABLEADO'}
                    onChange={(e) => updateFormState(idVisita, { tipo_mesh: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="CABLEADO">Enlace CABLEADO</option>
                    <option value="INALAMBRICO">Enlace INALÁMBRICO</option>
                  </select>
                  <input
                    type="number"
                    min="2"
                    max="10"
                    value={activeFormState.cantidad_routers || 2}
                    onChange={(e) => updateFormState(idVisita, { cantidad_routers: e.target.value })}
                    placeholder="Cant. Routers"
                    style={inputStyle}
                  />
                </div>
                <select
                  value={activeFormState.router_secundario || ''}
                  onChange={(e) => updateFormState(idVisita, { router_secundario: e.target.value })}
                  style={inputStyle}
                >
                  <option value="">-- Modelo Router Secundario --</option>
                  {catalogoRouter.map((r, idx) => (
                    <option key={idx} value={r.nombre}>{r.nombre}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={activeFormState.numero_serie_router_secundario || ''}
                  onChange={(e) => updateFormState(idVisita, { numero_serie_router_secundario: e.target.value.toUpperCase() })}
                  placeholder="Serie Router Secundario"
                  style={inputStyle}
                />
              </div>
            )}

            {/* SSID y DNS */}
            <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <label style={{ fontWeight: 800, fontSize: '0.8rem', color: '#38bdf8' }}>🌐 Configuración WiFi y DNS</label>
                <button
                  type="button"
                  onClick={aplicarDnsFuturity}
                  style={{
                    background: 'linear-gradient(135deg, #0284c7, #0369a1)',
                    color: 'white',
                    border: 'none',
                    padding: '5px 10px',
                    borderRadius: '6px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ⚡ Usar DNS Futurity ({configOperativa?.dns_futurity_primario || '170.246.87.4'})
                </button>
              </div>
              <input
                type="text"
                value={activeFormState.ssid_wifi || ''}
                onChange={(e) => updateFormState(idVisita, { ssid_wifi: e.target.value })}
                placeholder="SSID (Nombre de la red WiFi)"
                style={inputStyle}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block', marginBottom: '3px' }}>DNS Primario:</label>
                  <input
                    type="text"
                    value={activeFormState.dns_primario || ''}
                    onChange={(e) => updateFormState(idVisita, { dns_primario: e.target.value })}
                    placeholder="170.246.87.4"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block', marginBottom: '3px' }}>DNS Secundario:</label>
                  <input
                    type="text"
                    value={activeFormState.dns_secundario || ''}
                    onChange={(e) => updateFormState(idVisita, { dns_secundario: e.target.value })}
                    placeholder="1.1.1.1"
                    style={inputStyle}
                  />
                </div>
              </div>
            </div>

            {/* Retiro de equipos anteriores */}
            <div style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 800, color: activeFormState.hubo_cambio_onu ? '#fca5a5' : '#cbd5e1' }}>
                <input
                  type="checkbox"
                  checked={!!activeFormState.hubo_cambio_onu}
                  onChange={(e) =>
                    updateFormState(idVisita, {
                      hubo_cambio_onu: e.target.checked,
                      sn_retirado_onu: e.target.checked ? activeFormState.sn_retirado_onu || activeVisita.numero_serie || '' : '',
                    })
                  }
                />
                📦 Se retiró una ONU anterior del domicilio
              </label>
              {activeFormState.hubo_cambio_onu && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '6px' }}>
                  <input
                    type="text"
                    value={activeFormState.sn_retirado_onu || ''}
                    onChange={(e) => updateFormState(idVisita, { sn_retirado_onu: e.target.value })}
                    onBlur={(e) => {
                      if (e.target.value) updateFormState(idVisita, { sn_retirado_onu: normalizarGponSn(e.target.value) });
                    }}
                    placeholder="Serie ONU retirada"
                    style={{ ...inputStyle, borderColor: '#ef4444' }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <select
                      value={activeFormState.motivo_retiro_onu || 'DANADO_FALLA'}
                      onChange={(e) => updateFormState(idVisita, { motivo_retiro_onu: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="DANADO_FALLA">⚡ Dañado / Falla</option>
                      <option value="REEMPLAZO_UPGRADE">🔄 Operativo / Upgrade</option>
                      <option value="DANADO_CLIENTE">💧 Dañado por Cliente</option>
                      <option value="OTRO">❓ Otro</option>
                    </select>
                    <input
                      type="text"
                      value={activeFormState.obs_retiro_onu || ''}
                      onChange={(e) => updateFormState(idVisita, { obs_retiro_onu: e.target.value })}
                      placeholder="Observación retiro"
                      style={inputStyle}
                    />
                  </div>
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 800, color: activeFormState.hubo_cambio_router ? '#fca5a5' : '#cbd5e1' }}>
                <input
                  type="checkbox"
                  checked={!!activeFormState.hubo_cambio_router}
                  onChange={(e) =>
                    updateFormState(idVisita, {
                      hubo_cambio_router: e.target.checked,
                      sn_retirado_router: e.target.checked ? activeFormState.sn_retirado_router || activeVisita.numero_serie_router || '' : '',
                    })
                  }
                />
                📦 Se retiró un Router anterior del domicilio
              </label>
              {activeFormState.hubo_cambio_router && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '6px' }}>
                  <input
                    type="text"
                    value={activeFormState.sn_retirado_router || ''}
                    onChange={(e) => updateFormState(idVisita, { sn_retirado_router: e.target.value.toUpperCase() })}
                    placeholder="Serie Router retirado"
                    style={{ ...inputStyle, borderColor: '#ef4444' }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <select
                      value={activeFormState.motivo_retiro_router || 'DANADO_FALLA'}
                      onChange={(e) => updateFormState(idVisita, { motivo_retiro_router: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="DANADO_FALLA">⚡ Dañado / Falla</option>
                      <option value="REEMPLAZO_UPGRADE">🔄 Operativo / Upgrade</option>
                      <option value="DANADO_CLIENTE">💧 Dañado por Cliente</option>
                      <option value="OTRO">❓ Otro</option>
                    </select>
                    <input
                      type="text"
                      value={activeFormState.obs_retiro_router || ''}
                      onChange={(e) => updateFormState(idVisita, { obs_retiro_router: e.target.value })}
                      placeholder="Observación retiro"
                      style={inputStyle}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* MATERIALES POR CATEGORÍA (STOCK DE BUSETA, SIN DUPLICADOS) */}
          <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
              <h6 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 850, color: '#f8fafc' }}>
                🛠️ Materiales Utilizados ({inventarioVehiculoData?.placa || 'Buseta'})
              </h6>
              <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Sin duplicados • Stock en tiempo real</span>
            </div>

            {/* Filtro rápido por categoría */}
            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
              {categoriasDisponibles.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCatMaterialFiltro(cat);
                    setMaterialASeleccionar('');
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '999px',
                    border: 'none',
                    whiteSpace: 'nowrap',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: catMaterialFiltro === cat ? '#38bdf8' : 'rgba(15, 23, 42, 0.75)',
                    color: catMaterialFiltro === cat ? '#0f172a' : '#cbd5e1',
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Selector + botón agregar */}
            <div style={{ display: 'flex', gap: '6px' }}>
              <select
                value={materialASeleccionar}
                onChange={(e) => setMaterialASeleccionar(e.target.value)}
                style={{ ...inputStyle, flex: 1 }}
              >
                <option value="">
                  {materialesFiltradosDisponibles.length > 0
                    ? `-- Selecciona material (${materialesFiltradosDisponibles.length} disp.) --`
                    : '-- No hay más materiales disponibles en esta categoría --'}
                </option>
                {materialesFiltradosDisponibles.map((m) => (
                  <option key={m.id_material} value={m.id_material}>
                    {m.nombre_material} ({m.cantidad_disponible} {m.unidad_medida})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!materialASeleccionar}
                onClick={() => {
                  if (!materialASeleccionar) return;
                  addMaterialRowWithId(idVisita, materialASeleccionar);
                  setMaterialASeleccionar('');
                }}
                style={{
                  padding: '0 14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: materialASeleccionar ? '#38bdf8' : '#334155',
                  color: materialASeleccionar ? '#0f172a' : '#64748b',
                  fontWeight: 850,
                  fontSize: '0.78rem',
                  cursor: materialASeleccionar ? 'pointer' : 'not-allowed',
                }}
              >
                + Añadir
              </button>
            </div>

            {/* Lista de materiales agregados */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {(activeFormState.materiales || []).length === 0 ? (
                <p style={{ margin: '4px 0', fontSize: '0.76rem', color: '#94a3b8', textAlign: 'center' }}>
                  Ningún material agregado todavía.
                </p>
              ) : (
                activeFormState.materiales.map((mat, idx) => {
                  const matVeh = (inventarioVehiculoData?.materiales || []).find(
                    (m) => String(m.id_material) === String(mat.id_material)
                  );
                  const maxDisp = matVeh ? Number(matVeh.cantidad_disponible || 0) : 0;
                  const superaStock = Number(mat.cantidad || 0) > maxDisp;
                  return (
                    <div
                      key={mat.id_material}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        background: 'rgba(15, 23, 42, 0.55)',
                        padding: '8px',
                        borderRadius: '8px',
                        border: superaStock ? '1px solid #ef4444' : '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#f8fafc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {matVeh ? matVeh.nombre_material : `Material #${mat.id_material}`}
                          </div>
                          <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                            {matVeh ? `${matVeh.categoria || 'GENERAL'} • Disp: ${maxDisp} ${matVeh.unidad_medida}` : 'Sin stock en buseta'}
                          </div>
                        </div>
                        <input
                          type="number"
                          min="1"
                          max={maxDisp > 0 ? maxDisp : undefined}
                          value={mat.cantidad}
                          onChange={(e) => updateMaterialRow(idVisita, idx, { cantidad: e.target.value })}
                          style={{
                            width: '62px',
                            padding: '6px',
                            borderRadius: '6px',
                            background: '#0f172a',
                            color: superaStock ? '#f87171' : 'white',
                            border: superaStock ? '1px solid #ef4444' : '1px solid #475569',
                            textAlign: 'center',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => removeMaterialRow(idVisita, idx)}
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', fontSize: '1.15rem', cursor: 'pointer', padding: '0 4px' }}
                          title="Quitar material"
                        >
                          &times;
                        </button>
                      </div>
                      {superaStock && (
                        <div style={{ color: '#f87171', fontSize: '0.7rem', fontWeight: 700 }}>
                          ⚠️ Supera el stock disponible ({maxDisp})
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => irAModulo(2)}
            style={{ width: '100%', padding: '12px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #0284c7, #2563eb)', color: 'white', fontWeight: 850, fontSize: '0.9rem', cursor: 'pointer' }}
          >
            Siguiente: Potencias Ópticas y WiFi →
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* MÓDULO 2: POTENCIAS ÓPTICAS, WIFI dBm Y EXCEPCIONES OTP            */}
      {/* =================================================================== */}
      {moduloActual === 2 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Última Milla */}
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
              <h6 style={{ margin: 0, fontSize: '0.86rem', fontWeight: 850, color: '#38bdf8' }}>
                ⚡ 2. Última Milla (Potencias Ópticas)
              </h6>
              <div style={{ display: 'flex', gap: '6px' }}>
                {oltResult && (
                  <button
                    type="button"
                    onClick={importarDesdeSmartOLT}
                    style={{ background: '#059669', color: 'white', border: 'none', padding: '4px 9px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    📥 Usar SmartOLT
                  </button>
                )}
                {typeof onOpenSmartOLTTab === 'function' && (
                  <button
                    type="button"
                    onClick={onOpenSmartOLTTab}
                    style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.4)', padding: '4px 9px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    🔍 Medir OLT
                  </button>
                )}
              </div>
            </div>

            {evalPot.exento && (
              <div style={{ background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.35)', padding: '8px 10px', borderRadius: '8px', fontSize: '0.75rem', color: '#93c5fd', fontWeight: 700 }}>
                ℹ️ Visita exenta de bloqueo por potencia óptica (Solo TV/Cable, Retiro o Cancelación).
              </div>
            )}

            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Rango permitido: Enganche (RX) / NAP / Conector hasta <strong style={{ color: '#e2e8f0' }}>{evalPot.rxMax} dBm</strong> | Retorno (TX) hasta <strong style={{ color: '#e2e8f0' }}>{evalPot.txMax} dBm</strong> (el signo negativo se ajusta automático).
            </div>

            {/* Fila 1: Caja NAP */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr auto', gap: '8px', alignItems: 'center', background: 'rgba(15, 23, 42, 0.6)', padding: '8px 10px', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#e2e8f0' }}>Caja NAP (dBm)</span>
              <input
                type="text"
                inputMode="decimal"
                value={activeFormState.potencia_nap_dbm || ''}
                onChange={(e) => updateFormState(idVisita, { potencia_nap_dbm: e.target.value })}
                onBlur={(e) => {
                  const norm = normalizarDbmJS(e.target.value);
                  updateFormState(idVisita, {
                    potencia_nap_dbm: norm,
                    potencia_nap_ok: norm !== '' ? Number(norm) >= evalPot.napMax && Number(norm) !== 0 : false,
                  });
                }}
                placeholder="-18.5"
                style={{ ...inputStyle, textAlign: 'center', fontWeight: 800 }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 800, color: '#34d399', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={!!activeFormState.potencia_nap_ok}
                  onChange={(e) => updateFormState(idVisita, { potencia_nap_ok: e.target.checked })}
                />
                OK
              </label>
            </div>

            {/* Fila 2: Conector Domicilio */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr auto', gap: '8px', alignItems: 'center', background: 'rgba(15, 23, 42, 0.6)', padding: '8px 10px', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#e2e8f0' }}>Conector Domicilio (dBm)</span>
              <input
                type="text"
                inputMode="decimal"
                value={activeFormState.potencia_conector_dbm || ''}
                onChange={(e) => updateFormState(idVisita, { potencia_conector_dbm: e.target.value })}
                onBlur={(e) => {
                  const norm = normalizarDbmJS(e.target.value);
                  updateFormState(idVisita, {
                    potencia_conector_dbm: norm,
                    potencia_conector_ok: norm !== '' ? Number(norm) >= evalPot.conMax && Number(norm) !== 0 : false,
                  });
                }}
                placeholder="-19.2"
                style={{ ...inputStyle, textAlign: 'center', fontWeight: 800 }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 800, color: '#34d399', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={!!activeFormState.potencia_conector_ok}
                  onChange={(e) => updateFormState(idVisita, { potencia_conector_ok: e.target.checked })}
                />
                OK
              </label>
            </div>

            {/* Fila 3: Equipo ONU (RX & TX) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'rgba(15, 23, 42, 0.6)', padding: '8px 10px', borderRadius: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#e2e8f0' }}>Equipo ONU (dBm)</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 800, color: '#34d399', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={!!activeFormState.potencia_onu_ok}
                    onChange={(e) => updateFormState(idVisita, { potencia_onu_ok: e.target.checked })}
                  />
                  Potencia OK
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'block', marginBottom: '2px' }}>Enganche / RX (dBm):</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={activeFormState.potencia_onu_rx_dbm || ''}
                    onChange={(e) => updateFormState(idVisita, { potencia_onu_rx_dbm: e.target.value })}
                    onBlur={(e) => {
                      const norm = normalizarDbmJS(e.target.value);
                      updateFormState(idVisita, {
                        potencia_onu_rx_dbm: norm,
                        potencia_onu_ok: norm !== '' ? Number(norm) >= evalPot.rxMax && Number(norm) !== 0 : false,
                      });
                    }}
                    placeholder="-19.8"
                    style={{ ...inputStyle, textAlign: 'center', fontWeight: 800 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: '#94a3b8', display: 'block', marginBottom: '2px' }}>Retorno / TX (dBm):</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={activeFormState.potencia_onu_tx_dbm || ''}
                    onChange={(e) => updateFormState(idVisita, { potencia_onu_tx_dbm: e.target.value })}
                    onBlur={(e) => {
                      const norm = normalizarDbmJS(e.target.value);
                      updateFormState(idVisita, { potencia_onu_tx_dbm: norm });
                    }}
                    placeholder="-24.1"
                    style={{ ...inputStyle, textAlign: 'center', fontWeight: 800 }}
                  />
                </div>
              </div>
            </div>

            {/* FLUJO DE EXCEPCIÓN OTP SI POTENCIA ESTÁ FUERA DE RANGO */}
            {evalPot.fueraRango && !evalPot.exento && (
              <div
                style={{
                  background: otpAutorizado ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                  border: `1.5px solid ${otpAutorizado ? '#10b981' : '#ef4444'}`,
                  borderRadius: '10px',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 900, color: otpAutorizado ? '#34d399' : '#fca5a5' }}>
                  {otpAutorizado
                    ? `🔓 Excepción Autorizada por ${activeFormState.otp_aprobado_por || 'Supervisor'} (OTP ${activeFormState.otp_autorizacion})`
                    : `🚨 Potencia Fuera de Rango: ${evalPot.motivos.join(' • ')}`}
                </div>

                {!otpAutorizado && (
                  <>
                    <div style={{ fontSize: '0.73rem', color: '#fecaca' }}>
                      No se permite cerrar la visita normal con potencia degradada sin código de autorización (Admin / Asesor).
                    </div>
                    <select
                      value={motivoOtp}
                      onChange={(e) => setMotivoOtp(e.target.value)}
                      style={inputStyle}
                    >
                      {MOTIVOS_EXCEPCION_OTP.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={detalleOtp}
                      onChange={(e) => setDetalleOtp(e.target.value)}
                      placeholder="Detalle adicional para el supervisor (opcional)..."
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      disabled={otpEnviando}
                      onClick={solicitarOtpSupervisor}
                      style={{
                        width: '100%',
                        padding: '9px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#f59e0b',
                        color: '#0f172a',
                        fontWeight: 900,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      {otpEnviando ? 'Enviando solicitud...' : '📲 Solicitar Código OTP a Supervisión / Telegram'}
                    </button>

                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <input
                        type="text"
                        maxLength={6}
                        inputMode="numeric"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Código OTP (6 dígitos)"
                        style={{ ...inputStyle, flex: 1, textAlign: 'center', fontWeight: 900, letterSpacing: '3px', fontSize: '0.95rem' }}
                      />
                      <button
                        type="button"
                        disabled={otpValidando}
                        onClick={verificarOtpSupervisor}
                        style={{
                          padding: '0 14px',
                          borderRadius: '8px',
                          border: 'none',
                          background: '#10b981',
                          color: 'white',
                          fontWeight: 850,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                        }}
                      >
                        {otpValidando ? '...' : 'Validar OTP'}
                      </button>
                    </div>
                  </>
                )}

                {otpMsg.text && (
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: otpMsg.type === 'success' ? '#34d399' : '#fca5a5' }}>
                    {otpMsg.text}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Potencias WiFi por Zonas / Mapa de Calor por Pisos */}
          <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
              <h6 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 850, color: '#f8fafc' }}>
                🗺️ Señal WiFi por Zonas y Pisos (dBm)
              </h6>
              {motionStatus?.has_sensor && (
                <span style={{ fontSize: '0.68rem', fontWeight: 800, color: motionStatus.pasos >= 4 ? '#34d399' : '#94a3b8', background: 'rgba(15,23,42,0.7)', padding: '3px 8px', borderRadius: '999px' }}>
                  🚶 {motionStatus.pasos || 0} pasos • {motionStatus.segundos_desde_ultima || 0}s
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
              Camina hasta cada ambiente, marca dónde está el <strong>📍 Router / 🟣 Mesh</strong> y presiona <strong>Medir 5s</strong> (en pruebas puedes editar manual).
            </div>

            {/* Selector de Pisos */}
            {(() => {
              const pisosEnLista = Array.from(
                new Set([1, 2, ...(activeFormState.wifi_zonas || []).map((z) => Number(z.piso) || 1)])
              ).sort((a, b) => a - b);
              return (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {pisosEnLista.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPisoActivoWifi(p)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '8px',
                        border: pisoActivoWifi === p ? '1.5px solid #38bdf8' : '1px solid #334155',
                        background: pisoActivoWifi === p ? 'rgba(56, 189, 248, 0.16)' : '#0f172a',
                        color: pisoActivoWifi === p ? '#7dd3fc' : '#cbd5e1',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {p === 1 ? '🏠 Planta Baja' : `🏢 Piso ${p}`}
                    </button>
                  ))}
                  {pisosEnLista.length < 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextPiso = Math.max(...pisosEnLista) + 1;
                        updateFormState(idVisita, {
                          wifi_zonas: [
                            ...(activeFormState.wifi_zonas || []),
                            { zona: `Piso ${nextPiso}`, piso: nextPiso, es_router: false, es_mesh: false, dbm: '', ssid: '', band: '' },
                          ],
                        });
                        setPisoActivoWifi(nextPiso);
                      }}
                      style={{
                        padding: '5px 9px',
                        borderRadius: '8px',
                        border: '1px dashed #475569',
                        background: 'transparent',
                        color: '#94a3b8',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + Piso
                    </button>
                  )}
                </div>
              );
            })()}

            {wifiFeedback && (
              <div style={{ background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.35)', padding: '6px 10px', borderRadius: '8px', fontSize: '0.74rem', color: '#7dd3fc', fontWeight: 700 }}>
                {wifiFeedback}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(activeFormState.wifi_zonas || []).map((z, idx) => {
                if ((Number(z.piso) || 1) !== pisoActivoWifi) return null;
                const cls = clasificarSenalWifi(z.dbm);
                const isScanning = wifiScanState.scanningIdx === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      background: 'rgba(15, 23, 42, 0.72)',
                      border: `1.5px solid ${z.dbm ? cls.border : 'rgba(255,255,255,0.08)'}`,
                      padding: '8px 10px',
                      borderRadius: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 850, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span>{z.zona}</span>
                          {z.dbm && (
                            <span style={{ fontSize: '0.64rem', fontWeight: 900, color: cls.color, background: cls.bg, padding: '1px 6px', borderRadius: '6px' }}>
                              {cls.label}
                            </span>
                          )}
                        </div>
                        {(z.band || z.bssid) && (
                          <div style={{ fontSize: '0.64rem', color: '#38bdf8' }}>
                            {z.band || ''} {z.ssid ? `• ${z.ssid}` : ''} {z.bssid ? `• ${z.bssid.slice(-8)}` : ''}
                          </div>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={z.dbm || ''}
                        onChange={(e) => {
                          const next = [...(activeFormState.wifi_zonas || [])];
                          next[idx] = { ...next[idx], dbm: e.target.value };
                          updateFormState(idVisita, { wifi_zonas: next });
                        }}
                        onBlur={(e) => {
                          const next = [...(activeFormState.wifi_zonas || [])];
                          const valNorm = normalizarDbmJS(e.target.value);
                          next[idx] = {
                            ...next[idx],
                            dbm: valNorm,
                            capturado_en: valNorm && !next[idx].capturado_en ? new Date().toISOString() : next[idx].capturado_en,
                          };
                          updateFormState(idVisita, { wifi_zonas: next });
                        }}
                        placeholder="-55"
                        style={{ ...inputStyle, width: '68px', textAlign: 'center', fontWeight: 900 }}
                      />
                      <button
                        type="button"
                        disabled={wifiScanState.scanningIdx !== null}
                        onClick={() => capturarWifiZona(idx)}
                        style={{
                          background: isScanning ? '#b91c1c' : '#0284c7',
                          color: 'white',
                          border: 'none',
                          padding: '7px 10px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: wifiScanState.scanningIdx !== null ? 'wait' : 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isScanning ? `⏳ ${wifiScanState.pct}%` : '📡 Medir 5s'}
                      </button>
                      {idx >= 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = (activeFormState.wifi_zonas || []).filter((_, i) => i !== idx);
                            updateFormState(idVisita, { wifi_zonas: next });
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', fontSize: '1.1rem', cursor: 'pointer' }}
                        >
                          &times;
                        </button>
                      )}
                    </div>

                    {isScanning && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <div style={{ width: '100%', height: '6px', background: '#334155', borderRadius: '999px', overflow: 'hidden' }}>
                          <div style={{ width: `${wifiScanState.pct}%`, height: '100%', background: '#38bdf8', transition: 'width 0.3s' }} />
                        </div>
                        <span style={{ fontSize: '0.66rem', color: '#7dd3fc', fontWeight: 700 }}>
                          Muestreando dentro de {z.zona}... {wifiScanState.liveDbm ? `${wifiScanState.liveDbm} dBm` : ''} ({wifiScanState.muestras} lecturas)
                        </span>
                      </div>
                    )}

                    {/* Marcadores 📍 Router / 🟣 Mesh */}
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => marcarEquipoEnZona(idx, 'es_router')}
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '6px',
                          border: z.es_router ? '1px solid #f8fafc' : '1px solid #334155',
                          background: z.es_router ? '#111827' : 'transparent',
                          color: z.es_router ? '#ffffff' : '#94a3b8',
                          cursor: 'pointer',
                        }}
                      >
                        📍 {z.es_router ? 'Router aquí ✓' : 'Marcar Router'}
                      </button>
                      <button
                        type="button"
                        onClick={() => marcarEquipoEnZona(idx, 'es_mesh')}
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '6px',
                          border: z.es_mesh ? '1px solid #a855f7' : '1px solid #334155',
                          background: z.es_mesh ? 'rgba(109, 40, 217, 0.35)' : 'transparent',
                          color: z.es_mesh ? '#e9d5ff' : '#94a3b8',
                          cursor: 'pointer',
                        }}
                      >
                        🟣 {z.es_mesh ? 'Mesh aquí ✓' : 'Marcar Mesh'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                value={nuevaZonaWifi}
                onChange={(e) => setNuevaZonaWifi(e.target.value)}
                placeholder={`Ej. Estudio, Cuarto 2 (Piso ${pisoActivoWifi})...`}
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={agregarZonaWifi}
                style={{ padding: '0 12px', borderRadius: '8px', border: '1px solid #38bdf8', background: 'rgba(56, 189, 248, 0.12)', color: '#38bdf8', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                + Agregar en Piso {pisoActivoWifi}
              </button>
            </div>

            <WifiHeatmapCard wifiZonas={activeFormState.wifi_zonas} titulo="Vista previa Mapa de Cobertura" dark />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '8px' }}>
            <button
              type="button"
              onClick={() => irAModulo(1)}
              style={{ padding: '11px', borderRadius: '10px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer' }}
            >
              ← Anterior
            </button>
            <button
              type="button"
              onClick={() => irAModulo(3)}
              style={{ padding: '11px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #0284c7, #2563eb)', color: 'white', fontWeight: 850, fontSize: '0.88rem', cursor: 'pointer' }}
            >
              Siguiente: Checklist →
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MÓDULO 3: CHECKLIST TÉCNICO                                         */}
      {/* =================================================================== */}
      {moduloActual === 3 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* BLOQUE CATV EN FIBRA Y HFC (SOLO SI SERVICIO INCLUYE TV/COMBO/CABLE) */}
          {showCatvBlock && (
            <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.35)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <h6 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 900, color: '#fbbf24' }}>
                📺 CATV en Fibra y HFC (Servicio con TV/Cable)
              </h6>
              {[
                { key: 'senal_tvs', label: "Señal correcta en todas las TV's" },
                { key: 'conectores_rg6', label: 'Conectores RG6 correctos' },
                { key: 'distribucion_tvs', label: "Distribución correcta para las TV's" },
                { key: 'grilla_canales', label: 'Entrega de grilla de canales' },
              ].map((item) => (
                <label key={item.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.79rem', fontWeight: 700, color: '#f8fafc', cursor: 'pointer', background: 'rgba(15,23,42,0.45)', padding: '7px 10px', borderRadius: '8px' }}>
                  <input
                    type="checkbox"
                    checked={!!activeFormState.catv_checks?.[item.key]}
                    onChange={(e) =>
                      updateFormState(idVisita, {
                        catv_checks: { ...(activeFormState.catv_checks || {}), [item.key]: e.target.checked },
                      })
                    }
                  />
                  {item.label}
                </label>
              ))}
            </div>
          )}

          {/* BLOQUE SMART HOME (DESPLEGABLE CON SWITCH) */}
          <div style={{ background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 900, color: '#34d399' }}>
              <span>🏠 ¿Aplica Smart Home?</span>
              <input
                type="checkbox"
                checked={!!activeFormState.aplica_smart_home}
                onChange={(e) => updateFormState(idVisita, { aplica_smart_home: e.target.checked })}
                style={{ transform: 'scale(1.2)' }}
              />
            </label>
            {activeFormState.aplica_smart_home && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                {[
                  { key: 'pruebas_funcionamiento', label: 'Se realizó pruebas de funcionamiento correcto' },
                  { key: 'senal_wifi_adecuada', label: 'La señal del WiFi es la adecuada para su funcionamiento' },
                  { key: 'equipos_perfectas_condiciones', label: 'Los equipos se entregan en perfectas condiciones' },
                ].map((item) => (
                  <label key={item.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.79rem', fontWeight: 700, color: '#f8fafc', cursor: 'pointer', background: 'rgba(15,23,42,0.45)', padding: '7px 10px', borderRadius: '8px' }}>
                    <input
                      type="checkbox"
                      checked={!!activeFormState.smart_home_checks?.[item.key]}
                      onChange={(e) =>
                        updateFormState(idVisita, {
                          smart_home_checks: { ...(activeFormState.smart_home_checks || {}), [item.key]: e.target.checked },
                        })
                      }
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* 10 ACTIVIDADES SÍ / NO */}
          <div style={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h6 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 850, color: '#38bdf8' }}>
              ✅ 3. Verificación de Actividades Técnicas
            </h6>

            {ACTIVIDADES_CHECKLIST_CATALOGO.map((act) => {
              const ans = actividadesMap[act.num] || { respuesta: act.alertaSi === 'SI' ? 'NO' : 'SI', observacion: '' };
              const requiereObs = ans.respuesta === act.alertaSi;

              return (
                <div
                  key={act.num}
                  style={{
                    background: 'rgba(15, 23, 42, 0.65)',
                    border: requiereObs && !String(ans.observacion || '').trim() ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.06)',
                    borderRadius: '10px',
                    padding: '10px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '7px',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#e2e8f0', lineHeight: 1.35 }}>
                    <strong style={{ color: '#38bdf8' }}>{act.num}.</strong> {act.texto}
                  </div>

                  {act.autoPorApp ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(16, 185, 129, 0.12)', padding: '5px 8px', borderRadius: '6px' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#34d399' }}>
                        ✓ Automatizado por la App (Fotos / GPS / Potencias)
                      </span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#10b981' }}>SÍ</span>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {['SI', 'NO'].map((opt) => {
                          const selected = ans.respuesta === opt;
                          const isNormal = opt !== act.alertaSi;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => updateActividad(act.num, { respuesta: opt })}
                              style={{
                                flex: 1,
                                padding: '6px',
                                borderRadius: '7px',
                                border: selected
                                  ? `1.5px solid ${isNormal ? '#10b981' : '#f59e0b'}`
                                  : '1px solid #334155',
                                background: selected
                                  ? isNormal
                                    ? 'rgba(16, 185, 129, 0.2)'
                                    : 'rgba(245, 158, 11, 0.2)'
                                  : '#0f172a',
                                color: selected ? (isNormal ? '#34d399' : '#fbbf24') : '#94a3b8',
                                fontWeight: 850,
                                fontSize: '0.76rem',
                                cursor: 'pointer',
                              }}
                            >
                              {opt === 'SI' ? 'SÍ' : 'NO'}
                              {act.alertaSi === 'SI' && opt === 'NO' ? ' (Normal)' : ''}
                              {act.alertaSi === 'SI' && opt === 'SI' ? ' (Especificar)' : ''}
                            </button>
                          );
                        })}
                      </div>

                      {requiereObs && (
                        <input
                          type="text"
                          value={ans.observacion || ''}
                          onChange={(e) => updateActividad(act.num, { observacion: e.target.value })}
                          placeholder={act.placeholderObs}
                          style={{ ...inputStyle, borderColor: '#f59e0b', fontSize: '0.76rem' }}
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '8px' }}>
            <button
              type="button"
              onClick={() => irAModulo(2)}
              style={{ padding: '11px', borderRadius: '10px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer' }}
            >
              ← Anterior
            </button>
            <button
              type="button"
              onClick={() => irAModulo(4)}
              style={{ padding: '11px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #0284c7, #2563eb)', color: 'white', fontWeight: 850, fontSize: '0.88rem', cursor: 'pointer' }}
            >
              Siguiente: Fotos y Cierre →
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MÓDULO 4: FOTOS, SOLUCIÓN, OBSERVACIÓN Y FIRMA                      */}
      {/* =================================================================== */}
      {moduloActual === 4 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Fotos */}
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, color: '#38bdf8', fontSize: '0.8rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeFormState.equipos_juntos}
                onChange={(e) => updateFormState(idVisita, { equipos_juntos: e.target.checked })}
              />
              ¿ONU y Router quedaron juntos?
            </label>

            <strong style={{ fontWeight: 700, fontSize: '0.82rem', color: '#94a3b8' }}>📷 Evidencia Fotográfica:</strong>
            {activeFormState.equipos_juntos ? (
              <div>
                <label style={{ fontSize: '0.75rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>Foto conjunta de ONU y Router:</label>
                <label style={{ width: '100%', background: 'rgba(255,255,255,0.06)', color: '#f8fafc', border: '1px solid #475569', padding: '8px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800, textAlign: 'center', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', boxSizing: 'border-box' }}>
                  <i className="fa-solid fa-images" style={{ color: '#38bdf8' }}></i> Seleccionar Foto
                  <input type="file" accept="image/*" onChange={(e) => comprimirYConvertirFoto(idVisita, e.target, 'foto_equipos', 'preview-foto-conjunta')} style={{ display: 'none' }} />
                </label>
                <img id="preview-foto-conjunta" style={{ maxWidth: '100%', maxHeight: '110px', display: activeFormState.foto_equipos_base64 ? 'block' : 'none', borderRadius: '6px', margin: '8px auto 0', border: '1px solid #475569' }} src={activeFormState.foto_equipos_base64} alt="Preview" />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>Foto de ONU:</label>
                  <label style={{ width: '100%', background: 'rgba(255,255,255,0.06)', color: '#f8fafc', border: '1px solid #475569', padding: '8px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800, textAlign: 'center', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', boxSizing: 'border-box' }}>
                    <i className="fa-solid fa-images" style={{ color: '#38bdf8' }}></i> Foto ONU
                    <input type="file" accept="image/*" onChange={(e) => comprimirYConvertirFoto(idVisita, e.target, 'foto_equipos', 'preview-foto-onu')} style={{ display: 'none' }} />
                  </label>
                  <img id="preview-foto-onu" style={{ maxWidth: '100%', maxHeight: '95px', display: activeFormState.foto_equipos_base64 ? 'block' : 'none', borderRadius: '6px', margin: '6px auto 0', border: '1px solid #475569' }} src={activeFormState.foto_equipos_base64} alt="ONU" />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#cbd5e1', display: 'block', marginBottom: '4px' }}>Foto de Router:</label>
                  <label style={{ width: '100%', background: 'rgba(255,255,255,0.06)', color: '#f8fafc', border: '1px solid #475569', padding: '8px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800, textAlign: 'center', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', boxSizing: 'border-box' }}>
                    <i className="fa-solid fa-images" style={{ color: '#38bdf8' }}></i> Foto Router
                    <input type="file" accept="image/*" onChange={(e) => comprimirYConvertirFoto(idVisita, e.target, 'foto_equipos_2', 'preview-foto-router')} style={{ display: 'none' }} />
                  </label>
                  <img id="preview-foto-router" style={{ maxWidth: '100%', maxHeight: '95px', display: activeFormState.foto_equipos_2_base64 ? 'block' : 'none', borderRadius: '6px', margin: '6px auto 0', border: '1px solid #475569' }} src={activeFormState.foto_equipos_2_base64} alt="Router" />
                </div>
              </div>
            )}

            <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block', marginBottom: '6px', fontWeight: 700 }}>📷 Fotos Adicionales (Opcional - Máx 4):</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} style={{ background: 'rgba(0,0,0,0.15)', padding: '6px', borderRadius: '6px', textAlign: 'center' }}>
                    <label style={{ display: 'block', background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', border: '1px solid #475569', padding: '5px', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}>
                      Extra {idx}
                      <input type="file" accept="image/*" onChange={(e) => comprimirYConvertirFoto(idVisita, e.target, `foto_extra_${idx}`, `preview-foto-extra-${idx}`)} style={{ display: 'none' }} />
                    </label>
                    <img id={`preview-foto-extra-${idx}`} style={{ display: activeFormState[`foto_extra_${idx}_base64`] ? 'block' : 'none', maxHeight: '50px', maxWidth: '100%', borderRadius: '4px', margin: '4px auto' }} src={activeFormState[`foto_extra_${idx}_base64`]} alt="" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Solución */}
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.82rem', display: 'block', marginBottom: '5px', color: '#94a3b8' }}>Solución Técnica Aplicada:</label>
            <select
              value={activeFormState.solucion_tecnico}
              onChange={(e) => updateFormState(idVisita, { solucion_tecnico: e.target.value })}
              required
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #475569', background: '#1e293b', color: 'white', fontSize: '0.85rem' }}
            >
              <option value="">-- Seleccione la solución --</option>
              {activeVisita.es_instalacion === 1 ? (
                <>
                  <option value="INSTALACION EFECTIVA">INSTALACION EFECTIVA</option>
                  <option value="SOLUCION PARCIAL">SOLUCION PARCIAL</option>
                </>
              ) : (
                soluciones
                  .filter((s) => {
                    const n = (s?.nombre || '').toUpperCase();
                    return !n.includes('REAGENDAD') && !n.includes('SATURACI') && !n.includes('NO DESEA') && !n.includes('SIN RESPUESTA') && !n.includes('CANCELAD');
                  })
                  .map((s, idx) => (
                    <option key={idx} value={s.nombre}>{s.nombre}</option>
                  ))
              )}
            </select>
          </div>

          {/* Observación Técnica + Resumir Checklist */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', gap: '6px' }}>
              <label style={{ fontWeight: 700, fontSize: '0.82rem', color: '#94a3b8' }}>Observaciones y Recomendaciones:</label>
              <button
                type="button"
                onClick={() => {
                  const resumen = generarResumenChecklist(activeFormState, activeVisita, inventarioVehiculoData?.materiales || []);
                  const actual = (activeFormState.observacion_tecnico || '').trim();
                  updateFormState(idVisita, {
                    observacion_tecnico: actual ? `${actual}\n\n${resumen}` : resumen,
                  });
                }}
                style={{ background: 'rgba(56, 189, 248, 0.16)', border: '1px solid rgba(56, 189, 248, 0.45)', color: '#38bdf8', fontSize: '0.71rem', fontWeight: 800, padding: '4px 8px', borderRadius: '6px', cursor: 'pointer' }}
              >
                ✨ Resumir Checklist
              </button>
            </div>
            <textarea
              value={activeFormState.observacion_tecnico}
              onChange={(e) => updateFormState(idVisita, { observacion_tecnico: e.target.value })}
              rows="4"
              required
              placeholder="Escriba los detalles del trabajo o presione 'Resumir Checklist'..."
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #475569', background: '#1e293b', color: 'white', fontSize: '0.82rem', boxSizing: 'border-box' }}
            />
          </div>

          {/* Firma */}
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px', padding: '12px' }}>
            <strong style={{ fontWeight: 700, fontSize: '0.82rem', display: 'block', marginBottom: '8px', color: '#94a3b8' }}>✍️ Firma de Conformidad:</strong>
            <select
              value={activeFormState.metodo_firma}
              onChange={(e) => updateFormState(idVisita, { metodo_firma: e.target.value, firma_recibida: '0', firma_cliente_base64: '' })}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #475569', background: '#1e293b', color: '#f8fafc', fontSize: '0.82rem', marginBottom: '10px' }}
            >
              <option value="REMOTA">Firma Remota (QR o WhatsApp)</option>
              <option value="DIRECTA">Firma Directa en Celular del Técnico</option>
              <option value="SIN_FIRMA">Finalizar sin Firma (Cliente Ausente / Externo)</option>
            </select>

            {activeFormState.metodo_firma === 'REMOTA' && (
              <div>
                {activeFormState.firma_recibida === '1' ? (
                  <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid #10b981', color: '#10b981', padding: '10px', borderRadius: '6px', fontSize: '0.8rem', textAlign: 'center', fontWeight: 800, marginBottom: '8px' }}>
                    ✓ ¡Firma recibida exitosamente!
                  </div>
                ) : (
                  <div style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid #f59e0b', color: '#f59e0b', padding: '10px', borderRadius: '6px', fontSize: '0.8rem', textAlign: 'center', fontWeight: 800, marginBottom: '8px' }}>
                    ⏳ Esperando firma remota del cliente...
                  </div>
                )}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => enviarLinkFirmaWhatsApp(activeVisita.telefonos, tecnicoRealName, activeVisita.token_rastreo, idVisita)} style={{ flex: 1, padding: '9px', borderRadius: '6px', border: 'none', background: '#25d366', color: 'white', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>
                    WhatsApp
                  </button>
                  <button type="button" onClick={() => mostrarQRDeFirma(activeVisita.token_rastreo, activeVisita.cliente, idVisita)} style={{ flex: 1, padding: '9px', borderRadius: '6px', border: 'none', background: '#4f46e5', color: 'white', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>
                    Mostrar QR
                  </button>
                </div>
              </div>
            )}

            {activeFormState.metodo_firma === 'DIRECTA' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="firma-canvas-container" style={{ background: '#fafafa', borderRadius: '8px', border: '1px solid #cbd5e1', overflow: 'hidden', touchAction: 'none', overscrollBehavior: 'none' }}>
                  <canvas
                    ref={canvasRef}
                    width={320}
                    height={150}
                    onMouseDown={startSignatureDrawing}
                    onMouseMove={drawSignatureLine}
                    onMouseUp={stopSignatureDrawing}
                    onMouseLeave={stopSignatureDrawing}
                    style={{ display: 'block', width: '100%', height: '150px', cursor: 'crosshair', touchAction: 'none', overscrollBehavior: 'none' }}
                  />
                </div>
                {activeFormState.firma_recibida === '1' && (
                  <div style={{ color: '#10b981', fontSize: '0.75rem', fontWeight: 800, textAlign: 'center' }}>✓ Firma guardada localmente</div>
                )}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" onClick={() => limpiarCanvasFirma(idVisita)} style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}>Limpiar</button>
                  <button type="button" onClick={() => guardarFirmaDirecta(idVisita)} style={{ flex: 1, padding: '8px', borderRadius: '6px', border: 'none', background: '#10b981', color: 'white', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}>Guardar Firma</button>
                </div>
              </div>
            )}

            {activeFormState.metodo_firma === 'SIN_FIRMA' && (
              <select
                value={activeFormState.motivo_sin_firma}
                onChange={(e) => updateFormState(idVisita, { motivo_sin_firma: e.target.value })}
                style={inputStyle}
              >
                <option value="TRABAJO_EXTERNO">Trabajo Externo (NAP / Poste)</option>
                <option value="CLIENTE_AUSENTE">Cliente Ausente / No contesta</option>
                <option value="SOPORTE_REMOTO">Soporte Lógico Remoto</option>
                <option value="TERCERA_EDAD_DISCAPACIDAD_SIN_FIRMA">Cliente de Tercera Edad (No puede firmar)</option>
                <option value="OTROS">Otros motivos</option>
              </select>
            )}
          </div>

          {/* GPS */}
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.82rem', display: 'block', marginBottom: '5px', color: '#94a3b8' }}>Coordenadas de Cierre (GPS):</label>
            <input type="text" value={activeFormState.coordenadas_tecnico} readOnly placeholder="Ubicación GPS pendiente" style={{ ...inputStyle, textAlign: 'center', fontWeight: 'bold' }} />
            <button
              type="button"
              onClick={() => captureGPSCoordinates(idVisita)}
              style={{ width: '100%', padding: '10px', marginTop: '6px', borderRadius: '8px', border: 'none', background: '#475569', color: 'white', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
            >
              <i className="fa-solid fa-location-crosshairs"></i> Capturar Mi Ubicación Actual
            </button>
          </div>

          {/* Resumen de estado de módulos antes de finalizar */}
          <div style={{ background: 'rgba(15, 23, 42, 0.7)', border: '1px solid #334155', borderRadius: '10px', padding: '10px', fontSize: '0.73rem', color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: '2px' }}>Estado de Validación de Módulos:</div>
            <div style={{ color: mod1Ok ? '#34d399' : '#fbbf24' }}>{mod1Ok ? '✓' : '⚠️'} Módulo 1: Equipos, Red y Materiales</div>
            <div style={{ color: mod2Ok ? '#34d399' : '#f87171' }}>
              {mod2Ok ? '✓' : '🚫'} Módulo 2: Potencias Ópticas {evalPot.fueraRango && !evalPot.exento && !otpAutorizado ? '(Requiere OTP Supervisor)' : ''}
            </div>
            <div style={{ color: mod3Ok ? '#34d399' : '#fbbf24' }}>
              {mod3Ok ? '✓' : '⚠️'} Módulo 3: Checklist Técnico {actividadesFaltantesObs.length > 0 ? `(Falta obs. en #${actividadesFaltantesObs.map((a) => a.num).join(', #')})` : ''}
            </div>
            <div style={{ color: mod4Ok ? '#34d399' : '#fbbf24' }}>{mod4Ok ? '✓' : '⚠️'} Módulo 4: Fotos, Solución, Firma y GPS</div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px' }}>
            <button
              type="button"
              onClick={() => irAModulo(3)}
              style={{ padding: '12px', borderRadius: '10px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer' }}
            >
              ← Anterior
            </button>
            <button
              type="submit"
              disabled={isFinalizing}
              style={{
                padding: '13px',
                borderRadius: '12px',
                border: 'none',
                background: isFinalizing ? '#64748b' : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: 'white',
                fontWeight: 900,
                fontSize: '0.92rem',
                cursor: isFinalizing ? 'not-allowed' : 'pointer',
              }}
            >
              {isFinalizing ? 'Guardando...' : '✓ Guardar y Finalizar Visita'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenPosponer(idVisita)}
            style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
          >
            <i className="fa-solid fa-clock"></i> Posponer para más tarde hoy
          </button>
        </div>
      )}
    </form>
  );
}

export default ChecklistTecnicoModulo;
