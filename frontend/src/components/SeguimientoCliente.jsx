import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import EncuestaCliente from './EncuestaCliente';
import { AnimatedTabPill, SmoothPanel } from './ui/MotionPrimitives';

export default function SeguimientoCliente({ token }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [modalFoto, setModalFoto] = useState(null);
  const [activeTab, setActiveTab] = useState('info'); // 'info' | 'mapa' | 'encuesta'
  const userInteractedTabRef = useRef(false);

  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const clientMarkerRef = useRef(null);
  const polylineRef = useRef(null);
  const mapInstanceRef = useRef(null);

  useEffect(() => {
    let intervalId = null;

    const fetchTracking = async () => {
      try {
        const res = await fetch(`/api/rastreo_ubicacion/${token}?t=${new Date().getTime()}`);
        const result = await res.json();

        if (res.ok && result.status === 'ok') {
          setData(result);
          setLoading(false);

          // Si el usuario no ha cambiado manualmente de pestaña, seleccionar la pestaña óptima según el estado
          if (!userInteractedTabRef.current) {
            if (result.estado === 'FINALIZADA') {
              setActiveTab('encuesta');
            } else if (result.estado === 'EN_RUTA' || result.estado === 'EN_PROGRESO') {
              setActiveTab('mapa');
            } else {
              setActiveTab('info');
            }
          }
        } else {
          setError(result.message || 'Este enlace no es válido o ha caducado.');
          setLoading(false);
        }
      } catch (err) {
        console.error("Error consultando tracking:", err);
        setError('Error al consultar la información de la visita.');
        setLoading(false);
      }
    };

    fetchTracking();
    intervalId = setInterval(fetchTracking, 5000);

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [token]);

  // Efecto dedicado a inicializar y mantener el mapa Leaflet cuando la pestaña 'mapa' está activa
  useEffect(() => {
    if (activeTab !== 'mapa' || !window.L || !mapRef.current || !data) return;

    const tecLat = data.lat;
    const tecLon = data.lon;
    if (tecLat == null || tecLon == null) return;

    const tecCoords = [tecLat, tecLon];

    // 1. Si aún no existe instancia del mapa, crearla
    if (!mapInstanceRef.current) {
      try {
        if (mapRef.current._leaflet_id) {
          mapRef.current._leaflet_id = null;
        }
      } catch (e) {}

      const map = window.L.map(mapRef.current, {
        zoomControl: true,
        attributionControl: false
      }).setView(tecCoords, 15);

      window.L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
        attribution: '&copy; Google Maps',
        maxZoom: 20
      }).addTo(map);

      // Icono estilizado de camioneta/técnico
      const iconoTecnico = window.L.divIcon({
        className: 'custom-car-pin',
        html: `
          <div style="background:#0a0a0a; width:44px; height:44px; border-radius:50%; border:3px solid #dc2626; box-shadow:0 6px 16px rgba(0,0,0,0.55); display:flex; align-items:center; justify-content:center; font-size:22px;">
            🚗
          </div>
        `,
        iconSize: [44, 44],
        iconAnchor: [22, 22]
      });

      markerRef.current = window.L.marker(tecCoords, { icon: iconoTecnico })
        .addTo(map)
        .bindPopup(`<b>${data.tecnico || 'Técnico'}</b><br>Placa: ${data.placa || 'S/P'}`);

      // Si disponemos de coordenadas del domicilio del cliente
      if (data.dest_lat != null && data.dest_lon != null) {
        const destCoords = [data.dest_lat, data.dest_lon];
        const iconoCliente = window.L.divIcon({
          className: 'custom-home-pin',
          html: `
            <div style="background:#dc2626; width:42px; height:42px; border-radius:50%; border:3px solid #ffffff; box-shadow:0 6px 16px rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; font-size:20px;">
              🏠
            </div>
          `,
          iconSize: [42, 42],
          iconAnchor: [21, 21]
        });

        clientMarkerRef.current = window.L.marker(destCoords, { icon: iconoCliente })
          .addTo(map)
          .bindPopup(`<b>Tu Domicilio</b><br>${data.direccion || ''}`);

        polylineRef.current = window.L.polyline([tecCoords, destCoords], {
          color: '#dc2626',
          weight: 4,
          opacity: 0.9,
          dashArray: '8, 8'
        }).addTo(map);

        const bounds = window.L.latLngBounds([tecCoords, destCoords]);
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
      }

      mapInstanceRef.current = map;
      setTimeout(() => map.invalidateSize(), 300);
    } else {
      // 2. Si ya existe, actualizar posición del vehículo y línea
      if (markerRef.current) {
        markerRef.current.setLatLng(tecCoords);
      }
      if (polylineRef.current && data.dest_lat != null && data.dest_lon != null) {
        polylineRef.current.setLatLngs([tecCoords, [data.dest_lat, data.dest_lon]]);
      }
      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 200);
    }
  }, [activeTab, data?.lat, data?.lon, data?.dest_lat, data?.dest_lon]);

  // Al cambiar a pestaña 'mapa', forzar a Leaflet a recalcular sus dimensiones de inmediato
  useEffect(() => {
    if (activeTab === 'mapa' && mapInstanceRef.current) {
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 50);
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 250);
    }
  }, [activeTab]);

  // Cleanup del mapa al desmontar el componente
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch (e) {}
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const handleSelectTab = (tabName) => {
    userInteractedTabRef.current = true;
    setActiveTab(tabName);
  };

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.pulsingCircle}>
          <i className="fa-solid fa-satellite-dish fa-spin" style={{ fontSize: '2.5rem', color: '#ef4444' }}></i>
        </div>
        <h3 style={{ margin: '18px 0 6px 0', fontWeight: 850, color: '#ffffff', fontSize: '1.2rem' }}>Conectando con tu visita...</h3>
        <p style={{ margin: 0, fontSize: '0.88rem', color: '#a1a1aa' }}>Futurity • Portal de Atención Técnica</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.loadingContainer}>
        <div style={{ ...styles.pulsingCircle, background: 'rgba(220, 38, 38, 0.15)', borderColor: '#dc2626' }}>
          <i className="fa-solid fa-link-slash" style={{ fontSize: '2.5rem', color: '#ef4444' }}></i>
        </div>
        <h2 style={{ color: '#ef4444', margin: '18px 0 8px 0', fontSize: '1.3rem', fontWeight: 850 }}>Enlace no disponible</h2>
        <p style={{ color: '#a1a1aa', margin: 0, maxWidth: '340px', lineHeight: 1.5, fontSize: '0.9rem' }}>{error}</p>
      </div>
    );
  }

  const isEnRuta = data?.estado === 'EN_RUTA';
  const isEnProgreso = data?.estado === 'EN_PROGRESO';
  const isFinalizada = data?.estado === 'FINALIZADA';
  const isPendiente = !isEnRuta && !isEnProgreso && !isFinalizada;

  const tecnicoDisplay = data?.tecnico && data?.tecnico_apoyo 
    ? `${data.tecnico} & ${data.tecnico_apoyo}` 
    : (data?.tecnico || 'Cuadrilla Técnica Asignada');

  return (
    <div className="seguimiento-cliente-wrapper" style={styles.bodyBg}>
      {/* HEADER PRINCIPAL */}
      <header style={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
          <img src="/static/img/logo_futurity.png" alt="Futurity" style={{ width: '34px', height: '34px', borderRadius: '8px' }} onError={(e) => { e.target.style.display = 'none'; }} />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', color: '#ffffff', fontWeight: 900, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '8px' }}>
              Futurity <span style={{ fontSize: '0.7rem', background: '#dc2626', color: '#ffffff', padding: '2px 9px', borderRadius: '10px', fontWeight: 800, letterSpacing: '0.04em' }}>CLIENTE</span>
            </h1>
          </div>
        </div>
      </header>

      {/* BARRA DE NAVEGACIÓN ENTRE LAS 3 FASES */}
      <nav style={styles.tabNav}>
        {[
          {
            id: 'info',
            label: 'Visita',
            icon: 'fa-clipboard-list',
            iconActive: activeTab === 'info'
          },
          {
            id: 'mapa',
            label: 'Mapa',
            icon: 'fa-map-location-dot',
            iconActive: activeTab === 'mapa',
            liveDot: isEnRuta
          },
          {
            id: 'encuesta',
            label: 'Calificar',
            icon: 'fa-star',
            iconActive: activeTab === 'encuesta' || isFinalizada,
            readyBadge: isFinalizada && !data?.ya_respondida
          }
        ].map((tabItem) => {
          const isTabActive = activeTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => handleSelectTab(tabItem.id)}
              style={{
                ...styles.tabButton,
                position: 'relative',
                color: isTabActive ? '#ffffff' : '#a1a1aa'
              }}
            >
              <i
                className={`fa-solid ${tabItem.icon}`}
                style={{ fontSize: '0.9rem', color: tabItem.iconActive ? '#ef4444' : 'inherit' }}
              ></i>
              <span>{tabItem.label}</span>
              {tabItem.liveDot && (
                <motion.span
                  animate={{ scale: [1, 1.35, 1], opacity: [1, 0.55, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  style={styles.livePulseDot}
                  title="Técnico en ruta activa"
                />
              )}
              {tabItem.readyBadge && (
                <span style={{ fontSize: '0.62rem', background: '#dc2626', color: '#ffffff', padding: '1px 6px', borderRadius: '6px', fontWeight: 900, letterSpacing: '0.02em' }}>
                  LISTA
                </span>
              )}
              {isTabActive && (
                <AnimatedTabPill
                  layoutId="cliente-tab-indicator"
                  style={{
                    position: 'absolute',
                    left: '14%',
                    right: '14%',
                    bottom: 0,
                    height: '3px',
                    borderRadius: '3px 3px 0 0',
                    background: '#dc2626',
                    boxShadow: '0 0 10px rgba(220, 38, 38, 0.75)'
                  }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* CONTENIDO PRINCIPAL */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>

        {/* ========================================================
            PESTAÑA 1: MI VISITA (DETALLES Y CUADRILLA)
        ======================================================== */}
        <div style={{ display: activeTab === 'info' ? 'flex' : 'none', flexDirection: 'column', width: '100%' }}>
          <div style={{ padding: '20px 16px 40px 16px', maxWidth: '560px', width: '100%', margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            {/* PROGRESS STEPPER */}
            <SmoothPanel style={styles.stepperContainer}>
              <div style={styles.stepItem}>
                <div style={{ ...styles.stepCircle, background: '#dc2626', color: '#ffffff', boxShadow: '0 0 12px rgba(220, 38, 38, 0.45)' }}>
                  <i className="fa-solid fa-check"></i>
                </div>
                <span style={{ ...styles.stepLabel, color: '#ffffff' }}>Agendada</span>
              </div>
              <div style={{ ...styles.stepLine, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', borderRadius: '2px' }}>
                <motion.div
                  initial={false}
                  animate={{ width: (isEnRuta || isEnProgreso || isFinalizada) ? '100%' : '0%' }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  style={{ height: '100%', background: '#dc2626' }}
                />
              </div>
              <div style={styles.stepItem}>
                <motion.div
                  animate={isEnRuta ? { scale: [1, 1.09, 1], boxShadow: ['0 0 0 rgba(220,38,38,0)', '0 0 14px rgba(220,38,38,0.65)', '0 0 0 rgba(220,38,38,0)'] } : {}}
                  transition={isEnRuta ? { duration: 1.8, repeat: Infinity } : undefined}
                  style={{ ...styles.stepCircle, background: (isEnRuta || isEnProgreso || isFinalizada) ? '#dc2626' : isPendiente ? 'rgba(220, 38, 38, 0.22)' : 'rgba(255,255,255,0.1)', color: (isEnRuta || isEnProgreso || isFinalizada) ? '#ffffff' : '#ef4444', border: isPendiente ? '1px solid #dc2626' : 'none' }}
                >
                  {isEnRuta ? <i className="fa-solid fa-car-side"></i> : (isEnProgreso || isFinalizada) ? <i className="fa-solid fa-check"></i> : '2'}
                </motion.div>
                <span style={{ ...styles.stepLabel, color: isEnRuta ? '#ffffff' : 'inherit', fontWeight: isEnRuta ? 800 : 600 }}>En Camino</span>
              </div>
              <div style={{ ...styles.stepLine, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', borderRadius: '2px' }}>
                <motion.div
                  initial={false}
                  animate={{ width: (isEnProgreso || isFinalizada) ? '100%' : '0%' }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  style={{ height: '100%', background: '#dc2626' }}
                />
              </div>
              <div style={styles.stepItem}>
                <motion.div
                  animate={isEnProgreso ? { scale: [1, 1.09, 1], boxShadow: ['0 0 0 rgba(220,38,38,0)', '0 0 14px rgba(220,38,38,0.65)', '0 0 0 rgba(220,38,38,0)'] } : {}}
                  transition={isEnProgreso ? { duration: 1.8, repeat: Infinity } : undefined}
                  style={{ ...styles.stepCircle, background: (isEnProgreso || isFinalizada) ? '#dc2626' : 'rgba(255,255,255,0.08)', color: (isEnProgreso || isFinalizada) ? '#ffffff' : '#a1a1aa' }}
                >
                  {isFinalizada ? <i className="fa-solid fa-check"></i> : isEnProgreso ? <i className="fa-solid fa-wrench"></i> : '3'}
                </motion.div>
                <span style={{ ...styles.stepLabel, color: isEnProgreso ? '#ffffff' : 'inherit', fontWeight: isEnProgreso ? 800 : 600 }}>En Sitio</span>
              </div>
              <div style={{ ...styles.stepLine, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', borderRadius: '2px' }}>
                <motion.div
                  initial={false}
                  animate={{ width: isFinalizada ? '100%' : '0%' }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  style={{ height: '100%', background: '#dc2626' }}
                />
              </div>
              <div style={styles.stepItem}>
                <div style={{ ...styles.stepCircle, background: isFinalizada ? '#ffffff' : 'rgba(255,255,255,0.08)', color: isFinalizada ? '#0a0a0a' : '#a1a1aa', boxShadow: isFinalizada ? '0 0 14px rgba(255,255,255,0.45)' : 'none' }}>
                  <i className="fa-solid fa-star"></i>
                </div>
                <span style={{ ...styles.stepLabel, color: isFinalizada ? '#ffffff' : 'inherit', fontWeight: isFinalizada ? 800 : 600 }}>Concluida</span>
              </div>
            </SmoothPanel>

            {/* BANNER ESTADO */}
            <SmoothPanel
              delay={0.05}
              style={{
                background: 'linear-gradient(135deg, rgba(220, 38, 38, 0.22) 0%, rgba(17, 17, 17, 0.95) 100%)',
                border: '1px solid #dc2626',
                borderRadius: '16px',
                padding: '16px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}
            >
              <div>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#fca5a5', display: 'block' }}>
                  Estado de tu atención
                </span>
                <strong style={{ fontSize: '1.05rem', color: '#ffffff', fontWeight: 900 }}>
                  {isFinalizada ? '✅ Visita Concluida con Éxito' :
                   isEnProgreso ? '🛠️ Técnico en tu Domicilio' :
                   isEnRuta ? '🚗 Personal Técnico en Camino' :
                   '📅 Visita Programada'}
                </strong>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => handleSelectTab(isFinalizada ? 'encuesta' : 'mapa')}
                style={{
                  padding: '9px 14px',
                  borderRadius: '10px',
                  background: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 900,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(220, 38, 38, 0.35)'
                }}
              >
                {isFinalizada ? 'Calificar' : 'Ver Mapa'} <i className="fa-solid fa-arrow-right"></i>
              </motion.button>
            </SmoothPanel>

            {/* TARJETA DATOS DE LA CITA */}
            <SmoothPanel delay={0.1} style={styles.card}>
              <h3 style={styles.cardTitle}>
                <i className="fa-solid fa-calendar-check" style={{ color: '#ef4444' }}></i> Detalles de tu Cita
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginTop: '12px' }}>
                <div style={{ gridColumn: 'span 2', background: '#0b0b0d', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)' }}>
                  <small style={{ fontSize: '0.7rem', color: '#a1a1aa', fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Cliente & Contrato</small>
                  <strong style={{ fontSize: '1.05rem', color: '#ffffff', fontWeight: 850 }}>{data.cliente}</strong>
                  <span style={{ display: 'block', fontSize: '0.8rem', color: '#f87171', fontWeight: 700, marginTop: '2px' }}>
                    Contrato #{data.contrato} • Ref: #VT-{data.id_visita}
                  </span>
                </div>

                <div style={styles.gridItem}>
                  <small style={styles.gridLabel}>📅 Fecha Programada</small>
                  <strong style={{ ...styles.gridValue, color: '#ffffff' }}>{data.fecha_programada || 'Hoy'}</strong>
                </div>

                <div style={styles.gridItem}>
                  <small style={styles.gridLabel}>⏰ Horario Estimado</small>
                  <strong style={{ ...styles.gridValue, color: '#fca5a5' }}>{data.preferencia_horaria || 'En el día'}</strong>
                </div>

                <div style={{ gridColumn: 'span 2', ...styles.gridItem }}>
                  <small style={styles.gridLabel}>📍 Dirección / Ubicación</small>
                  <strong style={{ ...styles.gridValue, color: '#ffffff', lineHeight: 1.4 }}>
                    {data.direccion} {data.sector ? `(${data.sector})` : ''}
                  </strong>
                </div>

                <div style={{ gridColumn: 'span 2', ...styles.gridItem }}>
                  <small style={styles.gridLabel}>🛠️ Motivo de la Visita</small>
                  <strong style={{ ...styles.gridValue, color: '#f87171' }}>
                    {data.es_instalacion === 1 ? `🔌 Instalación: ${data.servicio}` : `🛠️ Soporte: ${data.problema || data.servicio}`}
                  </strong>
                </div>
              </div>
            </SmoothPanel>

            {/* TARJETA PERSONAL TÉCNICO Y VEHÍCULO */}
            <SmoothPanel delay={0.15} style={styles.card}>
              <h3 style={styles.cardTitle}>
                <i className="fa-solid fa-id-card" style={{ color: '#ef4444' }}></i> Cuadrilla Técnica Asignada
              </h3>

              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '14px' }}>
                <div style={{ position: 'relative', width: '64px', height: '64px', flexShrink: 0 }}>
                  <img
                    src={data?.tecnico_foto || '/static/uploads/default_avatar.png'}
                    alt="Técnico Principal"
                    onClick={() => setModalFoto({ src: data?.tecnico_foto, title: 'Personal Técnico Asignado', round: true })}
                    style={{ width: '64px', height: '64px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #dc2626', cursor: 'pointer' }}
                  />
                  {data?.tecnico_apoyo_foto && (
                    <img
                      src={data.tecnico_apoyo_foto}
                      alt="Técnico Apoyo"
                      onClick={() => setModalFoto({ src: data.tecnico_apoyo_foto, title: 'Técnico de Apoyo', round: true })}
                      style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #ffffff', position: 'absolute', bottom: '-4px', right: '-8px', cursor: 'pointer' }}
                    />
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: '1rem', color: '#ffffff', fontWeight: 850, display: 'block', wordBreak: 'break-word' }}>
                    {tecnicoDisplay}
                  </strong>
                  <span style={{ fontSize: '0.8rem', color: '#a1a1aa', display: 'block', marginTop: '2px' }}>
                    Vehículo Autorizado: <strong style={{ color: '#f87171' }}>{data.placa || 'S/P'}</strong>
                  </span>
                </div>

                {data?.vehiculo_foto && (
                  <img
                    src={data.vehiculo_foto}
                    alt="Vehículo"
                    onClick={() => setModalFoto({ src: data.vehiculo_foto, title: `Unidad de Soporte - Placa ${data.placa || 'S/P'}`, round: false })}
                    style={{ width: '74px', height: '50px', borderRadius: '8px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)', cursor: 'pointer', flexShrink: 0 }}
                  />
                )}
              </div>

              <div style={{ marginTop: '16px', background: 'rgba(220, 38, 38, 0.08)', border: '1px solid rgba(220, 38, 38, 0.3)', borderRadius: '12px', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <i className="fa-solid fa-shield-halved" style={{ fontSize: '1.2rem', color: '#ef4444' }}></i>
                <p style={{ margin: 0, fontSize: '0.78rem', color: '#e4e4e7', lineHeight: 1.4 }}>
                  Por tu seguridad, todo nuestro personal viste uniforme oficial de Futurity y porta credencial de identificación corporativa.
                </p>
              </div>
            </SmoothPanel>

          </div>
        </div>

        {/* ========================================================
            PESTAÑA 2: MAPA EN VIVO / RASTREO
        ======================================================== */}
        <div style={{ display: activeTab === 'mapa' ? 'flex' : 'none', flex: 1, flexDirection: 'column', position: 'relative' }}>
            
            {/* ESCENARIO A: Aún no está en camino (PENDIENTE) */}
            {isPendiente && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center', background: '#09090b' }}>
                <div style={styles.radarContainer}>
                  <motion.div
                    animate={{ scale: [0.95, 1.38], opacity: [0.65, 0] }}
                    transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut' }}
                    style={styles.radarPulse}
                  />
                  <motion.div
                    animate={{ scale: [0.95, 1.38], opacity: [0.55, 0] }}
                    transition={{ duration: 1.9, delay: 0.95, repeat: Infinity, ease: 'easeOut' }}
                    style={styles.radarPulse}
                  />
                  <motion.i
                    animate={{ y: [0, -3, 0] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="fa-solid fa-car-side"
                    style={{ fontSize: '2.8rem', color: '#ef4444', position: 'relative', zIndex: 2 }}
                  />
                </div>

                <h3 style={{ margin: '24px 0 8px 0', fontSize: '1.3rem', fontWeight: 900, color: '#ffffff' }}>
                  Tu cuadrilla técnica está en preparación
                </h3>
                <p style={{ margin: 0, maxWidth: '420px', fontSize: '0.92rem', color: '#a1a1aa', lineHeight: 1.6 }}>
                  Nuestro personal se encuentra alistando herramientas o finalizando una visita previa en tu zona. En cuanto inicien su recorrido hacia tu domicilio, este mapa se activará automáticamente con su ubicación en tiempo real 🚗💨
                </p>

                {/* Resumen flotante de la cita */}
                <div style={{ marginTop: '28px', background: '#141414', border: '1px solid rgba(220, 38, 38, 0.45)', borderRadius: '16px', padding: '16px 20px', maxWidth: '380px', width: '100%', boxSizing: 'border-box', textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.72rem', color: '#a1a1aa', fontWeight: 800, textTransform: 'uppercase' }}>Horario Programado</span>
                    <span style={{ fontSize: '0.85rem', color: '#f87171', fontWeight: 800 }}>⏰ {data.preferencia_horaria || 'En el día'}</span>
                  </div>
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '8px' }}>
                    <small style={{ fontSize: '0.72rem', color: '#a1a1aa', fontWeight: 800, textTransform: 'uppercase', display: 'block' }}>Destino de la atención</small>
                    <span style={{ fontSize: '0.86rem', color: '#ffffff', fontWeight: 700 }}>{data.direccion}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectTab('info')}
                  style={{ marginTop: '20px', background: 'transparent', border: '1px solid rgba(255,255,255,0.25)', color: '#ffffff', padding: '8px 18px', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  <i className="fa-solid fa-arrow-left" style={{ marginRight: '6px' }}></i> Volver a Detalles
                </button>
              </div>
            )}

            {/* ESCENARIO B: En camino (EN_RUTA) */}
            {isEnRuta && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative' }}>
                <div ref={mapRef} id="map-seguimiento" style={{ flex: 1, minHeight: '55vh', width: '100%' }} />

                {/* Floating bottom card with technician info */}
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  style={styles.floatingMapCard}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 900, background: '#dc2626', color: '#ffffff', padding: '3px 10px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <motion.span
                        animate={{ opacity: [1, 0.3, 1] }}
                        transition={{ duration: 1.2, repeat: Infinity }}
                        style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', display: 'inline-block' }}
                      /> EN CAMINO A TU DOMICILIO
                    </span>
                    <span style={{ fontSize: '0.78rem', color: '#a1a1aa', fontWeight: 700 }}>
                      Placa: <strong style={{ color: '#f87171' }}>{data.placa || 'S/P'}</strong>
                    </span>
                  </div>
                  <strong style={{ fontSize: '1.05rem', color: '#ffffff', fontWeight: 850, display: 'block' }}>
                    {tecnicoDisplay}
                  </strong>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#a1a1aa' }}>
                    El mapa se actualiza automáticamente cada 5 segundos siguiendo la ubicación GPS del vehículo.
                  </p>
                </motion.div>
              </div>
            )}

            {/* ESCENARIO C: Llegó al domicilio (EN_PROGRESO) */}
            {isEnProgreso && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center', background: 'linear-gradient(180deg, #18181b 0%, #09090b 100%)' }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'rgba(220, 38, 38, 0.2)', border: '2px solid #dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.5rem', marginBottom: '18px' }}>
                  📍
                </div>
                <h2 style={{ fontSize: '1.8rem', fontWeight: 900, color: '#ffffff', margin: '0 0 8px 0' }}>¡Hemos llegado!</h2>
                <p style={{ fontSize: '1.05rem', color: '#d4d4d8', maxWidth: '380px', lineHeight: 1.5, margin: 0 }}>
                  El personal técnico ya se encuentra en tu domicilio realizando los trabajos de atención técnica.
                </p>
                <div style={{ marginTop: '24px', background: '#141414', border: '1px solid #dc2626', borderRadius: '12px', padding: '12px 18px' }}>
                  <span style={{ fontSize: '0.82rem', color: '#ffffff', fontWeight: 700 }}>
                    Técnico a cargo: <strong style={{ color: '#f87171' }}>{tecnicoDisplay}</strong>
                  </span>
                </div>
              </div>
            )}

            {/* ESCENARIO D: Visita ya finalizada */}
            {isFinalizada && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center', background: '#09090b' }}>
                <div style={{ width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(220, 38, 38, 0.16)', border: '2px solid #dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', color: '#ef4444', marginBottom: '16px' }}>
                  <i className="fa-solid fa-flag-checkered"></i>
                </div>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '1.3rem', fontWeight: 900, color: '#ffffff' }}>Atención Técnica Concluida</h3>
                <p style={{ margin: '0 0 20px 0', fontSize: '0.9rem', color: '#a1a1aa', maxWidth: '360px' }}>
                  El recorrido ha finalizado. Por favor ayúdanos respondiendo la breve encuesta de satisfacción.
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectTab('encuesta')}
                  style={{ padding: '12px 24px', borderRadius: '12px', background: '#dc2626', color: '#ffffff', border: 'none', fontWeight: 900, fontSize: '0.9rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 6px 18px rgba(220, 38, 38, 0.35)' }}
                >
                  <i className="fa-solid fa-star"></i> Ir a Calificar el Servicio
                </button>
              </div>
            )}

          </div>

        {/* ========================================================
            PESTAÑA 3: ENCUESTA DE CALIFICACIÓN ARCOTEL
        ======================================================== */}
        <div style={{ display: activeTab === 'encuesta' ? 'flex' : 'none', flex: 1, flexDirection: 'column' }}>
          {isFinalizada ? (
            <EncuestaCliente token={token} embedded={true} />
          ) : (
            <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center', background: '#09090b' }}>
              <div style={{ width: '76px', height: '76px', borderRadius: '50%', background: 'rgba(220, 38, 38, 0.14)', border: '2px solid #dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.2rem', color: '#ef4444', marginBottom: '18px' }}>
                <i className="fa-solid fa-star-half-stroke"></i>
              </div>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.3rem', fontWeight: 900, color: '#ffffff' }}>Encuesta de Satisfacción</h3>
              <p style={{ margin: 0, maxWidth: '400px', fontSize: '0.92rem', color: '#a1a1aa', lineHeight: 1.5 }}>
                La encuesta oficial de calidad estará habilitada en este mismo enlace tan pronto como el equipo técnico concluya la visita en tu domicilio.
              </p>
              <span style={{ marginTop: '20px', fontSize: '0.78rem', color: '#ffffff', fontWeight: 700, background: 'rgba(220, 38, 38, 0.14)', padding: '6px 14px', borderRadius: '20px', border: '1px solid rgba(220, 38, 38, 0.45)' }}>
                ⏳ Estado actual: {isEnRuta ? 'Técnico en camino' : isEnProgreso ? 'Técnico en domicilio' : 'Visita agendada'}
              </span>
              <button
                type="button"
                onClick={() => handleSelectTab('info')}
                style={{ marginTop: '24px', background: 'transparent', border: '1px solid rgba(255,255,255,0.25)', color: '#ffffff', padding: '8px 18px', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
              >
                <i className="fa-solid fa-arrow-left" style={{ marginRight: '6px' }}></i> Volver a Detalles
              </button>
            </div>
          )}
        </div>

      </main>

      {/* MODAL DE FOTO AMPLIADA */}
      <AnimatePresence>
        {modalFoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setModalFoto(null)}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: '100vw',
              height: '100vh',
              background: 'rgba(0,0,0,0.88)',
              zIndex: 999999,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              flexDirection: 'column',
              padding: '20px',
              boxSizing: 'border-box',
              cursor: 'pointer'
            }}
          >
            <span style={{ color: 'white', fontSize: '2.2rem', position: 'absolute', top: '15px', right: '25px' }}>&times;</span>
            <motion.img
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ duration: 0.2 }}
              src={modalFoto.src}
              alt="Foto Ampliada"
              style={{
                borderRadius: modalFoto.round ? '50%' : '14px',
                width: modalFoto.round ? '240px' : 'auto',
                height: modalFoto.round ? '240px' : 'auto',
                maxWidth: '90%',
                maxHeight: '60vh',
                objectFit: 'cover',
                boxShadow: '0 10px 30px rgba(0,0,0,0.6)',
                border: '2px solid rgba(255,255,255,0.2)'
              }}
            />
            <p style={{ color: 'white', marginTop: '18px', fontWeight: 800, fontSize: '1.05rem', textAlign: 'center' }}>{modalFoto.title}</p>
            <p style={{ color: '#94a3b8', fontSize: '0.78rem', margin: '4px 0 0 0' }}>Toca en cualquier parte para cerrar</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const styles = {
  bodyBg: {
    fontFamily: "'Outfit', system-ui, sans-serif",
    backgroundColor: '#09090b',
    color: '#ffffff',
    width: '100%',
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column'
  },
  loadingContainer: {
    backgroundColor: '#09090b',
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    textAlign: 'center'
  },
  pulsingCircle: {
    width: '80px',
    height: '80px',
    borderRadius: '50%',
    background: 'rgba(220, 38, 38, 0.16)',
    border: '2px solid #dc2626',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  header: {
    background: '#050505',
    backdropFilter: 'blur(16px)',
    borderBottom: '2px solid #dc2626',
    padding: '14px 20px',
    textAlign: 'center'
  },
  tabNav: {
    display: 'flex',
    background: '#111111',
    borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
    position: 'sticky',
    top: 0,
    zIndex: 100,
    width: '100%',
    boxSizing: 'border-box'
  },
  tabButton: {
    flex: 1,
    padding: '12px 4px',
    background: 'transparent',
    border: 'none',
    fontSize: '0.8rem',
    fontWeight: 800,
    cursor: 'pointer',
    textAlign: 'center',
    transition: 'all 0.15s ease',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
    minWidth: 0
  },
  livePulseDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: '#ef4444',
    display: 'inline-block',
    marginLeft: '6px',
    boxShadow: '0 0 8px #ef4444'
  },
  stepperContainer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 12px',
    background: '#141414',
    borderRadius: '16px',
    border: '1px solid rgba(255, 255, 255, 0.12)'
  },
  stepItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px'
  },
  stepCircle: {
    width: '28px',
    height: '28px',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.72rem',
    fontWeight: 850
  },
  stepLabel: {
    fontSize: '0.68rem',
    color: '#a1a1aa',
    fontWeight: 700
  },
  stepLine: {
    flex: 1,
    height: '2px',
    margin: '0 4px',
    marginBottom: '16px'
  },
  card: {
    background: '#141414',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '16px',
    padding: '18px',
    boxShadow: '0 4px 20px rgba(0,0,0,0.45)'
  },
  cardTitle: {
    margin: 0,
    fontSize: '0.92rem',
    fontWeight: 850,
    color: '#ffffff',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em'
  },
  gridItem: {
    background: '#0b0b0d',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '1px solid rgba(255,255,255,0.08)'
  },
  gridLabel: {
    fontSize: '0.68rem',
    color: '#a1a1aa',
    fontWeight: 800,
    textTransform: 'uppercase',
    display: 'block',
    marginBottom: '3px'
  },
  gridValue: {
    fontSize: '0.88rem',
    fontWeight: 800
  },
  radarContainer: {
    position: 'relative',
    width: '100px',
    height: '100px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  radarPulse: {
    position: 'absolute',
    width: '100px',
    height: '100px',
    borderRadius: '50%',
    background: 'rgba(220, 38, 38, 0.15)',
    border: '2px solid rgba(239, 68, 68, 0.45)'
  },
  floatingMapCard: {
    position: 'absolute',
    bottom: '20px',
    left: '16px',
    right: '16px',
    background: 'rgba(10, 10, 12, 0.96)',
    backdropFilter: 'blur(20px)',
    border: '1px solid rgba(220, 38, 38, 0.55)',
    borderRadius: '18px',
    padding: '16px 20px',
    boxShadow: '0 8px 32px rgba(0,0,0,0.75)',
    zIndex: 1000
  }
};
