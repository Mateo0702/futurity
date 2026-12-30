import React, { useState, useEffect } from 'react';
import {
  PERMISOS_CATALOGO_FALLBACK,
  ROLE_DEFAULT_PERMISSIONS_FALLBACK,
  hasActionPermission
} from '../utils/permissions';

function UsuariosTab({ token, user }) {
  const canManageAccounts = hasActionPermission(user, 'usuarios.gestionar_cuentas');
  const canManageTecnicos = hasActionPermission(user, 'usuarios.gestionar_tecnicos');
  const canManageRecordatorios = hasActionPermission(user, 'usuarios.recordatorios');
  const isAdmin = canManageAccounts;

  // Sub-tabs: 'usuarios', 'tecnicos', 'recordatorios'
  const [subTab, setSubTab] = useState(
    canManageAccounts ? 'usuarios' : canManageTecnicos ? 'tecnicos' : 'recordatorios'
  );
  const [catalogoPermisos, setCatalogoPermisos] = useState(PERMISOS_CATALOGO_FALLBACK);
  const [plantillasRoles, setPlantillasRoles] = useState(ROLE_DEFAULT_PERMISSIONS_FALLBACK);

  // Lists Data
  const [usuarios, setUsuarios] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [recordatorios, setRecordatorios] = useState([]);
  const [listaVehiculos, setListaVehiculos] = useState([]);

  // Search Filters
  const [searchUser, setSearchUser] = useState('');
  const [searchTecnico, setSearchTecnico] = useState('');
  const [searchRecordatorio, setSearchRecordatorio] = useState('');

  // UI Loaders
  const [loading, setLoading] = useState(true);

  const getRoleTemplate = (rolName) => {
    const r = String(rolName || 'ASESOR').toUpperCase();
    const tpl = plantillasRoles[r] || { tabs: [], acciones: [] };
    return {
      tabs: [...(tpl.tabs || [])],
      acciones: [...(tpl.acciones || [])]
    };
  };

  // Modals state
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null); // null = create, obj = edit
  const [userForm, setUserForm] = useState({
    nombre: '',
    email: '',
    password: '',
    rol: 'ASESOR',
    activo: 1,
    area_trabajo: 'SOPORTE',
    permisos: {
      personalizado: false,
      ...ROLE_DEFAULT_PERMISSIONS_FALLBACK.ASESOR
    }
  });

  const [showPassModal, setShowPassModal] = useState(false);
  const [passUser, setPassUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const [showTecnicoModal, setShowTecnicoModal] = useState(false);
  const [editingTecnico, setEditingTecnico] = useState(null);
  const [tecnicoForm, setTecnicoForm] = useState({ nombre: '', placa_vehiculo: '', area_trabajo: 'SOPORTE', activo: 1 });
  const [fotoPerfilFile, setFotoPerfilFile] = useState(null);
  const [fotoVehiculoFile, setFotoVehiculoFile] = useState(null);

  const getTodayLocalStr = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [showRecordatorioModal, setShowRecordatorioModal] = useState(false);
  const [recForm, setRecForm] = useState({
    titulo: '',
    descripcion: '',
    tipo: 'LLAMAR A CLIENTE',
    fecha: getTodayLocalStr(),
    hora_inicio: '',
    hora_fin: '',
    tecnico_id: '',
    contrato: '',
    cliente: '',
    celular: ''
  });

  const [copiedPhoneId, setCopiedPhoneId] = useState(null);

  const handleCopyPhone = (id, phone) => {
    if (!phone) return;
    const clean = phone.replace(/[^0-9]/g, '');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(clean || phone);
      }
    } catch (e) {
      console.warn("Clipboard failed", e);
    }
    setCopiedPhoneId(id);
    setTimeout(() => setCopiedPhoneId(null), 2000);
  };

  const handleContratoBlur = async () => {
    if (!recForm.contrato || !recForm.contrato.trim()) return;
    try {
      const res = await fetch(`/api/cliente/buscar_contrato_json?contrato=${encodeURIComponent(recForm.contrato.trim())}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.status === 'success' && data.cliente) {
        const cName = data.cliente.cliente || '';
        const cPhone = data.cliente.telefono1 || data.cliente.telefono2 || '';
        setRecForm(prev => ({
          ...prev,
          cliente: cName,
          celular: cPhone,
          titulo: prev.titulo || `Llamar a ${cName} (Contrato #${prev.contrato.trim()})`
        }));
      }
    } catch (e) {
      console.error("Error buscando contrato en recordatorio:", e);
    }
  };

  // Initial Fetch
  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      if (canManageAccounts) {
        // Fetch Users & Permissions Catalog
        const [uRes, pRes] = await Promise.all([
          fetch('/api/admin/usuarios', { headers: { 'Authorization': `Bearer ${token}` } }),
          fetch('/api/admin/permisos/catalogo', { headers: { 'Authorization': `Bearer ${token}` } })
        ]);
        const uData = await uRes.json();
        if (uData.status === 'ok') setUsuarios(uData.usuarios || []);
        const pData = await pRes.json();
        if (pData.status === 'ok') {
          if (pData.catalogo) setCatalogoPermisos(pData.catalogo);
          if (pData.plantillas) setPlantillasRoles(pData.plantillas);
        }
      }

      // Fetch Technicians
      const tRes = await fetch('/api/admin/tecnicos', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const tData = await tRes.json();
      if (tData.status === 'ok') setTecnicos(tData.tecnicos || []);

      // Fetch Vehicles list for dropdown
      const vRes = await fetch('/api/admin/vehiculos', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const vData = await vRes.json();
      if (vData.status === 'ok') setListaVehiculos(vData.vehiculos || []);

      // Fetch Recordatorios
      const rRes = await fetch('/api/admin/recordatorios', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const rData = await rRes.json();
      if (rData.status === 'ok') setRecordatorios(rData.recordatorios || []);
    } catch (e) {
      console.error("Error al cargar datos de gestión:", e);
    } finally {
      setLoading(false);
    }
  };

  // --- USER ACTIONS ---
  const handleOpenCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      nombre: '',
      email: '',
      password: '',
      rol: 'ASESOR',
      activo: 1,
      area_trabajo: 'SOPORTE',
      permisos: {
        personalizado: false,
        ...getRoleTemplate('ASESOR')
      }
    });
    setShowUserModal(true);
  };

  const handleOpenEditUser = (u) => {
    setEditingUser(u);
    const resolved = u.permisos || { es_personalizado: false, ...getRoleTemplate(u.rol) };
    setUserForm({
      nombre: u.nombre,
      email: u.email,
      password: '',
      rol: u.rol,
      activo: u.activo ? 1 : 0,
      area_trabajo: u.area_trabajo || 'SOPORTE',
      permisos: {
        personalizado: Boolean(resolved.es_personalizado),
        tabs: [...(resolved.tabs || [])],
        acciones: [...(resolved.acciones || [])]
      }
    });
    setShowUserModal(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    const endpoint = editingUser ? `/api/admin/usuarios/${editingUser.id_usuario}` : '/api/admin/usuarios';
    const method = editingUser ? 'PUT' : 'POST';
    const payload = {
      ...userForm,
      permisos: userForm.rol === 'ADMIN' || !userForm.permisos?.personalizado
        ? null
        : {
            personalizado: true,
            tabs: userForm.permisos.tabs || [],
            acciones: userForm.permisos.acciones || []
          }
    };

    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.status === 'ok') {
        alert(data.message);
        setShowUserModal(false);
        loadAllData();
      } else {
        alert("Error: " + data.message);
      }
    } catch (err) {
      alert("Error al conectar con el servidor.");
    }
  };

  const handleToggleUser = async (id) => {
    try {
      const res = await fetch(`/api/admin/usuarios/${id}/toggle`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.status === 'ok') {
        loadAllData();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert("Error en la solicitud.");
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (!newPassword.trim()) return;

    try {
      const res = await fetch(`/api/admin/usuarios/${passUser.id_usuario}/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ password: newPassword })
      });
      const data = await res.json();
      if (data.status === 'ok') {
        alert("Contraseña cambiada exitosamente.");
        setShowPassModal(false);
        setNewPassword('');
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert("Error al actualizar la contraseña.");
    }
  };

  // --- TECNICO ACTIONS ---
  const handleOpenCreateTecnico = () => {
    setEditingTecnico(null);
    setTecnicoForm({ nombre: '', placa_vehiculo: '', area_trabajo: 'SOPORTE', activo: 1 });
    setFotoPerfilFile(null);
    setFotoVehiculoFile(null);
    setShowTecnicoModal(true);
  };

  const handleSaveTecnico = async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('nombre', tecnicoForm.nombre);
    formData.append('placa_vehiculo', tecnicoForm.placa_vehiculo);
    formData.append('area_trabajo', tecnicoForm.area_trabajo);
    formData.append('activo', tecnicoForm.activo);
    if (fotoPerfilFile) {
      formData.append('foto_perfil', fotoPerfilFile);
    }
    if (fotoVehiculoFile) {
      formData.append('foto_vehiculo', fotoVehiculoFile);
    }

    const endpoint = editingTecnico ? `/api/admin/tecnicos/${editingTecnico.id_tecnico}` : '/api/admin/tecnicos';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();
      if (data.status === 'ok') {
        alert(data.message);
        setShowTecnicoModal(false);
        setFotoPerfilFile(null);
        setFotoVehiculoFile(null);
        loadAllData();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert("Error al procesar técnico.");
    }
  };

  const handleToggleTecnico = async (id) => {
    try {
      const res = await fetch(`/api/admin/tecnicos/${id}/toggle`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.status === 'ok') {
        loadAllData();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert("Error de conexión.");
    }
  };

  // --- RECORDATORIOS ACTIONS ---
  const handleSaveRecordatorio = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/recordatorios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(recForm)
      });
      const data = await res.json();
      if (data.status === 'ok') {
        alert("Recordatorio/Bloqueo creado con éxito.");
        setShowRecordatorioModal(false);
        setRecForm({ titulo: '', descripcion: '', tipo: 'BLOQUEO DE HORARIO', fecha: getTodayLocalStr(), hora_inicio: '', hora_fin: '', tecnico_id: '' });
        loadAllData();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert("Error al guardar recordatorio.");
    }
  };

  const handleDeleteRecordatorio = async (id) => {
    if (!window.confirm("¿Seguro que deseas eliminar/atender este recordatorio o bloqueo?")) return;
    try {
      const res = await fetch(`/api/admin/recordatorios/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.status === 'ok') {
        loadAllData();
      } else {
        alert(data.message);
      }
    } catch (err) {
      alert("Error al eliminar.");
    }
  };

  // Filtered lists
  const filteredUsuarios = usuarios.filter(u =>
    u.nombre?.toLowerCase().includes(searchUser.toLowerCase()) ||
    u.email?.toLowerCase().includes(searchUser.toLowerCase())
  );

  const filteredTecnicos = tecnicos.filter(t =>
    t.nombre?.toLowerCase().includes(searchTecnico.toLowerCase()) ||
    t.placa_vehiculo?.toLowerCase().includes(searchTecnico.toLowerCase())
  );

  const filteredRecordatorios = recordatorios.filter(r =>
    r.titulo?.toLowerCase().includes(searchRecordatorio.toLowerCase()) ||
    r.tecnico_nombre?.toLowerCase().includes(searchRecordatorio.toLowerCase()) ||
    r.tipo?.toLowerCase().includes(searchRecordatorio.toLowerCase())
  );

  // Role Badge Helper
  const renderRoleBadge = (rol) => {
    const roleStyles = {
      ADMIN: { bg: 'rgba(99, 102, 241, 0.12)', color: '#4f46e5', label: '👑 ADMIN' },
      ASESOR: { bg: 'rgba(2, 132, 199, 0.12)', color: '#0284c7', label: '🎧 ASESOR' },
      ATC: { bg: 'rgba(168, 85, 247, 0.12)', color: '#9333ea', label: '🏢 ATC' },
      TECNICO: { bg: 'rgba(16, 185, 129, 0.12)', color: '#059669', label: '🛠️ TÉCNICO' },
      BODEGA: { bg: 'rgba(245, 158, 11, 0.12)', color: '#d97706', label: '📦 BODEGA' },
      CALIDAD: { bg: 'rgba(6, 182, 212, 0.12)', color: '#0891b2', label: '✨ CALIDAD' },
      ATC_AUDITOR: { bg: 'rgba(236, 72, 153, 0.12)', color: '#db2777', label: '📋 ATC AUDITOR' },
      SUPERVISOR_ATC: { bg: 'rgba(168, 85, 247, 0.15)', color: '#9333ea', label: '👑 SUPERVISOR ATC' },
    };
    const s = roleStyles[rol] || { bg: '#f1f5f9', color: '#475569', label: rol };
    return (
      <span style={{ background: s.bg, color: s.color, padding: '4px 10px', borderRadius: '8px', fontWeight: 800, fontSize: '0.78rem' }}>
        {s.label}
      </span>
    );
  };

  return (
    <div id="tab-usuarios" className="tab-content active" style={{ display: 'block', padding: '25px', overflowY: 'auto', flexGrow: 1 }}>
      
      {/* Hero Header */}
      <div style={{ background: 'var(--card-bg)', padding: '24px 30px', borderRadius: '20px', marginBottom: '25px', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px', boxShadow: 'var(--shadow-sm)' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem', color: 'var(--text-main)', fontWeight: 800, letterSpacing: '-0.02em' }}>
            {isAdmin ? 'Gestión del Personal y Accesos' : 'Recordatorios y Bloqueos de Agenda'}
          </h1>
          <p style={{ margin: '4px 0 0 0', color: 'var(--sidebar-text)', fontSize: '0.9rem', fontWeight: 500 }}>
            {isAdmin
              ? 'Administración centralizada de cuentas de usuarios, permisos, roles y catálogo de técnicos.'
              : 'Gestión de bloqueos horarios, reuniones, inventarios y recordatorios para el equipo técnico.'}
          </p>
        </div>
      </div>

      {/* Sub-tabs Navigation */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '25px', borderBottom: '2px solid var(--border-color)', paddingBottom: '10px', flexWrap: 'wrap' }}>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubTab('usuarios')}
            style={{
              background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
              color: subTab === 'usuarios' ? 'var(--primary)' : 'var(--sidebar-text)',
              borderBottom: subTab === 'usuarios' ? '3px solid var(--primary)' : 'none',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <i className="fa-solid fa-users-gear"></i> Cuentas de Usuarios ({usuarios.length})
          </button>
        )}
        {canManageTecnicos && (
          <button
            type="button"
            onClick={() => setSubTab('tecnicos')}
            style={{
              background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
              color: subTab === 'tecnicos' ? 'var(--primary)' : 'var(--sidebar-text)',
              borderBottom: subTab === 'tecnicos' ? '3px solid var(--primary)' : 'none',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <i className="fa-solid fa-helmet-safety"></i> Técnicos de Campo ({tecnicos.length})
          </button>
        )}
        {canManageRecordatorios && (
          <button
            type="button"
            onClick={() => setSubTab('recordatorios')}
            style={{
              background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
              color: subTab === 'recordatorios' ? 'var(--primary)' : 'var(--sidebar-text)',
              borderBottom: subTab === 'recordatorios' ? '3px solid var(--primary)' : 'none',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <i className="fa-solid fa-clock"></i> Recordatorios y Bloqueos ({recordatorios.length})
          </button>
        )}
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px', background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '2.5rem', color: 'var(--primary)', marginBottom: '15px' }}></i>
          <p style={{ margin: 0, color: 'var(--sidebar-text)', fontWeight: 600 }}>Cargando datos del personal...</p>
        </div>
      ) : (
        <>
          {/* ================= SECCIÓN 1: USUARIOS ================= */}
          {subTab === 'usuarios' && isAdmin && (
            <div>
              <div style={{ background: 'var(--card-bg)', borderRadius: '16px', padding: '16px 24px', border: '1px solid var(--border-color)', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '15px', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flexGrow: 1, maxWidth: '400px' }}>
                  <input
                    type="text"
                    value={searchUser}
                    onChange={(e) => setSearchUser(e.target.value)}
                    placeholder="Buscar por nombre o correo..."
                    style={{ width: '100%', padding: '10px 15px 10px 38px', borderRadius: '12px', border: '1px solid var(--border-color)', outline: 'none', fontSize: '0.9rem', background: 'var(--card-bg)', color: 'var(--text-main)' }}
                  />
                  <i className="fa-solid fa-search" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--sidebar-text)' }}></i>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCreateUser}
                  style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '12px', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <i className="fa-solid fa-user-plus"></i> Crear Usuario
                </button>
              </div>

              <div style={{ background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                    <thead>
                      <tr style={{ background: 'var(--profile-bg)', borderBottom: '1px solid var(--border-color)', color: 'var(--sidebar-text)', fontWeight: 800 }}>
                        <th style={{ padding: '16px 20px' }}>ID</th>
                        <th style={{ padding: '16px 20px' }}>Nombre</th>
                        <th style={{ padding: '16px 20px' }}>Correo Electrónico</th>
                        <th style={{ padding: '16px 20px' }}>Rol</th>
                        <th style={{ padding: '16px 20px' }}>Accesos</th>
                        <th style={{ padding: '16px 20px', textAlign: 'center' }}>Estado</th>
                        <th style={{ padding: '16px 20px', textAlign: 'center' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsuarios.map((u) => (
                        <tr key={u.id_usuario} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '16px 20px', fontWeight: 800 }}>#{u.id_usuario}</td>
                          <td style={{ padding: '16px 20px', fontWeight: 700, color: 'var(--text-main)' }}>{u.nombre}</td>
                          <td style={{ padding: '16px 20px', color: 'var(--sidebar-text)' }}>{u.email}</td>
                          <td style={{ padding: '16px 20px' }}>{renderRoleBadge(u.rol)}</td>
                          <td style={{ padding: '16px 20px' }}>
                            {u.rol === 'ADMIN' ? (
                              <span style={{ fontSize: '0.74rem', fontWeight: 800, padding: '4px 9px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.12)', color: '#059669' }}>
                                🛡️ Acceso Total
                              </span>
                            ) : u.permisos?.es_personalizado ? (
                              <span style={{ fontSize: '0.74rem', fontWeight: 800, padding: '4px 9px', borderRadius: '8px', background: 'rgba(139, 92, 246, 0.14)', color: '#7c3aed' }}>
                                🎯 Personalizado ({(u.permisos.tabs?.length || 0)} tabs · {(u.permisos.acciones?.length || 0)} acc.)
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '4px 9px', borderRadius: '8px', background: 'var(--profile-bg)', color: 'var(--sidebar-text)', border: '1px solid var(--border-color)' }}>
                                📋 Plantilla {u.rol}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                            <span style={{ padding: '4px 12px', borderRadius: '20px', fontWeight: 800, fontSize: '0.78rem', background: u.activo ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)', color: u.activo ? '#10b981' : '#ef4444' }}>
                              {u.activo ? 'ACTIVO' : 'INACTIVO'}
                            </span>
                          </td>
                          <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
                              <button
                                type="button"
                                title="Editar datos"
                                onClick={() => handleOpenEditUser(u)}
                                style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', color: 'var(--primary)', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                              >
                                <i className="fa-solid fa-pen"></i>
                              </button>
                              <button
                                type="button"
                                title="Cambiar Contraseña"
                                onClick={() => { setPassUser(u); setNewPassword(''); setShowPassModal(true); }}
                                style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid #f59e0b', color: '#d97706', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                              >
                                <i className="fa-solid fa-key"></i>
                              </button>
                              <button
                                type="button"
                                title={u.activo ? 'Desactivar' : 'Activar'}
                                onClick={() => handleToggleUser(u.id_usuario)}
                                style={{ background: u.activo ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)', border: 'none', color: u.activo ? '#ef4444' : '#10b981', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                              >
                                <i className={`fa-solid ${u.activo ? 'fa-user-slash' : 'fa-user-check'}`}></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= SECCIÓN 2: TÉCNICOS ================= */}
          {subTab === 'tecnicos' && (
            <div>
              <div style={{ background: 'var(--card-bg)', borderRadius: '16px', padding: '16px 24px', border: '1px solid var(--border-color)', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '15px', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flexGrow: 1, maxWidth: '400px' }}>
                  <input
                    type="text"
                    value={searchTecnico}
                    onChange={(e) => setSearchTecnico(e.target.value)}
                    placeholder="Buscar por nombre o placa..."
                    style={{ width: '100%', padding: '10px 15px 10px 38px', borderRadius: '12px', border: '1px solid var(--border-color)', outline: 'none', fontSize: '0.9rem', background: 'var(--card-bg)', color: 'var(--text-main)' }}
                  />
                  <i className="fa-solid fa-search" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--sidebar-text)' }}></i>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleOpenCreateTecnico}
                    style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '12px', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                  >
                    <i className="fa-solid fa-plus"></i> Registrar Técnico
                  </button>
                )}
              </div>

              <div style={{ background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                    <thead>
                      <tr style={{ background: 'var(--profile-bg)', borderBottom: '1px solid var(--border-color)', color: 'var(--sidebar-text)', fontWeight: 800 }}>
                        <th style={{ padding: '16px 20px' }}>Nombre</th>
                        <th style={{ padding: '16px 20px' }}>Placa Vehículo</th>
                        <th style={{ padding: '16px 20px', textAlign: 'center' }}>Área de Trabajo</th>
                        <th style={{ padding: '16px 20px', textAlign: 'center' }}>Estado</th>
                        {isAdmin && <th style={{ padding: '16px 20px', textAlign: 'center' }}>Acciones</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTecnicos.map((t) => (
                        <tr key={t.id_tecnico} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '16px 20px', fontWeight: 800, color: 'var(--text-main)' }}>
                            {t.foto_perfil && t.foto_perfil !== 'default_avatar.png' ? (
                              <img 
                                src={`/static/uploads/${t.foto_perfil}`} 
                                alt={t.nombre} 
                                onError={(e) => { e.target.style.display = 'none'; }}
                                style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover', marginRight: '10px', verticalAlign: 'middle', border: '1px solid var(--border-color)' }} 
                              />
                            ) : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)', color: 'white', fontWeight: 900, fontSize: '0.85rem', marginRight: '10px', verticalAlign: 'middle' }}>
                                {t.nombre ? t.nombre.trim().charAt(0).toUpperCase() : 'T'}
                              </span>
                            )}
                            {t.nombre}
                          </td>
                          <td style={{ padding: '16px 20px', fontWeight: 700, color: '#6366f1' }}>
                            🚘 {t.placa_vehiculo || 'S/P'}
                          </td>
                          <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                            <span style={{ padding: '4px 10px', borderRadius: '8px', fontWeight: 800, fontSize: '0.78rem', background: t.area_trabajo === 'INSTALACIONES' ? 'rgba(99, 102, 241, 0.12)' : 'rgba(2, 132, 199, 0.12)', color: t.area_trabajo === 'INSTALACIONES' ? '#4f46e5' : '#0284c7' }}>
                              {t.area_trabajo || 'SOPORTE'}
                            </span>
                          </td>
                          <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                            <span style={{ padding: '4px 12px', borderRadius: '20px', fontWeight: 800, fontSize: '0.78rem', background: t.activo ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)', color: t.activo ? '#10b981' : '#ef4444' }}>
                              {t.activo ? 'DISPONIBLE' : 'INACTIVO'}
                            </span>
                          </td>
                          {isAdmin && (
                            <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
                                <button
                                  type="button"
                                  title="Editar Técnico"
                                  onClick={() => { setEditingTecnico(t); setTecnicoForm({ nombre: t.nombre, placa_vehiculo: t.placa_vehiculo || '', area_trabajo: t.area_trabajo || 'SOPORTE', activo: t.activo ? 1 : 0 }); setFotoPerfilFile(null); setFotoVehiculoFile(null); setShowTecnicoModal(true); }}
                                  style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', color: 'var(--primary)', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                                >
                                  <i className="fa-solid fa-pen"></i>
                                </button>
                                <button
                                  type="button"
                                  title={t.activo ? 'Desactivar' : 'Activar'}
                                  onClick={() => handleToggleTecnico(t.id_tecnico)}
                                  style={{ background: t.activo ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)', border: 'none', color: t.activo ? '#ef4444' : '#10b981', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                                >
                                  <i className={`fa-solid ${t.activo ? 'fa-ban' : 'fa-check'}`}></i>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= SECCIÓN 3: RECORDATORIOS ================= */}
          {subTab === 'recordatorios' && (
            <div>
              <div style={{ background: 'var(--card-bg)', borderRadius: '16px', padding: '16px 24px', border: '1px solid var(--border-color)', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '15px', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flexGrow: 1, maxWidth: '400px' }}>
                  <input
                    type="text"
                    value={searchRecordatorio}
                    onChange={(e) => setSearchRecordatorio(e.target.value)}
                    placeholder="Buscar recordatorio o bloqueo..."
                    style={{ width: '100%', padding: '10px 15px 10px 38px', borderRadius: '12px', border: '1px solid var(--border-color)', outline: 'none', fontSize: '0.9rem', background: 'var(--card-bg)', color: 'var(--text-main)' }}
                  />
                  <i className="fa-solid fa-search" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--sidebar-text)' }}></i>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRecordatorioModal(true)}
                  style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '12px', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <i className="fa-solid fa-plus"></i> Crear Recordatorio / Bloqueo
                </button>
              </div>

              <div style={{ background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                    <thead>
                      <tr style={{ background: 'var(--profile-bg)', borderBottom: '1px solid var(--border-color)', color: 'var(--sidebar-text)', fontWeight: 800 }}>
                        <th style={{ padding: '16px 20px' }}>Título y Descripción</th>
                        <th style={{ padding: '16px 20px' }}>Tipo</th>
                        <th style={{ padding: '16px 20px' }}>Fecha</th>
                        <th style={{ padding: '16px 20px' }}>Horario</th>
                        <th style={{ padding: '16px 20px' }}>Técnico Afectado</th>
                        <th style={{ padding: '16px 20px' }}>Creado Por</th>
                        <th style={{ padding: '16px 20px', textAlign: 'center' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRecordatorios.map((r) => (
                        <tr key={r.id_recordatorio} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '16px 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ color: 'var(--text-main)' }}>{r.titulo}</strong>
                              {r.celular && (() => {
                                const digits = r.celular.replace(/[^0-9]/g, '');
                                const isMobile = digits.startsWith('09') || (digits.length === 9 && digits.startsWith('9')) || digits.length === 10;
                                const waNumber = digits.startsWith('0') ? '593' + digits.substring(1) : (digits.startsWith('593') ? digits : '593' + digits);
                                const isCopied = copiedPhoneId === r.id_recordatorio;
                                return (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyPhone(r.id_recordatorio, r.celular)}
                                      title="Haz clic para copiar el número al portapapeles"
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        background: isCopied ? '#dcfce7' : 'rgba(37, 99, 235, 0.1)',
                                        color: isCopied ? '#16a34a' : '#2563eb',
                                        border: `1px solid ${isCopied ? '#86efac' : 'rgba(37, 99, 235, 0.25)'}`,
                                        padding: '2px 8px',
                                        borderRadius: '6px',
                                        fontWeight: 800,
                                        fontSize: '0.78rem',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease'
                                      }}
                                    >
                                      <i className={`fa-solid ${isCopied ? 'fa-check' : 'fa-copy'}`}></i>
                                      <span>{isCopied ? '¡Copiado!' : r.celular}</span>
                                    </button>

                                    {isMobile && (
                                      <a
                                        href={`https://web.whatsapp.com/send?phone=${waNumber}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="Abrir chat en WhatsApp Web"
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                          background: 'rgba(37, 211, 102, 0.15)',
                                          color: '#16a34a',
                                          border: '1px solid rgba(37, 211, 102, 0.3)',
                                          padding: '2px 8px',
                                          borderRadius: '6px',
                                          fontWeight: 800,
                                          fontSize: '0.78rem',
                                          textDecoration: 'none'
                                        }}
                                      >
                                        <i className="fa-brands fa-whatsapp"></i>
                                        <span>WhatsApp</span>
                                      </a>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                            <span style={{ fontSize: '0.8rem', color: 'var(--sidebar-text)', display: 'block', marginTop: '3px' }}>{r.descripcion || 'Sin descripción'}</span>
                          </td>
                          <td style={{ padding: '16px 20px' }}>
                            <span style={{ padding: '4px 10px', borderRadius: '8px', fontWeight: 800, fontSize: '0.75rem', background: r.tipo === 'BLOQUEO DE HORARIO' ? 'rgba(239, 68, 68, 0.12)' : r.tipo === 'REUNIÓN' ? 'rgba(99, 102, 241, 0.12)' : 'rgba(245, 158, 11, 0.12)', color: r.tipo === 'BLOQUEO DE HORARIO' ? '#ef4444' : r.tipo === 'REUNIÓN' ? '#4f46e5' : '#d97706' }}>
                              {r.tipo}
                            </span>
                          </td>
                          <td style={{ padding: '16px 20px', fontWeight: 700 }}>📅 {r.fecha}</td>
                          <td style={{ padding: '16px 20px', color: 'var(--sidebar-text)' }}>
                            {r.hora_inicio && r.hora_fin ? `⏰ ${r.hora_inicio} - ${r.hora_fin}` : 'Todo el día'}
                          </td>
                          <td style={{ padding: '16px 20px', fontWeight: 700, color: 'var(--text-main)' }}>
                            {r.tecnico_nombre ? `🛠️ ${r.tecnico_nombre}` : 'Todos los técnicos'}
                          </td>
                          <td style={{ padding: '16px 20px', color: 'var(--sidebar-text)' }}>{r.creado_por || 'Sistema'}</td>
                          <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                            <button
                              type="button"
                              title="Marcar como atendido / eliminar"
                              onClick={() => handleDeleteRecordatorio(r.id_recordatorio)}
                              style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid #ef4444', color: '#ef4444', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 800, fontSize: '0.78rem' }}
                            >
                              <i className="fa-solid fa-trash"></i> Eliminar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= MODAL DE CREAR / EDITAR USUARIO ================= */}
      {showUserModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: 'var(--card-bg)', borderRadius: '20px', padding: '26px', width: '100%', maxWidth: '720px', maxHeight: '92vh', overflowY: 'auto', border: '1px solid var(--border-color)', boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}>
            <h3 style={{ margin: '0 0 18px 0', fontSize: '1.25rem', color: 'var(--text-main)', fontWeight: 850 }}>
              {editingUser ? '✏️ Editar Usuario y Permisos' : '➕ Crear Nuevo Usuario'}
            </h3>
            <form onSubmit={handleSaveUser}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Nombre Completo:</label>
                  <input
                    type="text"
                    required
                    value={userForm.nombre}
                    onChange={(e) => setUserForm({ ...userForm, nombre: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Correo Electrónico:</label>
                  <input
                    type="email"
                    required
                    value={userForm.email}
                    onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
              {!editingUser && (
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Contraseña:</label>
                  <input
                    type="password"
                    required
                    value={userForm.password}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', boxSizing: 'border-box' }}
                  />
                </div>
              )}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Rol Base:</label>
                <select
                  value={userForm.rol}
                  onChange={(e) => {
                    const nextRol = e.target.value;
                    setUserForm(prev => ({
                      ...prev,
                      rol: nextRol,
                      permisos: prev.permisos?.personalizado
                        ? prev.permisos
                        : { personalizado: false, ...getRoleTemplate(nextRol) }
                    }));
                  }}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', fontWeight: 700 }}
                >
                  <option value="ASESOR">ASESOR</option>
                  <option value="ATC">ATC (Atención al Cliente)</option>
                  <option value="ATC_AUDITOR">ATC_AUDITOR (Auditor de Calidad ATC)</option>
                  <option value="SUPERVISOR_ATC">SUPERVISOR_ATC (Supervisor/a Calidad ATC)</option>
                  <option value="AUDITOR">AUDITOR (Auditor de Visitas Técnicas)</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="TECNICO">TECNICO</option>
                  <option value="BODEGA">BODEGA</option>
                  <option value="CALIDAD">CALIDAD</option>
                </select>
              </div>

              {/* Bloque de Permisos Granulares */}
              <div style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '16px', marginBottom: '18px' }}>
                {userForm.rol === 'ADMIN' ? (
                  <div style={{ fontSize: '0.84rem', color: '#059669', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <i className="fa-solid fa-shield-halved"></i>
                    <span>El rol ADMIN conserva acceso total a todas las pestañas y acciones por seguridad.</span>
                  </div>
                ) : userForm.rol === 'TECNICO' ? (
                  <div style={{ fontSize: '0.84rem', color: 'var(--sidebar-text)', fontWeight: 700 }}>
                    🦺 Las cuentas con rol <strong>TECNICO</strong> acceden directamente al panel móvil de campo.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                      <div style={{ fontWeight: 850, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                        🛡️ Accesos de Pestañas y Acciones Internas
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => setUserForm(prev => ({
                            ...prev,
                            permisos: { personalizado: false, ...getRoleTemplate(prev.rol) }
                          }))}
                          style={{
                            padding: '5px 10px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer',
                            border: !userForm.permisos?.personalizado ? '1.5px solid #2563eb' : '1px solid var(--border-color)',
                            background: !userForm.permisos?.personalizado ? 'rgba(37, 99, 235, 0.14)' : 'var(--card-bg)',
                            color: !userForm.permisos?.personalizado ? '#2563eb' : 'var(--sidebar-text)'
                          }}
                        >
                          📋 Plantilla {userForm.rol}
                        </button>
                        <button
                          type="button"
                          onClick={() => setUserForm(prev => ({
                            ...prev,
                            permisos: { ...(prev.permisos || getRoleTemplate(prev.rol)), personalizado: true }
                          }))}
                          style={{
                            padding: '5px 10px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer',
                            border: userForm.permisos?.personalizado ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                            background: userForm.permisos?.personalizado ? 'rgba(139, 92, 246, 0.15)' : 'var(--card-bg)',
                            color: userForm.permisos?.personalizado ? '#7c3aed' : 'var(--sidebar-text)'
                          }}
                        >
                          🎯 Personalizar Accesos
                        </button>
                        {userForm.permisos?.personalizado && (
                          <button
                            type="button"
                            onClick={() => setUserForm(prev => ({
                              ...prev,
                              permisos: { personalizado: true, ...getRoleTemplate(prev.rol) }
                            }))}
                            style={{
                              padding: '5px 10px', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer',
                              border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--sidebar-text)'
                            }}
                          >
                            ↺ Cargar plantilla
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', opacity: userForm.permisos?.personalizado ? 1 : 0.72 }}>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', color: '#2563eb', marginBottom: '8px' }}>
                          Pestañas del Menú ({userForm.permisos?.tabs?.length || 0})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {(catalogoPermisos.tabs || []).map(tab => {
                            const checked = (userForm.permisos?.tabs || []).includes(tab.id);
                            return (
                              <label
                                key={tab.id}
                                style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.78rem', cursor: 'pointer', padding: '5px 7px', borderRadius: '8px', background: checked ? 'rgba(37, 99, 235, 0.08)' : 'var(--card-bg)', border: '1px solid var(--border-color)' }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    setUserForm(prev => {
                                      const curTabs = prev.permisos?.tabs || [];
                                      const nextTabs = checked ? curTabs.filter(x => x !== tab.id) : [...curTabs, tab.id];
                                      return {
                                        ...prev,
                                        permisos: { ...(prev.permisos || {}), personalizado: true, tabs: nextTabs, acciones: prev.permisos?.acciones || [] }
                                      };
                                    });
                                  }}
                                />
                                <div>
                                  <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>{tab.label}</div>
                                  <div style={{ fontSize: '0.7rem', color: 'var(--sidebar-text)' }}>{tab.grupo}</div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 900, textTransform: 'uppercase', color: '#7c3aed', marginBottom: '8px' }}>
                          Acciones Internas ({userForm.permisos?.acciones?.length || 0})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {(catalogoPermisos.acciones || []).map(acc => {
                            const checked = (userForm.permisos?.acciones || []).includes(acc.id);
                            return (
                              <label
                                key={acc.id}
                                style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.78rem', cursor: 'pointer', padding: '5px 7px', borderRadius: '8px', background: checked ? 'rgba(139, 92, 246, 0.08)' : 'var(--card-bg)', border: '1px solid var(--border-color)' }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    setUserForm(prev => {
                                      const curAcc = prev.permisos?.acciones || [];
                                      const nextAcc = checked ? curAcc.filter(x => x !== acc.id) : [...curAcc, acc.id];
                                      return {
                                        ...prev,
                                        permisos: { ...(prev.permisos || {}), personalizado: true, tabs: prev.permisos?.tabs || [], acciones: nextAcc }
                                      };
                                    });
                                  }}
                                />
                                <div>
                                  <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>{acc.label}</div>
                                  <div style={{ fontSize: '0.7rem', color: 'var(--sidebar-text)' }}>{acc.grupo}</div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '18px' }}>
                <button type="button" onClick={() => setShowUserModal(false)} style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>
                  Cancelar
                </button>
                <button type="submit" style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 800, cursor: 'pointer' }}>
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL CAMBIAR CONTRASEÑA ================= */}
      {showPassModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'var(--card-bg)', borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '420px', border: '1px solid var(--border-color)', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '1.2rem', color: 'var(--text-main)', fontWeight: 850 }}>
              🔑 Cambiar Contraseña ({passUser?.nombre})
            </h3>
            <form onSubmit={handleSavePassword}>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '6px' }}>Nueva Contraseña:</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Escribe la nueva contraseña..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" onClick={() => setShowPassModal(false)} style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>
                  Cancelar
                </button>
                <button type="submit" style={{ background: '#d97706', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 800, cursor: 'pointer' }}>
                  Actualizar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL CREAR / EDITAR TÉCNICO ================= */}
      {showTecnicoModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'var(--card-bg)', borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '440px', border: '1px solid var(--border-color)', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '1.2rem', color: 'var(--text-main)', fontWeight: 850 }}>
              {editingTecnico ? '✏️ Editar Técnico' : '🦺 Registrar Nuevo Técnico'}
            </h3>
            <form onSubmit={handleSaveTecnico}>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Nombre del Técnico:</label>
                <input
                  type="text"
                  required
                  value={tecnicoForm.nombre}
                  onChange={(e) => setTecnicoForm({ ...tecnicoForm, nombre: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}
                />
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Placa Titular del Vehículo / Buseta:</label>
                <select
                  value={tecnicoForm.placa_vehiculo}
                  onChange={(e) => setTecnicoForm({ ...tecnicoForm, placa_vehiculo: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', fontWeight: 700 }}
                >
                  <option value="">-- Seleccionar Placa de la Flota --</option>
                  {listaVehiculos.filter(v => v.activo === 1).map((v, idx) => (
                    <option key={idx} value={v.placa}>
                      🚘 {v.placa} ({v.descripcion || 'Buseta de flota'})
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Área de Trabajo:</label>
                <select
                  value={tecnicoForm.area_trabajo}
                  onChange={(e) => setTecnicoForm({ ...tecnicoForm, area_trabajo: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', fontWeight: 700 }}
                >
                  <option value="SOPORTE">SOPORTE</option>
                  <option value="INSTALACIONES">INSTALACIONES</option>
                </select>
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Foto de Perfil (Opcional):</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFotoPerfilFile(e.target.files[0] || null)}
                  style={{ width: '100%', fontSize: '0.85rem', color: 'var(--text-main)' }}
                />
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Foto del Vehículo (Opcional):</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFotoVehiculoFile(e.target.files[0] || null)}
                  style={{ width: '100%', fontSize: '0.85rem', color: 'var(--text-main)' }}
                />
              </div>
              {editingTecnico && (editingTecnico.foto_perfil || editingTecnico.foto_vehiculo) && (
                <div style={{ display: 'flex', gap: '15px', marginBottom: '15px' }}>
                  {editingTecnico.foto_perfil && (
                    <div>
                      <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--sidebar-text)', marginBottom: '2px' }}>Perfil Actual:</span>
                      <img src={`/static/uploads/${editingTecnico.foto_perfil}`} alt="Perfil" style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--border-color)' }} />
                    </div>
                  )}
                  {editingTecnico.foto_vehiculo && (
                    <div>
                      <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--sidebar-text)', marginBottom: '2px' }}>Vehículo Actual:</span>
                      <img src={`/static/uploads/${editingTecnico.foto_vehiculo}`} alt="Vehículo" style={{ width: '70px', height: '50px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border-color)' }} />
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '25px' }}>
                <button type="button" onClick={() => setShowTecnicoModal(false)} style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>
                  Cancelar
                </button>
                <button type="submit" style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 800, cursor: 'pointer' }}>
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL CREAR RECORDATORIO / BLOQUEO ================= */}
      {showRecordatorioModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'var(--card-bg)', borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '480px', border: '1px solid var(--border-color)', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '1.2rem', color: 'var(--text-main)', fontWeight: 850 }}>
              ⏰ Crear Recordatorio o Bloqueo de Horario
            </h3>
            <form onSubmit={handleSaveRecordatorio}>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Tipo de Recordatorio / Bloqueo:</label>
                <select
                  value={recForm.tipo}
                  onChange={(e) => setRecForm({ ...recForm, tipo: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', fontWeight: 700 }}
                >
                  <option value="LLAMAR A CLIENTE">📞 LLAMAR A CLIENTE</option>
                  <option value="BLOQUEO DE HORARIO">🚫 BLOQUEO DE HORARIO</option>
                  <option value="REUNIÓN">👥 REUNIÓN DE EQUIPO</option>
                  <option value="INVENTARIO">📦 INVENTARIO / BODEGA</option>
                  <option value="RECORDATORIO INDIVIDUAL">📌 RECORDATORIO INDIVIDUAL</option>
                </select>
              </div>

              {/* Si es LLAMAR A CLIENTE: mostrar campos de Contrato, Cliente y Celular */}
              {recForm.tipo === 'LLAMAR A CLIENTE' && (
                <div style={{ background: 'rgba(37, 99, 235, 0.06)', border: '1px solid rgba(37, 99, 235, 0.2)', padding: '14px', borderRadius: '12px', marginBottom: '15px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '10px', marginBottom: '10px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>📄 Nº Contrato:</label>
                      <input
                        type="text"
                        value={recForm.contrato}
                        onChange={(e) => setRecForm({ ...recForm, contrato: e.target.value })}
                        onBlur={handleContratoBlur}
                        placeholder="Ej. 1234 (Enter / Tab para autocompletar)"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontWeight: 700 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>👤 Nombre del Cliente:</label>
                      <input
                        type="text"
                        value={recForm.cliente}
                        onChange={(e) => setRecForm({ ...recForm, cliente: e.target.value })}
                        placeholder="Se autocompleta con el contrato"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontWeight: 600 }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>📱 Celular / Teléfono:</label>
                    <input
                      type="text"
                      value={recForm.celular}
                      onChange={(e) => setRecForm({ ...recForm, celular: e.target.value })}
                      placeholder="Ej. 0991234567"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontWeight: 700, color: '#2563eb' }}
                    />
                  </div>
                </div>
              )}

              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Título / Asunto:</label>
                <input
                  type="text"
                  required
                  value={recForm.titulo}
                  onChange={(e) => setRecForm({ ...recForm, titulo: e.target.value })}
                  placeholder="Ej. Llamar a Cliente / Confirmar Disponibilidad"
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', fontWeight: 700 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '15px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>📅 Fecha:</label>
                  <input
                    type="date"
                    required
                    value={recForm.fecha}
                    onChange={(e) => setRecForm({ ...recForm, fecha: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '0.85rem', fontWeight: 700 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>⏰ Hora de la Llamada / Bloqueo:</label>
                  <input
                    type="time"
                    value={recForm.hora_inicio}
                    onChange={(e) => setRecForm({ ...recForm, hora_inicio: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '0.85rem', fontWeight: 700 }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Técnico Afectado (Opcional):</label>
                <select
                  value={recForm.tecnico_id}
                  onChange={(e) => setRecForm({ ...recForm, tecnico_id: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}
                >
                  <option value="">-- Todos los Técnicos / Asesores --</option>
                  {tecnicos.map((t) => (
                    <option key={t.id_tecnico} value={t.id_tecnico}>{t.nombre}</option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Comentario / Nota Adicional:</label>
                <textarea
                  rows="2"
                  value={recForm.descripcion}
                  onChange={(e) => setRecForm({ ...recForm, descripcion: e.target.value })}
                  placeholder="Detalles sobre el motivo de la llamada o recordatorio..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-color)', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button type="button" onClick={() => setShowRecordatorioModal(false)} style={{ background: 'var(--profile-bg)', border: '1px solid var(--border-color)', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>
                  Cancelar
                </button>
                <button type="submit" style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 800, cursor: 'pointer' }}>
                  Guardar Recordatorio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default UsuariosTab;
