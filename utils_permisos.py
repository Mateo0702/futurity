"""
Motor centralizado de permisos por pestaña y acciones internas para Atlas / Futurity.
Fuente única de verdad compartida entre autenticación, routers Flask y UI React.
"""

import json
from flask import request, session
from db_config import get_db_connection

# ==============================================================================
# 1. CATÁLOGO OFICIAL DE PERMISOS (PESTAÑAS Y ACCIONES INTERNAS)
# ==============================================================================

PERMISOS_CATALOGO = {
    "tabs": [
        {
            "id": "visitas",
            "label": "Visitas Técnicas / Instalaciones",
            "grupo": "Operación Diaria",
            "descripcion": "Ver agenda diaria de visitas, estados, tiempos y detalles."
        },
        {
            "id": "mapa-tecnicos",
            "label": "Mapa en Vivo",
            "grupo": "Operación Diaria",
            "descripcion": "Visualizar ubicación y rutas en tiempo real de técnicos."
        },
        {
            "id": "tracker-pmt",
            "label": "Tracker PMT",
            "grupo": "Operación Diaria",
            "descripcion": "Monitorear teléfonos/rastreadores GPS de campo."
        },
        {
            "id": "registro",
            "label": "Registrar Visita / Instalación",
            "grupo": "Operación Diaria",
            "descripcion": "Crear nuevas visitas técnicas o instalaciones y asignar horario."
        },
        {
            "id": "buscar-cliente",
            "label": "Atención y Clientes",
            "grupo": "Atención al Cliente",
            "descripcion": "Consultar fichas de clientes, historial unificado y Base Central."
        },
        {
            "id": "auditoria-atc",
            "label": "Auditoría ATC",
            "grupo": "Calidad y Reportes",
            "descripcion": "Auditar llamadas/atenciones de Call Center."
        },
        {
            "id": "control-calidad",
            "label": "Control de Calidad",
            "grupo": "Calidad y Reportes",
            "descripcion": "Revisar encuestas, calificación de visitas y tabulación ARCOTEL."
        },
        {
            "id": "metricas",
            "label": "Métricas y Tiempos",
            "grupo": "Calidad y Reportes",
            "descripcion": "Ver paneles gráficos de visitas, atenciones y tiempos."
        },
        {
            "id": "reportes",
            "label": "Reportes Calidad",
            "grupo": "Calidad y Reportes",
            "descripcion": "Cuadro de mando, reportes diarios, ARCOTEL, 2da zona y Excel."
        },
        {
            "id": "asignacion-busetas",
            "label": "Asignación de Furgonetas",
            "grupo": "Logística y Bodega",
            "descripcion": "Gestionar vehículos/placas asignadas a cada técnico."
        },
        {
            "id": "inventario",
            "label": "Inventario / Bodega",
            "grupo": "Logística y Bodega",
            "descripcion": "Stock de materiales, equipos ONU/Router, entregas y cierres."
        },
        {
            "id": "usuarios",
            "label": "Usuarios, Técnicos y Recordatorios",
            "grupo": "Administración",
            "descripcion": "Acceso al módulo de personal, técnicos y recordatorios."
        }
    ],
    "acciones": [
        {
            "id": "visitas.gestionar",
            "label": "Gestionar Visitas (Editar, Reagendar, Reasignar, Cancelar, Desbloquear)",
            "grupo": "Visitas Técnicas",
            "descripcion": "Permite modificar visitas, cambiar técnicos, cancelar o cerrar atascadas."
        },
        {
            "id": "visitas.area_switcher",
            "label": "Cambiar Área Operativa (Soporte ↔ Calidad)",
            "grupo": "Visitas Técnicas",
            "descripcion": "Habilita el conmutador Soporte / Calidad en la barra lateral."
        },
        {
            "id": "clientes.registrar_atencion",
            "label": "Registrar Atenciones Diarias (Individual y Masiva)",
            "grupo": "Atención al Cliente",
            "descripcion": "Registrar llamadas, chats o lotes de atenciones en buscador."
        },
        {
            "id": "clientes.editar_datos_tecnicos",
            "label": "Editar Datos Técnicos e IP del Cliente",
            "grupo": "Atención al Cliente",
            "descripcion": "Modificar modelo/serie de ONU, routers, IP fija y nodo."
        },
        {
            "id": "clientes.smartolt",
            "label": "Medir Señal Óptica (Diagnóstico SmartOLT)",
            "grupo": "Atención al Cliente",
            "descripcion": "Ejecutar lectura de potencia y estado óptico en vivo."
        },
        {
            "id": "metricas.calidad_atc",
            "label": "Ver Subpestaña Calidad Call Center",
            "grupo": "Métricas",
            "descripcion": "Acceso a ranking, radar y productividad de auditoría ATC en Métricas."
        },
        {
            "id": "metricas.modernizacion_y_mesh",
            "label": "Ver Plan Modernización, Red Mesh y Exportar Campañas",
            "grupo": "Métricas",
            "descripcion": "Acceso a estadísticas de parque de routers, Mesh y descarga de listados."
        },
        {
            "id": "inventario.rastrear_sn",
            "label": "Buscador Rápido de SN Router/ONU en Barra Lateral",
            "grupo": "Logística y Bodega",
            "descripcion": "Trazar rápidamente el historial completo de una serie."
        },
        {
            "id": "inventario.gestionar_bodega",
            "label": "Movimientos de Bodega y Materiales",
            "grupo": "Logística y Bodega",
            "descripcion": "Ingresar compras, entregar stock a técnicos, aprobar requisiciones y cierres."
        },
        {
            "id": "usuarios.gestionar_cuentas",
            "label": "Administrar Cuentas de Usuario y Permisos",
            "grupo": "Administración",
            "descripcion": "Crear, editar, activar/desactivar cuentas y personalizar permisos."
        },
        {
            "id": "usuarios.gestionar_tecnicos",
            "label": "Administrar Técnicos de Campo",
            "grupo": "Administración",
            "descripcion": "Crear, editar placas y activar/desactivar técnicos."
        },
        {
            "id": "usuarios.recordatorios",
            "label": "Ver y Crear Recordatorios / Bloqueos",
            "grupo": "Administración",
            "descripcion": "Gestionar bloqueos horarios, reuniones y recordatorios de agenda."
        }
    ]
}

VALID_TAB_IDS = {t["id"] for t in PERMISOS_CATALOGO["tabs"]}
VALID_ACTION_IDS = {a["id"] for a in PERMISOS_CATALOGO["acciones"]}
ALL_TAB_IDS = [t["id"] for t in PERMISOS_CATALOGO["tabs"]]
ALL_ACTION_IDS = [a["id"] for a in PERMISOS_CATALOGO["acciones"]]

# ==============================================================================
# 2. PLANTILLAS PREDETERMINADAS POR ROL (Retrocompatibles 100%)
# ==============================================================================

ROLE_DEFAULT_PERMISSIONS = {
    "ADMIN": {
        "tabs": list(ALL_TAB_IDS),
        "acciones": list(ALL_ACTION_IDS)
    },
    "ASESOR": {
        "tabs": [
            "visitas", "mapa-tecnicos", "tracker-pmt", "registro",
            "buscar-cliente", "metricas", "reportes",
            "asignacion-busetas", "usuarios"
        ],
        "acciones": [
            "visitas.gestionar",
            "visitas.area_switcher",
            "clientes.registrar_atencion",
            "clientes.editar_datos_tecnicos",
            "clientes.smartolt",
            "metricas.modernizacion_y_mesh",
            "usuarios.gestionar_tecnicos",
            "usuarios.recordatorios"
        ]
    },
    "ATC": {
        "tabs": ["visitas", "tracker-pmt", "buscar-cliente", "metricas", "usuarios"],
        "acciones": [
            "visitas.gestionar",
            "visitas.area_switcher",
            "clientes.registrar_atencion",
            "clientes.editar_datos_tecnicos",
            "clientes.smartolt",
            "metricas.modernizacion_y_mesh",
            "usuarios.recordatorios"
        ]
    },
    "ATC_AUDITOR": {
        "tabs": ["visitas", "tracker-pmt", "buscar-cliente", "metricas", "auditoria-atc", "usuarios"],
        "acciones": [
            "visitas.gestionar",
            "clientes.registrar_atencion",
            "clientes.editar_datos_tecnicos",
            "clientes.smartolt",
            "metricas.modernizacion_y_mesh",
            "usuarios.recordatorios"
        ]
    },
    "SUPERVISOR_ATC": {
        "tabs": ["visitas", "tracker-pmt", "buscar-cliente", "metricas", "auditoria-atc", "usuarios"],
        "acciones": [
            "visitas.gestionar",
            "clientes.registrar_atencion",
            "clientes.editar_datos_tecnicos",
            "clientes.smartolt",
            "metricas.calidad_atc",
            "metricas.modernizacion_y_mesh",
            "usuarios.recordatorios"
        ]
    },
    "AUDITOR": {
        "tabs": [
            "visitas", "tracker-pmt", "buscar-cliente", "metricas",
            "reportes", "control-calidad", "auditoria-atc", "usuarios"
        ],
        "acciones": [
            "visitas.gestionar",
            "visitas.area_switcher",
            "clientes.smartolt",
            "metricas.modernizacion_y_mesh",
            "usuarios.recordatorios"
        ]
    },
    "CALIDAD": {
        "tabs": [
            "visitas", "mapa-tecnicos", "tracker-pmt", "registro",
            "buscar-cliente", "metricas", "control-calidad", "usuarios"
        ],
        "acciones": [
            "visitas.gestionar",
            "clientes.editar_datos_tecnicos",
            "clientes.smartolt",
            "metricas.modernizacion_y_mesh",
            "usuarios.gestionar_tecnicos",
            "usuarios.recordatorios"
        ]
    },
    "BODEGA": {
        "tabs": [
            "visitas", "mapa-tecnicos", "tracker-pmt",
            "buscar-cliente", "asignacion-busetas", "inventario", "usuarios"
        ],
        "acciones": [
            "visitas.area_switcher",
            "clientes.editar_datos_tecnicos",
            "inventario.rastrear_sn",
            "inventario.gestionar_bodega",
            "usuarios.recordatorios"
        ]
    },
    "TECNICO": {
        "tabs": [],
        "acciones": []
    }
}


def sanitize_permisos_payload(raw_permisos):
    """
    Valida y normaliza un payload de permisos personalizados.
    Si es None / falso / personalizado=False, retorna None para usar la plantilla estándar del rol.
    """
    if raw_permisos is None:
        return None
    if isinstance(raw_permisos, str):
        raw_str = raw_permisos.strip()
        if not raw_str:
            return None
        try:
            raw_permisos = json.loads(raw_str)
        except Exception:
            return None
    if not isinstance(raw_permisos, dict):
        return None
    if raw_permisos.get("personalizado") is False or raw_permisos.get("es_personalizado") is False:
        return None

    tabs = []
    seen_t = set()
    for t in (raw_permisos.get("tabs") or []):
        t_str = str(t).strip()
        if t_str in VALID_TAB_IDS and t_str not in seen_t:
            tabs.append(t_str)
            seen_t.add(t_str)

    acciones = []
    seen_a = set()
    for a in (raw_permisos.get("acciones") or []):
        a_str = str(a).strip()
        if a_str in VALID_ACTION_IDS and a_str not in seen_a:
            acciones.append(a_str)
            seen_a.add(a_str)

    return {
        "personalizado": True,
        "tabs": tabs,
        "acciones": acciones
    }


def resolve_user_permissions(rol, permisos_raw=None):
    """
    Combina el rol base y los permisos personalizados (si existen).
    ADMIN siempre conserva acceso total por seguridad.
    """
    rol_up = str(rol or "ASESOR").strip().upper()
    if rol_up == "ADMIN":
        return {
            "es_personalizado": False,
            "tabs": list(ALL_TAB_IDS),
            "acciones": list(ALL_ACTION_IDS)
        }

    custom = sanitize_permisos_payload(permisos_raw)
    if custom is not None:
        return {
            "es_personalizado": True,
            "tabs": custom["tabs"],
            "acciones": custom["acciones"]
        }

    tpl = ROLE_DEFAULT_PERMISSIONS.get(rol_up, {"tabs": [], "acciones": []})
    return {
        "es_personalizado": False,
        "tabs": list(tpl.get("tabs", [])),
        "acciones": list(tpl.get("acciones", []))
    }


def _fetch_db_user_state(user_id):
    """Consulta estado vigente (rol, permisos_json, activo, nombre) desde usuarios_callcenter."""
    if not user_id or not str(user_id).isdigit():
        return None
    conn = get_db_connection()
    if not conn:
        return None
    cur = conn.cursor(dictionary=True)
    try:
        cur.execute("""
            SELECT id_usuario, nombre, email, rol, activo, permisos_json
            FROM usuarios_callcenter
            WHERE id_usuario = %s
            LIMIT 1
        """, (int(user_id),))
        return cur.fetchone()
    except Exception:
        return None
    finally:
        cur.close()
        conn.close()


def get_authenticated_user_with_permissions():
    """
    Obtiene el usuario autenticado (JWT Bearer o Session Flask), refresca rol y permisos_json
    desde MySQL si corresponde y retorna un diccionario unificado con llaves retrocompatibles.
    Retorna None si no está autenticado o si la cuenta fue desactivada.
    """
    base_user = None
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        from utils_jwt import verify_token
        u = verify_token(auth_header)
        if u:
            base_user = {
                "id_usuario": u.get("id_usuario") or u.get("sub") or u.get("user_id"),
                "nombre": u.get("nombre") or u.get("username") or "Usuario",
                "username": u.get("username") or u.get("nombre") or "Usuario",
                "rol": (u.get("rol") or u.get("role") or "ASESOR").upper()
            }
    elif "user_id" in session:
        base_user = {
            "id_usuario": session.get("user_id"),
            "nombre": session.get("user_name") or "Usuario",
            "username": session.get("username") or session.get("user_name") or "Usuario",
            "rol": str(session.get("user_role") or session.get("rol") or "ASESOR").upper()
        }

    if not base_user:
        return None

    permisos_raw = None
    db_row = _fetch_db_user_state(base_user.get("id_usuario"))
    if db_row is not None:
        if not db_row.get("activo"):
            return None
        base_user["rol"] = str(db_row.get("rol") or base_user["rol"]).upper()
        base_user["nombre"] = db_row.get("nombre") or base_user["nombre"]
        base_user["username"] = db_row.get("nombre") or base_user["username"]
        base_user["email"] = db_row.get("email")
        permisos_raw = db_row.get("permisos_json")

    permisos = resolve_user_permissions(base_user["rol"], permisos_raw)
    rol_up = base_user["rol"]

    return {
        **base_user,
        "sub": str(base_user.get("id_usuario") or ""),
        "role": rol_up,
        "rol": rol_up,
        "user_role": rol_up,
        "user_name": base_user["nombre"],
        "permisos": permisos
    }


def has_permission(user, perm_id):
    """Retorna True si el usuario es ADMIN o tiene perm_id en tabs o acciones."""
    if not user:
        return False
    rol_up = str(user.get("rol") or user.get("role") or user.get("user_role") or "").upper()
    if rol_up == "ADMIN":
        return True
    perms = user.get("permisos")
    if not perms:
        perms = resolve_user_permissions(rol_up, user.get("permisos_json"))
    tabs = perms.get("tabs") or []
    acciones = perms.get("acciones") or []
    return perm_id in tabs or perm_id in acciones


def has_any_permission(user, perm_ids):
    """Retorna True si el usuario cumple al menos uno de los permisos en perm_ids."""
    if not user:
        return False
    if str(user.get("rol") or user.get("role") or user.get("user_role") or "").upper() == "ADMIN":
        return True
    return any(has_permission(user, p) for p in (perm_ids or []))
