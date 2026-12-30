import { useState, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import AtencionesTab from './components/AtencionesTab';
import MetricasTab from './components/MetricasTab';
import VisitasTab from './components/VisitasTab';
import RegistroVisitasTab from './components/RegistroVisitasTab';
import BuscadorClienteTab from './components/BuscadorClienteTab';
import UsuariosTab from './components/UsuariosTab';
import MapaTecnicosTab from './components/MapaTecnicosTab';
import MapaTrackerTab from './components/MapaTrackerTab';
import ControlCalidadTab from './components/ControlCalidadTab';
import AuditoriaAtcTab from './components/AuditoriaAtcTab';
import ReportesTab from './components/ReportesTab';
import PublicoCuadroMando from './components/PublicoCuadroMando';
import InventarioTab from './components/InventarioTab';
import AsignacionBusetasTab from './components/AsignacionBusetasTab';
import TecnicoPanel from './components/TecnicoPanel';
import EncuestaCliente from './components/EncuestaCliente';
import DescargarApp from './components/DescargarApp';
import FirmaRemota from './components/FirmaRemota';
import SeguimientoCliente from './components/SeguimientoCliente';
import ToastContainer from './components/ToastContainer';
import { hasTabPermission, getFirstAllowedTab } from './utils/permissions';

function App() {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [initialized, setInitialized] = useState(false);

  // Parse URL search parameters on app initialization
  const searchParams = new URLSearchParams(window.location.search);
  const pathname = window.location.pathname;

  let initialTabFromUrl = searchParams.get('tab');
  const initialSubTabFromUrl = searchParams.get('subtab');
  let initialFechaFromUrl = searchParams.get('fecha');
  let publicTokenFromUrl = searchParams.get('token');

  // Check if public report link is accessed via URL path
  if (pathname.includes('/publico/cuadro_mando/')) {
    const parts = pathname.split('/publico/cuadro_mando/')[1].split('/');
    if (parts.length >= 2) {
      initialTabFromUrl = 'publico-cuadro-mando';
      initialFechaFromUrl = parts[0];
      publicTokenFromUrl = parts[1];
    }
  }

  // Check if client survey is accessed via URL path
  if (pathname.startsWith('/encuesta/')) {
    const parts = pathname.split('/encuesta/');
    if (parts.length >= 2) {
      initialTabFromUrl = 'encuesta-cliente';
      publicTokenFromUrl = parts[1];
    }
  }

  // Check if descargar app page is accessed
  if (pathname.startsWith('/descargar')) {
    initialTabFromUrl = 'descargar-app';
  }

  // Check if firma remota is accessed via URL path
  if (pathname.startsWith('/firma-remota/') || pathname.startsWith('/firmar/')) {
    const parts = pathname.split('/');
    if (parts.length >= 2) {
      initialTabFromUrl = 'firma-remota';
      publicTokenFromUrl = parts[parts.length - 1];
    }
  }

  // Check if seguimiento / rastreo is accessed via URL path
  if (pathname.startsWith('/seguimiento/') || pathname.startsWith('/rastreo/')) {
    const parts = pathname.split('/');
    if (parts.length >= 2) {
      initialTabFromUrl = 'seguimiento-cliente';
      publicTokenFromUrl = parts[parts.length - 1];
    }
  }

  // Check if technician panel is accessed via URL path
  let initialTecnicoNombre = '';
  if (pathname.startsWith('/tecnico/')) {
    const parts = pathname.split('/tecnico/');
    if (parts.length >= 2) {
      initialTabFromUrl = 'tecnico-panel';
      initialTecnicoNombre = decodeURIComponent(parts[1]).replace(/_/g, ' ');
    }
  }

  // Navigation states matching Flask session variables
  const [activeTab, setActiveTab] = useState(initialTabFromUrl || 'visitas');
  const [activeArea, setActiveArea] = useState('SOPORTE');
  const [tecnicoNombre, setTecnicoNombre] = useState(initialTecnicoNombre);
  const [initialVisitData, setInitialVisitData] = useState(null);

  useEffect(() => {
    let savedToken = localStorage.getItem('token') || localStorage.getItem('session_token');
    let savedUserStr = localStorage.getItem('user');
    let parsedUser = null;

    if (savedToken && savedUserStr) {
      try {
        parsedUser = JSON.parse(savedUserStr);
      } catch (e) { }
    }

    if (savedToken && !parsedUser) {
      const legacyName = localStorage.getItem('user_name');
      const legacyRole = localStorage.getItem('user_role');
      if (legacyName || legacyRole) {
        parsedUser = {
          nombre: legacyName || 'Usuario',
          rol: legacyRole || 'ADMIN',
          user_role: legacyRole || 'ADMIN'
        };
      }
    }

    if (savedToken) {
      setToken(savedToken);
      if (parsedUser) {
        setUser(parsedUser);
        if (parsedUser.rol === 'CALIDAD' || parsedUser.role === 'CALIDAD') {
          setActiveArea('INSTALACIONES');
        }
        if (!initialTabFromUrl && (parsedUser.rol === 'SUPERVISOR_ATC' || parsedUser.role === 'SUPERVISOR_ATC')) {
          setActiveTab('auditoria-atc');
        }
      }
      // Refrescar permisos vivos desde backend sin requerir re-login
      fetch('/api/me/permisos', {
        headers: { 'Authorization': `Bearer ${savedToken}` }
      })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data?.status === 'success' && data.usuario) {
            setUser(prev => {
              const merged = { ...(prev || {}), ...data.usuario, user_role: data.usuario.rol, role: data.usuario.rol };
              try { localStorage.setItem('user', JSON.stringify(merged)); } catch (_) {}
              return merged;
            });
          }
        })
        .catch(() => {});
    } else {
      setToken(null);
      setUser(null);
    }

    setInitialized(true);
  }, []);

  // Sincronizar el estado activeTab con la URL del navegador
  useEffect(() => {
    if (!initialized) return;

    const params = new URLSearchParams(window.location.search);

    if (activeTab === 'visitas') {
      // Limpiar parámetros para la pestaña visitas (que es la principal/defecto)
      params.delete('tab');
      params.delete('subtab');
      params.delete('fecha');
    } else {
      params.set('tab', activeTab);
      // Solo mantener subtab y fecha si estamos en la pestaña de reportes
      if (activeTab !== 'reportes') {
        params.delete('subtab');
        params.delete('fecha');
      }
    }

    const newSearch = params.toString();
    const newPath = newSearch ? `?${newSearch}` : window.location.pathname;
    window.history.replaceState(null, '', newPath);
  }, [activeTab, initialized]);

  // Redirigir automáticamente si la pestaña activa no está permitida para este usuario
  useEffect(() => {
    if (!initialized || !token || !user) return;
    const roleUp = String(user.rol || user.role || user.user_role || '').toUpperCase();
    const publicTabs = ['publico-cuadro-mando', 'encuesta-cliente', 'descargar-app', 'firma-remota', 'seguimiento-cliente', 'tecnico-panel'];
    if (roleUp === 'TECNICO' || publicTabs.includes(activeTab)) return;
    if (!hasTabPermission(user, activeTab)) {
      const nextTab = getFirstAllowedTab(user);
      if (nextTab && nextTab !== activeTab) {
        setActiveTab(nextTab);
      }
    }
  }, [initialized, token, user, activeTab]);

  const handleLoginSuccess = (newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
    if (newUser?.rol === 'CALIDAD' || newUser?.role === 'CALIDAD') {
      setActiveArea('INSTALACIONES');
    }
    if (!initialTabFromUrl && (newUser?.rol === 'SUPERVISOR_ATC' || newUser?.role === 'SUPERVISOR_ATC')) {
      setActiveTab('auditoria-atc');
    }
  };

  const handleLogout = async () => {
    try {
      if (token) {
        await fetch('/api/tecnico/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ tecnico: user?.nombre || user?.username })
        });
      }
    } catch (e) {
      console.warn("Error notificando logout:", e);
    }
    localStorage.clear();
    sessionStorage.clear();
    if (window.AndroidBridge) {
      try {
        window.AndroidBridge.stopTracking();
      } catch (e) {
        console.error("Error stopping tracking:", e);
      }
    }
    window.location.href = '/';
  };

  const handleSwitchToTecnico = (nombre) => {
    if (nombre) {
      setTecnicoNombre(nombre);
    }
    setActiveTab('tecnico-panel');
  };

  const handleSwitchToAdmin = () => {
    setActiveTab('visitas');
  };

  const renderRootView = () => {
    if (!initialized) {
      return (
        <div style={styles.loading}>
          <div>Cargando sesión...</div>
        </div>
      );
    }

    // Handle Public Report without demanding login
    if (activeTab === 'publico-cuadro-mando') {
      return <PublicoCuadroMando fecha={initialFechaFromUrl} token={publicTokenFromUrl} />;
    }

    // Handle Client Satisfaction Survey without demanding login
    if (activeTab === 'encuesta-cliente') {
      return <EncuestaCliente token={publicTokenFromUrl} />;
    }

    // Handle Descargar App Landing without demanding login
    if (activeTab === 'descargar-app') {
      return <DescargarApp />;
    }

    // Handle Client Signature without demanding login
    if (activeTab === 'firma-remota') {
      return <FirmaRemota token={publicTokenFromUrl} />;
    }

    // Handle Client Live Tracking without demanding login
    if (activeTab === 'seguimiento-cliente') {
      return <SeguimientoCliente token={publicTokenFromUrl} />;
    }

    // Handle Technician Panel directly without demanding admin login
    if (activeTab === 'tecnico-panel' && token && user) {
      return (
        <div className="tecnico-panel-wrapper">
          <TecnicoPanel token={token} user={user} tecnicoNombreParam={tecnicoNombre} onLogout={handleLogout} />
        </div>
      );
    }

    return null;
  };

  const rootOverride = renderRootView();
  if (rootOverride) {
    return <MotionConfig reducedMotion="user">{rootOverride}</MotionConfig>;
  }

  const handleNavigateToRegistroVisitas = (data) => {
    setInitialVisitData(data);
    setActiveTab('registro');
  };

  // Render content depending on activeTab
  const renderTabContent = () => {
    if (user && !['registro-atencion'].includes(activeTab) && !hasTabPermission(user, activeTab)) {
      const fallbackTab = getFirstAllowedTab(user);
      if (fallbackTab && fallbackTab !== activeTab) {
        return null;
      }
    }
    if (activeTab === 'registro-atencion' || activeTab === 'buscar-cliente') {
      return (
        <BuscadorClienteTab
          token={token}
          user={user}
          onNavigateToRegistroVisitas={handleNavigateToRegistroVisitas}
        />
      );
    }
    if (activeTab === 'mapa-tecnicos') {
      return <MapaTecnicosTab token={token} activeArea={activeArea} />;
    }
    if (activeTab === 'tracker-pmt') {
      return <MapaTrackerTab token={token} />;
    }
    if (activeTab === 'registro') {
      return (
        <RegistroVisitasTab
          token={token}
          user={user}
          activeArea={activeArea}
          initialVisitData={initialVisitData}
          onClearInitialData={() => setInitialVisitData(null)}
        />
      );
    }
    if (activeTab === 'visitas') {
      return <VisitasTab token={token} user={user} activeAreaProp={activeArea} />;
    }
    if (activeTab === 'metricas') {
      return <MetricasTab token={token} user={user} />;
    }
    if (activeTab === 'reportes') {
      return <ReportesTab token={token} user={user} initialSubTab={initialSubTabFromUrl} initialFecha={initialFechaFromUrl} />;
    }
    if (activeTab === 'control-calidad') {
      return <ControlCalidadTab token={token} />;
    }
    if (activeTab === 'auditoria-atc') {
      return <AuditoriaAtcTab token={token} user={user} />;
    }
    if (activeTab === 'usuarios') {
      return <UsuariosTab token={token} user={user} />;
    }
    if (activeTab === 'inventario') {
      return <InventarioTab token={token} user={user} />;
    }
    if (activeTab === 'asignacion-busetas') {
      return <AsignacionBusetasTab token={token} />;
    }

    // Placeholder for tabs that are not migrated yet
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: 'var(--sidebar-text)', flexGrow: 1 }}>
        <i className="fa-solid fa-screwdriver-wrench" style={{ fontSize: '3rem', marginBottom: '20px', display: 'block', color: 'var(--primary)' }}></i>
        <h2>Pestaña en Migración</h2>
        <p style={{ marginTop: '10px' }}>
          La pestaña <strong>"{activeTab.toUpperCase()}"</strong> está siendo migrada a React.
          Pronto estará disponible con la nueva interfaz de usuario.
        </p>
      </div>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <ToastContainer />
      {token && user && ((user.rol === 'TECNICO' || user.role === 'TECNICO' || user.user_role === 'TECNICO') || activeTab === 'tecnico-panel') ? (
        <div className="tecnico-panel-wrapper">
          <TecnicoPanel
            token={token}
            user={user}
            tecnicoNombreParam={tecnicoNombre}
            onLogout={handleLogout}
            onSwitchToAdmin={handleSwitchToAdmin}
            canSwitchToAdmin={Boolean(user && ((user.rol || user.role || '').toUpperCase().includes('ADMIN') || (user.rol || user.role || '').toUpperCase().includes('SUPERVISOR')))}
          />
        </div>
      ) : token && user ? (
        <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden' }}>
          {/* Barra Lateral (Sidebar) */}
          <Sidebar
            user={user}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            activeArea={activeArea}
            onAreaChange={setActiveArea}
            onLogout={handleLogout}
            onSwitchToTecnico={handleSwitchToTecnico}
          />

          {/* Contenido Principal (Main Area) */}
          <main className="main-content" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, height: '100%', overflow: 'hidden', background: 'var(--bg-color)' }}>
            {renderTabContent()}
          </main>
        </div>
      ) : (
        <Login onLoginSuccess={handleLoginSuccess} />
      )}
    </MotionConfig>
  );
}

const styles = {
  loading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    background: '#0f172a',
    color: '#94a3b8',
    fontFamily: 'system-ui, sans-serif',
    fontSize: '18px',
  },
};

export default App;
