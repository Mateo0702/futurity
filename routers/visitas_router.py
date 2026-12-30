from io import BytesIO
import os
import secrets
from flask import Blueprint, request, redirect, url_for, session, jsonify, flash, send_file
from db_config import get_db_connection
from utils import normalizar_horario_texto, parsear_informacion_tecnica
from datetime import date, datetime
from checklist_utils import (
    serializar_fila,
    get_parametros_operativos,
    parse_checklist_json,
    enviar_alerta_telegram,
    calcular_semaforo_checklist,
)
from checklist_pdf import generar_checklist_pdf_bytes

visitas_bp = Blueprint('visitas', __name__)

def obtener_usuario_visitas():
    token = request.headers.get('Authorization')
    raw_tok = None
    if token and token.startswith("Bearer "):
        raw_tok = token
    elif request.args.get('token'):
        raw_tok = f"Bearer {request.args.get('token')}"
    if raw_tok:
        from utils_jwt import verify_token
        user = verify_token(raw_tok)
        if user:
            return {
                'id_usuario': user.get('sub') or user.get('id_usuario'),
                'user_name': user.get('username') or user.get('nombre'),
                'user_role': user.get('role') or user.get('rol')
            }
    if 'user_id' in session:
        return {
            'id_usuario': session['user_id'],
            'user_name': session.get('user_name'),
            'user_role': session.get('user_role')
        }
    return None

@visitas_bp.route('/api/visitas', methods=['POST'])
def registrar_visita():
    # Protección de sesión y rol
    if 'user_id' not in session:
        return redirect(url_for('login'))
    if session.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'ATC_AUDITOR']:
        flash('No tienes permiso para registrar visitas.', 'danger')
        return redirect(url_for('dashboard'))

    try:
        creado_por = session['user_name']

        fecha_programada = request.form.get('fecha_programada', '').strip()
        
        # VALIDACIÓN: Formato de fecha y existencia real en el calendario
        try:
            from datetime import datetime
            datetime.strptime(fecha_programada, '%Y-%m-%d')
        except (ValueError, TypeError):
            flash(f'La fecha programada "{fecha_programada}" no es válida.', 'danger')
            return redirect(url_for('dashboard'))
        
        # VALIDACIÓN: No permitir crear visitas en el pasado
        if fecha_programada < str(date.today()):
            return jsonify({
                "status": "error", 
                "message": "❌ Error: La fecha de la visita no puede ser anterior al día de hoy."
            }), 400
            
        preferencia = request.form.get('preferencia_horaria')
        prioridad = request.form.get('prioridad', 'MEDIA')
        tecnico_principal = request.form.get('tecnico_asignado') or None
        tecnico_apoyo = request.form.get('tecnico_apoyo') or None
        empresa = request.form.get('empresa')
        contrato = request.form.get('contrato')
        cliente = request.form.get('cliente')
        telefonos = request.form.get('telefonos')
        sector = request.form.get('sector')
        
        dir_texto = request.form.get('direccion', '')
        lat = request.form.get('latitud', '').strip()
        lon = request.form.get('longitud', '').strip()
        direccion_completa = f"{dir_texto} ({lat}, {lon})" if lat and lon else dir_texto
        
        try:
            lat_val = float(lat) if lat else None
        except ValueError:
            lat_val = None
        try:
            lon_val = float(lon) if lon else None
        except ValueError:
            lon_val = None
        
        servicio = request.form.get('servicio')
        velocidad_mbps = request.form.get('velocidad_mbps')
        velocidad_mbps = int(velocidad_mbps) if velocidad_mbps and velocidad_mbps.isdigit() else None
        problema = request.form.get('problema')
        observacion_callcenter = request.form.get('observacion_callcenter')
        
        # Nuevos campos de instalación
        es_instalacion = int(request.form.get('es_instalacion', 0))
        producto = request.form.get('producto') or None
        tipo_instalacion = request.form.get('tipo_instalacion') or None
        vendedor = request.form.get('vendedor') or None
        recibido_coordinacion = request.form.get('recibido_coordinacion') or None
        if recibido_coordinacion == '':
            recibido_coordinacion = None
        
        # Recopilar la información técnica por partes (Opcional)
        info_parts = []
        info_caja = request.form.get('info_caja', '').strip()
        info_hilo = request.form.get('info_hilo', '').strip()
        info_ip = request.form.get('info_ip', '').strip()
        info_vlan = request.form.get('info_vlan', '').strip()
        info_usr = request.form.get('info_usr', '').strip()
        info_pas = request.form.get('info_pas', '').strip()
        
        if info_caja: info_parts.append(f"CAJA: {info_caja}")
        if info_hilo: info_parts.append(f"HILO: {info_hilo}")
        if info_ip: info_parts.append(f"IP: {info_ip}")
        if info_vlan: info_parts.append(f"VLAN: {info_vlan}")
        if info_usr: info_parts.append(f"USR: {info_usr}")
        if info_pas: info_parts.append(f"PAS: {info_pas}")
        
        informacion_tecnico = "\n".join(info_parts)
 
        # --- AQUÍ CONVERTIMOS EL TEXTO A MINUTOS PARA EL OPTIMIZADOR ---
        ventana_inicio, ventana_fin = normalizar_horario_texto(preferencia)
 
        # 1. Consultar el turno o restricción del técnico
        if tecnico_principal and preferencia:
            preferencia_horaria = preferencia.lower()
            conexion_val = get_db_connection()
            if conexion_val:
                cursor_val = conexion_val.cursor(dictionary=True)
                cursor_val.execute("SELECT turno FROM tecnicos WHERE nombre = %s", (tecnico_principal,))
                tecnico_info = cursor_val.fetchone()
                
                if tecnico_info and tecnico_info.get('turno'):
                    turno_tecnico = tecnico_info['turno'] # 'MAÑANA' o 'TARDE'
                    
                    # 2. VALIDACIÓN CRÍTICA: Detectar el choque de horarios
                    if turno_tecnico == 'TARDE' and ('mañana' in preferencia_horaria or 'manana' in preferencia_horaria):
                        cursor_val.close()
                        conexion_val.close()
                        return jsonify({
                            "status": "error", 
                            "message": f"❌ Error: {tecnico_principal} trabaja en la TARDE. No puedes asignarle una visita de la MAÑANA."
                        }), 400
                        
                    if turno_tecnico == 'MAÑANA' and 'tarde' in preferencia_horaria:
                        cursor_val.close()
                        conexion_val.close()
                        return jsonify({
                            "status": "error", 
                            "message": f"❌ Error: {tecnico_principal} trabaja en la MAÑANA. No puedes asignarle una visita de la TARDE."
                        }), 400
                
                cursor_val.close()
                conexion_val.close()
 
        conexion = get_db_connection()
        cursor = conexion.cursor()
 
        # Protección contra doble clic / duplicación inmediata (< 30 segundos)
        cursor_check = conexion.cursor(dictionary=True)
        cursor_check.execute("""
            SELECT id_visita FROM visitas_tecnicas
            WHERE cliente = %s 
              AND (contrato = %s OR (contrato IS NULL AND %s IS NULL))
              AND problema = %s 
              AND fecha_programada = %s 
              AND fecha_registro >= DATE_SUB(NOW(), INTERVAL 30 SECOND)
            ORDER BY id_visita DESC
            LIMIT 1
        """, (cliente, contrato, contrato, problema, fecha_programada))
        duplicado_reciente = cursor_check.fetchone()
        cursor_check.close()
        if duplicado_reciente:
            return jsonify({
                "status": "success",
                "message": "Visita ya registrada previamente.",
                "id_visita": duplicado_reciente['id_visita']
            }), 200

        token_rastreo_nuevo = secrets.token_hex(16)
        query = """
            INSERT INTO visitas_tecnicas 
            (creado_por, tecnico_principal, tecnico_apoyo, fecha_programada, preferencia_horaria, horario_comprometido,
            empresa, contrato, cliente, telefonos, sector, direccion, 
            servicio, velocidad_mbps, problema, observacion_callcenter, informacion_tecnico, 
            ventana_inicio_min, ventana_fin_min, estado, prioridad,
            es_instalacion, producto, tipo_instalacion, vendedor, recibido_coordinacion,
            latitud, longitud, token_rastreo)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'PENDIENTE', %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """ 
        valores = (
            creado_por, tecnico_principal, tecnico_apoyo, fecha_programada, preferencia, preferencia,
            empresa, contrato, cliente, telefonos, sector, direccion_completa,
            servicio, velocidad_mbps, problema, observacion_callcenter, informacion_tecnico,
            ventana_inicio, ventana_fin, prioridad,
            es_instalacion, producto, tipo_instalacion, vendedor, recibido_coordinacion,
            lat_val, lon_val, token_rastreo_nuevo
        )
        
        cursor.execute(query, valores)
        conexion.commit() 
        
        return redirect(url_for('dashboard'))

    except Exception as e:
        return f"Error al guardar en BD: {e}"
    finally:
        if 'conexion' in locals() and conexion.is_connected():
            cursor.close()
            conexion.close()

# Dejamos aquí tu ruta de búsqueda de cliente para el autocompletado (Soporta Cédula y Contrato)
@visitas_bp.route('/api/cliente/<contrato>', methods=['GET'])
def buscar_cliente(contrato):
    conexion = get_db_connection()
    if not conexion:
        return jsonify({"error": "Sin conexión"}), 500
        
    try:
        cursor = conexion.cursor(dictionary=True)
        query_val = contrato.strip()
        empresa = request.args.get('empresa', '').strip().upper()

        from utils import MAPEO_NODOS
        query_base = """
            SELECT contrato, cedula, empresa, nombre_cliente, zona, telefono1, telefono2, telefono3,
                   COALESCE(direccion, '') AS direccion, producto, velocidad_mbps, ip_cliente, ip_nodo,
                   numero_serie, estado, forma_pago, total_mensual, antiguedad, fecha_instalacion,
                   modelo_ont, router_principal, router_secundario, tipo_mesh,
                   cantidad_routers, modo_acceso
            FROM directorio_clientes 
        """

        is_cedula = len(query_val) >= 10 and query_val.isdigit()

        if is_cedula:
            cursor.execute(query_base + " WHERE cedula = %s", (query_val,))
            rows = cursor.fetchall()
            if empresa and len(rows) > 1:
                empresa_rows = [r for r in rows if (r.get('empresa') or '').upper() == empresa]
                if empresa_rows:
                    rows = empresa_rows
        else:
            if empresa == 'FIBRACOM':
                target = query_val if query_val.upper().endswith('F') else (query_val + 'F')
                alt_target = query_val[:-1] if query_val.upper().endswith('F') else query_val
            elif empresa == 'SERVICABLE':
                target = query_val[:-1] if query_val.upper().endswith('F') else query_val
                alt_target = query_val if query_val.upper().endswith('F') else (query_val + 'F')
            else:
                target = query_val
                alt_target = (query_val + 'F') if not query_val.upper().endswith('F') else query_val[:-1]

            # 1. Búsqueda exacta por contrato
            cursor.execute(query_base + " WHERE contrato = %s", (target,))
            rows = cursor.fetchall()

            # 2. Si no se encontró por contrato exacto, probar variante (con o sin F)
            if not rows and alt_target != target:
                cursor.execute(query_base + " WHERE contrato = %s", (alt_target,))
                rows = cursor.fetchall()

            # 3. Si aún no se encuentra, probar por cédula
            if not rows:
                cursor.execute(query_base + " WHERE cedula = %s", (query_val,))
                rows = cursor.fetchall()

        def format_cliente_payload(row):
            tel1 = str(row['telefono1']).strip() if row.get('telefono1') else ""
            if tel1.endswith('.0') or tel1.endswith(',0'): tel1 = tel1[:-2]
            if tel1.lower() in ['nan', 'none']: tel1 = ""

            tel2 = str(row['telefono2']).strip() if row.get('telefono2') else ""
            if tel2.endswith('.0') or tel2.endswith(',0'): tel2 = tel2[:-2]
            if tel2.lower() in ['nan', 'none']: tel2 = ""

            tel3 = str(row['telefono3']).strip() if row.get('telefono3') else ""
            if tel3.endswith('.0') or tel3.endswith(',0'): tel3 = tel3[:-2]
            if tel3.lower() in ['nan', 'none']: tel3 = ""

            tels = [t for t in [tel1, tel2, tel3] if t]
            telefonos = " / ".join(dict.fromkeys(tels))

            return {
                "contrato": row['contrato'],
                "cedula": row.get('cedula') or "",
                "empresa": row.get('empresa') or "SERVICABLE",
                "cliente": row['nombre_cliente'],
                "zona_excel": row['zona'] or "",
                "telefonos": telefonos,
                "direccion": row['direccion'] or "",
                "producto": row.get('producto') or "",
                "velocidad_mbps": row.get('velocidad_mbps'),
                "ip_cliente": row.get('ip_cliente') or "",
                "ip_nodo": row.get('ip_nodo') or "",
                "nodo_nombre": MAPEO_NODOS.get(row.get('ip_nodo'), row.get('ip_nodo')),
                "modelo_ont": row.get('modelo_ont'),
                "router_principal": row.get('router_principal'),
                "router_secundario": row.get('router_secundario'),
                "tipo_mesh": row.get('tipo_mesh'),
                "cantidad_routers": row.get('cantidad_routers') or 1,
                "modo_acceso": row.get('modo_acceso'),
                "numero_serie": row.get('numero_serie') or "",
                "estado": row.get('estado') or "Activo",
                "total_mensual": float(row['total_mensual']) if row.get('total_mensual') is not None else None
            }


        if len(rows) > 1:
            # Multi-contrato detectado para esta Cédula
            contratos_list = [format_cliente_payload(r) for r in rows]
            return jsonify({
                "status": "multi_contrato",
                "total": len(contratos_list),
                "contratos": contratos_list,
                "cliente": contratos_list[0]['cliente'],
                "zona_excel": contratos_list[0]['zona_excel'],
                "telefonos": contratos_list[0]['telefonos'],
                "direccion": contratos_list[0]['direccion']
            })
        elif len(rows) == 1:
            payload = format_cliente_payload(rows[0])
            payload["status"] = "success"
            return jsonify(payload)
        else:
            return jsonify({"status": "not_found", "error": "No encontrado"}), 404
            
    except Exception as e:
        return jsonify({"status": "error", "error": str(e)}), 500
    finally:
        if 'conexion' in locals() and conexion.is_connected():

            cursor.close()

def _is_coordinar_pref(pref):
    raw = str(pref or '').strip().lower()
    return (not raw) or any(k in raw for k in ('coordinar', 'flexible', 'cualquier', 'sin horario'))


@visitas_bp.route('/api/visitas/reagendar/<int:id_visita>', methods=['POST'])
def reagendar_visita(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    if usuario.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'AUDITOR', 'ATC_AUDITOR', 'SUPERVISOR_ATC']:
        return jsonify({"status": "error", "message": "No tienes permiso para reagendar visitas."}), 403

    payload = request.get_json(silent=True) or {}
    def _get_param(key, default=''):
        val = payload.get(key) if key in payload else request.form.get(key, default)
        return str(val).strip() if val is not None else default

    nueva_fecha = _get_param('nueva_fecha', '')

    # VALIDACIÓN: Formato de fecha y existencia real en el calendario
    try:
        from datetime import datetime
        datetime.strptime(nueva_fecha, '%Y-%m-%d')
    except (ValueError, TypeError):
        return jsonify({"status": "error", "message": f'La fecha de reagendamiento "{nueva_fecha}" no es válida.'}), 400

    nueva_prioridad = _get_param('nueva_prioridad', '') or None
    observacion_adicional = _get_param('observacion_reagendado', '')
    nueva_preferencia = _get_param('nueva_preferencia_horaria', '')
    nuevo_tecnico = _get_param('nuevo_tecnico', '') or 'NO TECNICO'

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        # 1. Obtener la visita original con todos sus datos
        cursor.execute("SELECT * FROM visitas_tecnicas WHERE id_visita = %s", (id_visita,))
        original = cursor.fetchone()
        if not original:
            return jsonify({"status": "error", "message": "La visita a reagendar no fue encontrada."}), 404

        # 2. Calcular horario y compromiso para la nueva visita
        pref_final = nueva_preferencia if nueva_preferencia else (original.get('preferencia_horaria') or 'COORDINAR')
        if _is_coordinar_pref(pref_final):
            pref_final = 'COORDINAR'
            v_ini_final, v_fin_final = 480, 1080
            comprometido_final = None
        else:
            v_ini_final, v_fin_final = normalizar_horario_texto(pref_final)
            comprometido_final = pref_final

        # Si el técnico viene como vacío, usar NO TECNICO
        if not nuevo_tecnico or nuevo_tecnico.upper() in ('SIN ASIGNAR', 'AUTO'):
            nuevo_tecnico = 'NO TECNICO'

        # 3. Actualizar la visita original (se queda en el día actual pero con estado REAGENDADA)
        nota_reagenda = f" | REAGENDADO al {nueva_fecha} ({pref_final}): {observacion_adicional}" if observacion_adicional else f" | REAGENDADO al {nueva_fecha} ({pref_final})"
        obs_call_original = (original['observacion_callcenter'] or "") + nota_reagenda
        token_heredado = original.get('token_rastreo') or secrets.token_hex(16)
        hist_original = _append_historial_movimiento(
            original.get('historial_movimientos'),
            usuario,
            f"Reagendada al {nueva_fecha} ({pref_final}, {nuevo_tecnico})" + (f" · Motivo: {observacion_adicional}" if observacion_adicional else "")
        )

        cursor.execute("""
            UPDATE visitas_tecnicas
            SET estado = 'REAGENDADA',
                observacion_callcenter = %s,
                tecnico_principal = 'NO TECNICO',
                tecnico_apoyo = NULL,
                token_rastreo = NULL,
                historial_movimientos = %s
            WHERE id_visita = %s
        """, (obs_call_original, hist_original, id_visita))

        # 4. Crear nueva visita para la fecha elegida (manteniendo traza limpia de historial)
        prioridad_final = nueva_prioridad if nueva_prioridad else original['prioridad']
        hist_nueva = _append_historial_movimiento(
            '',
            usuario,
            f"Reagendada desde #{id_visita} ({original.get('fecha_programada')} {original.get('preferencia_horaria') or 'Sin horario'}) → {nueva_fecha} ({pref_final}, {nuevo_tecnico})"
        )

        cursor.execute("""
            INSERT INTO visitas_tecnicas (
                creado_por, tecnico_principal, tecnico_apoyo, fecha_programada, preferencia_horaria, horario_comprometido,
                empresa, contrato, cliente, telefonos, sector, direccion,
                servicio, velocidad_mbps, problema, observacion_callcenter, informacion_tecnico,
                ventana_inicio_min, ventana_fin_min, estado, prioridad,
                es_instalacion, producto, tipo_instalacion, vendedor, recibido_coordinacion,
                latitud, longitud, token_rastreo, historial_movimientos
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'PENDIENTE', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            original['creado_por'], nuevo_tecnico, None, nueva_fecha, pref_final, comprometido_final,
            original['empresa'], original['contrato'], original['cliente'], original['telefonos'], original['sector'], original['direccion'],
            original['servicio'], original['velocidad_mbps'], original['problema'], obs_call_original, original['informacion_tecnico'],
            v_ini_final, v_fin_final, prioridad_final,
            original['es_instalacion'], original['producto'], original['tipo_instalacion'], original['vendedor'], original['recibido_coordinacion'],
            original['latitud'], original['longitud'], token_heredado, hist_nueva
        ))
        id_visita_nueva = cursor.lastrowid

        conexion.commit()
        return jsonify({
            "status": "success",
            "message": "Visita reagendada con éxito.",
            "visita_nueva": {
                "id_visita": id_visita_nueva,
                "fecha_programada": nueva_fecha,
                "preferencia_horaria": pref_final,
                "tecnico_principal": nuevo_tecnico,
                "prioridad": prioridad_final,
                "token_rastreo": token_heredado
            }
        })
    except Exception as e:
        conexion.rollback()
        print(f"Error al reagendar: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()

@visitas_bp.route('/api/visitas/<int:id_visita>/cancelar', methods=['POST'])
def cancelar_visita(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    if usuario.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'AUDITOR', 'ATC_AUDITOR', 'SUPERVISOR_ATC']:
        return jsonify({"status": "error", "message": "No tienes permiso para cancelar visitas."}), 403
    
    estado_cancelacion = request.form.get('estado_cancelacion')
    motivo = request.form.get('motivo')
    
    if estado_cancelacion == 'SOLVENTADA_OTRO_DEP':
        estado_cancelacion = 'SOLVENTADA_REMOTA'
        motivo = f"SOLVENTADO POR OTRO DEPARTAMENTO. {motivo}" if motivo else "SOLVENTADO POR OTRO DEPARTAMENTO"
    
    conexion = get_db_connection()
    cursor = conexion.cursor()
    try:
        # Guardamos el motivo, cambiamos estado y quitamos al técnico asignado
        query = """
            UPDATE visitas_tecnicas 
            SET estado = %s, resolucion_final = %s, tecnico_principal = 'NO TECNICO' 
            WHERE id_visita = %s
        """
        cursor.execute(query, (estado_cancelacion, motivo, id_visita))
        conexion.commit()
        return jsonify({"status": "success", "message": "Visita cerrada/cancelada exitosamente."})
    except Exception as e:
        print(f"Error al cancelar: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()

def _append_historial_movimiento(old_hist, usuario, texto):
    from datetime import datetime
    ts = datetime.now().strftime('%H:%M')
    autor = (usuario or {}).get('user_name') or (usuario or {}).get('nombre') or 'Asesor'
    linea = f"[{ts} · {autor}] {texto}"
    lineas = [l for l in str(old_hist or '').splitlines() if l.strip()]
    lineas.append(linea)
    return "\n".join(lineas[-15:])


@visitas_bp.route('/api/visitas/<int:id_visita>/reasignar', methods=['POST'])
def reasignar_tecnicos(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    if usuario.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'AUDITOR', 'ATC_AUDITOR', 'SUPERVISOR_ATC']:
        return jsonify({"status": "error", "message": "No tienes permiso para reasignar técnicos."}), 403
    
    nuevo_principal = request.form.get('tecnico_principal')
    nuevo_apoyo = request.form.get('tecnico_apoyo') or None # Puede ir vacío
    hora_inicio_apoyo = request.form.get('hora_inicio_apoyo')
    preferencia_horaria = request.form.get('preferencia_horaria')
    ventana_inicio_min = request.form.get('ventana_inicio_min')
    ventana_fin_min = request.form.get('ventana_fin_min')
    
    conexion = get_db_connection()
    cursor = conexion.cursor()
    try:
        cursor.execute("""
            SELECT estado, preferencia_horaria, hora_inicio_apoyo, horario_comprometido, historial_movimientos, tecnico_principal
            FROM visitas_tecnicas WHERE id_visita = %s
        """, (id_visita,))
        row_vis = cursor.fetchone()
        if not row_vis:
            return jsonify({"status": "error", "message": "Visita no encontrada."}), 404
        if row_vis and str(row_vis[0] or '').upper() == 'FINALIZADA':
            return jsonify({"status": "error", "message": "No se puede mover ni reasignar una visita que ya está FINALIZADA."}), 400

        old_pref = str(row_vis[1] or '')
        old_h_apoyo = str(row_vis[2] or '')
        old_comprometido = str(row_vis[3] or '').strip()
        old_hist = str(row_vis[4] or '')
        old_principal = str(row_vis[5] or '')

        campos = ["tecnico_principal = %s", "tecnico_apoyo = %s"]
        valores = [nuevo_principal, nuevo_apoyo]

        # Si aún no existía horario_comprometido guardado, capturar el horario previo antes de sobrescribir
        if not old_comprometido and old_pref.strip():
            campos.append("horario_comprometido = %s")
            valores.append(old_pref.strip())

        # Manejo persistente de hora_inicio_apoyo
        if nuevo_apoyo:
            if hora_inicio_apoyo is not None and hora_inicio_apoyo.strip():
                h_clean = hora_inicio_apoyo.strip()
                campos.append("hora_inicio_apoyo = %s")
                valores.append(h_clean)
            elif preferencia_horaria:
                import re
                m_apoyo = re.search(r'(?:refuerzo|apoyo).*?(?:(?:desde|a\s+partir\s+de)\s*(?:las?)?|a\s+las?|inicia(?:\s+a)?|:)?\s*(\d{1,2}(?:[:hH]\d{2})?)', preferencia_horaria, re.IGNORECASE)
                if m_apoyo:
                    campos.append("hora_inicio_apoyo = %s")
                    valores.append(m_apoyo.group(1).replace('h', ':').replace('H', ':'))
            elif old_h_apoyo:
                campos.append("hora_inicio_apoyo = %s")
                valores.append(old_h_apoyo)
        else:
            campos.append("hora_inicio_apoyo = NULL")

        pref_final = old_pref
        if preferencia_horaria is not None and preferencia_horaria.strip():
            pref_final = preferencia_horaria.strip()
            # Si tiene apoyo con hora y la preferencia enviada no la contiene, preservarla
            if nuevo_apoyo:
                import re
                has_apoyo_tag = bool(re.search(r'\((?:apoyo|refuerzo)[^)]*\)', pref_final, re.IGNORECASE))
                if not has_apoyo_tag:
                    h_to_use = (hora_inicio_apoyo.strip() if hora_inicio_apoyo and hora_inicio_apoyo.strip() else None) or (old_h_apoyo if old_h_apoyo else None)
                    if not h_to_use:
                        m_old = re.search(r'(?:refuerzo|apoyo).*?(?:(?:desde|a\s+partir\s+de)\s*(?:las?)?|a\s+las?|inicia(?:\s+a)?|:)?\s*(\d{1,2}(?:[:hH]\d{2})?)', old_pref, re.IGNORECASE)
                        if m_old:
                            h_to_use = m_old.group(1).replace('h', ':').replace('H', ':')
                    if h_to_use:
                        pref_final = f"{pref_final} (Apoyo desde las {h_to_use})"

            campos.append("preferencia_horaria = %s")
            valores.append(pref_final)
        
        if ventana_inicio_min is not None and str(ventana_inicio_min).isdigit() and int(ventana_inicio_min) > 0:
            campos.append("ventana_inicio_min = %s")
            valores.append(int(ventana_inicio_min))
        
        if ventana_fin_min is not None and str(ventana_fin_min).isdigit() and int(ventana_fin_min) > 0:
            campos.append("ventana_fin_min = %s")
            valores.append(int(ventana_fin_min))

        # Registrar bitácora si cambió horario o técnico principal
        cambios_log = []
        if pref_final and pref_final != old_pref:
            cambios_log.append(f"Horario: {old_pref or 'Sin horario'} → {pref_final}")
        if nuevo_principal and nuevo_principal != old_principal:
            cambios_log.append(f"Técnico: {old_principal or 'Sin asignar'} → {nuevo_principal}")
        if cambios_log:
            nuevo_hist = _append_historial_movimiento(old_hist, usuario, " | ".join(cambios_log))
            campos.append("historial_movimientos = %s")
            valores.append(nuevo_hist)

        valores.append(id_visita)
        query = f"UPDATE visitas_tecnicas SET {', '.join(campos)} WHERE id_visita = %s"
        cursor.execute(query, tuple(valores))
        conexion.commit()
        return jsonify({"status": "success", "message": "Visita y técnicos actualizados exitosamente."})
    except Exception as e:
        print(f"Error al reasignar: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/visitas/<int:id_visita>/restaurar_horario', methods=['POST'])
def restaurar_horario_visita(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    if usuario.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'AUDITOR', 'ATC_AUDITOR', 'SUPERVISOR_ATC']:
        return jsonify({"status": "error", "message": "No tienes permiso para restaurar horarios."}), 403

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute("""
            SELECT id_visita, estado, preferencia_horaria, horario_comprometido,
                   tecnico_apoyo, hora_inicio_apoyo, historial_movimientos
            FROM visitas_tecnicas
            WHERE id_visita = %s
        """, (id_visita,))
        visita = cursor.fetchone()
        if not visita:
            return jsonify({"status": "error", "message": "Visita no encontrada."}), 404
        if str(visita.get('estado') or '').upper() == 'FINALIZADA':
            return jsonify({"status": "error", "message": "No se puede restaurar una visita que ya está FINALIZADA."}), 400

        comprometido = str(visita.get('horario_comprometido') or '').strip()
        if not comprometido:
            return jsonify({"status": "error", "message": "Esta visita no tiene un horario pactado previo guardado."}), 400

        from utils import normalizar_horario_texto
        v_ini, v_fin = normalizar_horario_texto(comprometido)

        pref_restaurada = comprometido
        if visita.get('tecnico_apoyo') and visita.get('hora_inicio_apoyo'):
            import re
            if not re.search(r'\((?:apoyo|refuerzo)[^)]*\)', pref_restaurada, re.IGNORECASE):
                pref_restaurada = f"{pref_restaurada} (Apoyo desde las {visita['hora_inicio_apoyo']})"

        old_pref = str(visita.get('preferencia_horaria') or '')
        nuevo_hist = _append_historial_movimiento(
            visita.get('historial_movimientos'),
            usuario,
            f"Restaurado a horario pactado: {old_pref} → {pref_restaurada}"
        )

        cursor.execute("""
            UPDATE visitas_tecnicas
            SET preferencia_horaria = %s,
                ventana_inicio_min = %s,
                ventana_fin_min = %s,
                historial_movimientos = %s
            WHERE id_visita = %s
        """, (pref_restaurada, v_ini, v_fin, nuevo_hist, id_visita))
        conexion.commit()

        return jsonify({
            "status": "success",
            "preferencia_horaria": pref_restaurada,
            "ventana_inicio_min": v_ini,
            "ventana_fin_min": v_fin,
            "message": f"Horario restaurado al pactado con el cliente ({comprometido})."
        })
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()

@visitas_bp.route('/api/cronograma/alerta_telegram', methods=['POST'])
def alerta_telegram_cronograma():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    
    data = request.get_json(silent=True) or request.form
    mensaje = data.get('mensaje') or ''
    
    # Preparación para bot de Telegram
    bot_token = os.environ.get('TELEGRAM_BOT_TOKEN')
    chat_id = os.environ.get('TELEGRAM_CHAT_ID_OPERACIONES') or os.environ.get('TELEGRAM_CHAT_ID')

    if bot_token and chat_id and mensaje:
        try:
            import requests
            url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
            r = requests.post(url, json={"chat_id": chat_id, "text": mensaje, "parse_mode": "Markdown"}, timeout=5)
            if r.status_code == 200:
                return jsonify({"status": "success", "message": "Alerta enviada al grupo de Telegram con éxito."})
            return jsonify({"status": "warning", "message": f"Telegram respondió con código {r.status_code}"})
        except Exception as e:
            return jsonify({"status": "warning", "message": f"Error al conectar con Telegram: {e}"})

    return jsonify({
        "status": "success",
        "message": "Alerta registrada en Centro de Comando (Modo Prueba: Telegram simulado)."
    })

@visitas_bp.route('/api/visitas/crear_cambio_fo', methods=['POST'])
def crear_cambio_fo():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
        
    creado_por = usuario.get('user_name') or 'Call Center'
    contrato = request.form.get('contrato')
    cliente = request.form.get('cliente')
    empresa = request.form.get('empresa', 'SERVICABLE')
    servicio = request.form.get('servicio', 'INTERNET_GPON')
    velocidad_mbps = request.form.get('velocidad_mbps') or None
    sector = request.form.get('sector')
    direccion = request.form.get('direccion')
    telefonos = request.form.get('telefonos')
    latitud = request.form.get('latitud') or None
    longitud = request.form.get('longitud') or None
    
    fecha_programada = request.form.get('fecha_programada')
    preferencia_horaria = request.form.get('preferencia_horaria') or 'COORDINAR'
    tecnico_principal = request.form.get('tecnico_principal') or 'NO TECNICO'
    observacion_callcenter = request.form.get('observacion_callcenter') or 'Generado desde revisión técnica previo Cambio de FO'
    id_visita_origen = request.form.get('id_visita_origen')
    
    conexion = get_db_connection()
    cursor = conexion.cursor()
    try:
        token_fo = secrets.token_hex(16)
        query_insert = """
            INSERT INTO visitas_tecnicas (
                creado_por, tecnico_principal, fecha_programada, preferencia_horaria, horario_comprometido,
                empresa, contrato, cliente, telefonos, sector, direccion, servicio,
                velocidad_mbps, problema, observacion_callcenter, estado, prioridad,
                latitud, longitud, token_rastreo
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'CAMBIO DE FO', %s, 'PENDIENTE', 'ALTA', %s, %s, %s
            )
        """
        cursor.execute(query_insert, (
            f"CC. {creado_por}" if not creado_por.startswith("CC.") else creado_por,
            tecnico_principal,
            fecha_programada,
            preferencia_horaria,
            preferencia_horaria,
            empresa,
            contrato,
            cliente,
            telefonos,
            sector,
            direccion,
            servicio,
            velocidad_mbps,
            f"[CAMBIO DE FO PROGRAMADO] {observacion_callcenter}",
            latitud,
            longitud,
            token_fo
        ))
        
        if id_visita_origen:
            query_update_orig = """
                UPDATE visitas_tecnicas 
                SET resolucion_final = CONCAT(COALESCE(resolucion_final, ''), ' [Cambio de FO Agendado]')
                WHERE id_visita = %s
            """
            cursor.execute(query_update_orig, (id_visita_origen,))
            
        conexion.commit()
        return jsonify({"status": "ok", "message": "Visita de Cambio de FO programada exitosamente."})
    except Exception as e:
        print(f"Error al crear visita Cambio de FO: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()
    return redirect(url_for('dashboard'))


# =============================================================================
# CRONOGRAMA GANTT: ALMUERZOS MOVIBLES Y EXTENSIÓN DE DURACIÓN EN PROGRESO
# =============================================================================

def _asegurar_tabla_almuerzos(cursor):
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS cronograma_almuerzos (
            id INT AUTO_INCREMENT PRIMARY KEY,
            fecha DATE NOT NULL,
            tecnico VARCHAR(120) NOT NULL,
            inicio_min INT NOT NULL DEFAULT 780,
            fin_min INT NOT NULL DEFAULT 840,
            oculto TINYINT(1) NOT NULL DEFAULT 0,
            actualizado_en DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uk_fecha_tecnico (fecha, tecnico)
        )
    """)

def _fmt_min_hhmm(minutos):
    h = int(minutos) // 60
    m = int(minutos) % 60
    return f"{h:02d}:{m:02d}"

def _parsear_rango_min_visita(v):
    import re
    pref = v.get('preferencia_horaria') or ''
    raw = str(pref).lower().strip()
    start_min, end_min = None, None
    has_range = False

    match = re.search(r'(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm)?\s*(?:-|a|hasta|\/)\s*(\d{1,2})(?:[:hH](\d{2}))?\s*(am|pm)?', raw)
    if match:
        h1 = int(match.group(1))
        m1 = int(match.group(2)) if match.group(2) else 0
        mod1 = (match.group(3) or '').lower()
        h2 = int(match.group(4))
        m2 = int(match.group(5)) if match.group(5) else 0
        mod2 = (match.group(6) or '').lower()
        if (mod1 == 'pm' or 'tarde' in raw) and h1 < 12 and not raw.startswith('12'):
            h1 += 12
        if (mod2 == 'pm' or h2 < h1 or (1 <= h2 <= 7 and h1 >= 8)) and h2 < 12:
            h2 += 12
        start_min = h1 * 60 + m1
        end_min = h2 * 60 + m2
        has_range = True
    else:
        single = re.search(r'(\d{1,2})(?:[:hH](\d{2}))?', raw)
        if single:
            h = int(single.group(1))
            m = int(single.group(2)) if single.group(2) else 0
            if ('pm' in raw or 'tarde' in raw) and h < 12:
                h += 12
            start_min = h * 60 + m
        elif 'mañana' in raw or 'manana' in raw:
            start_min, end_min = 9 * 60, 12 * 60
            has_range = True
        elif 'tarde' in raw:
            start_min, end_min = 14 * 60, 18 * 60
            has_range = True

    if not has_range and v.get('ventana_inicio_min') and int(v['ventana_inicio_min']) > 0:
        start_min = int(v['ventana_inicio_min'])
        if v.get('ventana_fin_min') and int(v['ventana_fin_min']) > start_min:
            end_min = int(v['ventana_fin_min'])

    if start_min is None:
        start_min = 8 * 60 + 30
    if end_min is None or end_min <= start_min:
        end_min = start_min + 90
    return start_min, end_min

@visitas_bp.route('/api/cronograma/almuerzos', methods=['GET'])
def obtener_almuerzos_cronograma():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401

    fecha = request.args.get('fecha') or date.today().isoformat()
    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        _asegurar_tabla_almuerzos(cursor)
        cursor.execute("""
            SELECT tecnico, inicio_min, fin_min, oculto
            FROM cronograma_almuerzos
            WHERE fecha = %s
        """, (fecha,))
        rows = cursor.fetchall()
        almuerzos = {}
        for r in rows:
            almuerzos[r['tecnico']] = {
                "inicio_min": int(r['inicio_min']),
                "fin_min": int(r['fin_min']),
                "oculto": bool(r['oculto'])
            }
        return jsonify({"status": "success", "almuerzos": almuerzos})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()

@visitas_bp.route('/api/cronograma/almuerzos', methods=['POST'])
def guardar_almuerzo_cronograma():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    if usuario.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'AUDITOR', 'ATC_AUDITOR', 'SUPERVISOR_ATC']:
        return jsonify({"status": "error", "message": "Sin permiso"}), 403

    data = request.get_json(silent=True) or request.form
    fecha = (data.get('fecha') or date.today().isoformat()).strip()
    tecnico = (data.get('tecnico') or '').strip()
    if not tecnico:
        return jsonify({"status": "error", "message": "Falta el nombre del técnico"}), 400

    oculto = 1 if str(data.get('oculto', '0')).lower() in ('1', 'true', 'yes', 'si') else 0
    inicio_min = int(data.get('inicio_min') or 780)
    fin_min = int(data.get('fin_min') or (inicio_min + 60))
    if fin_min <= inicio_min:
        fin_min = inicio_min + 60
    inicio_min = max(7 * 60, min(inicio_min, 20 * 60))
    fin_min = max(inicio_min + 30, min(fin_min, 21 * 60))

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de BD"}), 500
    cursor = conexion.cursor()
    try:
        _asegurar_tabla_almuerzos(cursor)
        cursor.execute("""
            INSERT INTO cronograma_almuerzos (fecha, tecnico, inicio_min, fin_min, oculto)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                inicio_min = VALUES(inicio_min),
                fin_min = VALUES(fin_min),
                oculto = VALUES(oculto)
        """, (fecha, tecnico, inicio_min, fin_min, oculto))
        conexion.commit()
        return jsonify({
            "status": "success",
            "almuerzo": {
                "fecha": fecha,
                "tecnico": tecnico,
                "inicio_min": inicio_min,
                "fin_min": fin_min,
                "oculto": bool(oculto)
            }
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()

@visitas_bp.route('/api/visitas/<int:id_visita>/extender_horario', methods=['POST'])
def extender_horario_visita(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    if usuario.get('user_role') not in ['ADMIN', 'ASESOR', 'CALIDAD', 'ATC', 'AUDITOR', 'ATC_AUDITOR', 'SUPERVISOR_ATC']:
        return jsonify({"status": "error", "message": "Sin permiso"}), 403

    data = request.get_json(silent=True) or request.form
    minutos_extra = data.get('minutos_extra')
    nuevo_fin_min_param = data.get('nuevo_fin_min')
    recorrer = str(data.get('recorrer_siguientes', '0')).lower() in ('1', 'true', 'yes', 'si')

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute("""
            SELECT id_visita, tecnico_principal, tecnico_apoyo, hora_inicio_apoyo, fecha_programada,
                   preferencia_horaria, horario_comprometido, historial_movimientos,
                   ventana_inicio_min, ventana_fin_min, estado
            FROM visitas_tecnicas
            WHERE id_visita = %s
        """, (id_visita,))
        visita = cursor.fetchone()
        if not visita:
            return jsonify({"status": "error", "message": "Visita no encontrada"}), 404

        start_min, old_end_min = _parsear_rango_min_visita(visita)

        if nuevo_fin_min_param is not None and str(nuevo_fin_min_param).strip() != '':
            new_end_min = int(float(nuevo_fin_min_param))
        elif minutos_extra is not None and str(minutos_extra).strip() != '':
            new_end_min = old_end_min + int(float(minutos_extra))
        else:
            return jsonify({"status": "error", "message": "Indica minutos_extra o nuevo_fin_min"}), 400

        # Redondear a múltiplos de 5/15 min y limitar dentro del cronograma (mín 30 min, máx 21:00)
        new_end_min = max(start_min + 30, min(new_end_min, 21 * 60))
        nueva_pref = f"{_fmt_min_hhmm(start_min)} - {_fmt_min_hhmm(new_end_min)}"

        # Preservar anotación de apoyo si existe
        if visita.get('tecnico_apoyo'):
            h_apoyo = (visita.get('hora_inicio_apoyo') or '').strip()
            if h_apoyo:
                nueva_pref = f"{nueva_pref} (Apoyo desde las {h_apoyo})"
            else:
                import re
                old_pref = str(visita.get('preferencia_horaria') or '')
                m_apoyo = re.search(r'(\((?:apoyo|refuerzo)[^)]*\))', old_pref, re.IGNORECASE)
                if m_apoyo:
                    nueva_pref = f"{nueva_pref} {m_apoyo.group(1)}"

        old_pref_txt = str(visita.get('preferencia_horaria') or '')
        comprometido_final = str(visita.get('horario_comprometido') or '').strip() or old_pref_txt or None
        nuevo_hist = _append_historial_movimiento(
            visita.get('historial_movimientos'),
            usuario,
            f"Duración ajustada: {old_pref_txt or 'Sin horario'} → {nueva_pref}"
        )

        cursor.execute("""
            UPDATE visitas_tecnicas
            SET preferencia_horaria = %s,
                horario_comprometido = %s,
                ventana_inicio_min = %s,
                ventana_fin_min = %s,
                historial_movimientos = %s
            WHERE id_visita = %s
        """, (nueva_pref, comprometido_final, start_min, new_end_min, nuevo_hist, id_visita))

        recorridas = 0
        if recorrer and new_end_min > old_end_min and visita.get('tecnico_principal'):
            cursor.execute("""
                SELECT id_visita, preferencia_horaria, ventana_inicio_min, ventana_fin_min, estado
                FROM visitas_tecnicas
                WHERE fecha_programada = %s
                  AND tecnico_principal = %s
                  AND id_visita != %s
                  AND estado IN ('PENDIENTE', 'ASIGNADA')
            """, (visita['fecha_programada'], visita['tecnico_principal'], id_visita))
            otras = cursor.fetchall()
            posteriores = []
            for o in otras:
                o_start, o_end = _parsear_rango_min_visita(o)
                if o_start >= start_min:
                    posteriores.append((o_start, o_end, o))
            posteriores.sort(key=lambda x: x[0])

            prev_end = new_end_min
            for o_start, o_end, o in posteriores:
                if o_start < prev_end:
                    dur = max(30, o_end - o_start)
                    shifted_start = prev_end
                    shifted_end = min(21 * 60, shifted_start + dur)
                    shifted_pref = f"{_fmt_min_hhmm(shifted_start)} - {_fmt_min_hhmm(shifted_end)}"
                    cursor.execute("""
                        UPDATE visitas_tecnicas
                        SET preferencia_horaria = %s,
                            ventana_inicio_min = %s,
                            ventana_fin_min = %s
                        WHERE id_visita = %s
                    """, (shifted_pref, shifted_start, shifted_end, o['id_visita']))
                    prev_end = shifted_end
                    recorridas += 1
                else:
                    prev_end = o_end

        conexion.commit()
        return jsonify({
            "status": "success",
            "preferencia_horaria": nueva_pref,
            "ventana_inicio_min": start_min,
            "ventana_fin_min": new_end_min,
            "recorridas": recorridas,
            "message": f"Horario actualizado a {nueva_pref}" + (f" ({recorridas} visita(s) recorrida(s))" if recorridas else "")
        })
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


def _merge_busy_intervals(intervals):
    if not intervals:
        return []
    ordered = sorted((int(s), int(e)) for s, e in intervals if int(e) > int(s))
    merged = [list(ordered[0])]
    for s, e in ordered[1:]:
        if s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return [(s, e) for s, e in merged]


def _compute_free_gaps(work_start, work_end, busy_intervals, min_dur):
    merged = _merge_busy_intervals(busy_intervals)
    gaps = []
    cursor_min = work_start
    for b_start, b_end in merged:
        if b_end <= work_start:
            continue
        if b_start >= work_end:
            break
        if b_start > cursor_min:
            gap_end = min(b_start, work_end)
            if gap_end - cursor_min >= min_dur:
                gaps.append((cursor_min, gap_end))
        cursor_min = max(cursor_min, b_end)
    if work_end - cursor_min >= min_dur:
        gaps.append((cursor_min, work_end))
    return gaps


def _build_discrete_slots(gaps, duracion_min, step=30):
    slots = []
    for g_start, g_end in gaps:
        # Alinear primer inicio al siguiente múltiplo de 30 min dentro del hueco
        start = ((g_start + step - 1) // step) * step if g_start % step != 0 else g_start
        while start + duracion_min <= g_end:
            end = start + duracion_min
            slots.append({
                "inicio_min": start,
                "fin_min": end,
                "rango": f"{_fmt_min_hhmm(start)} - {_fmt_min_hhmm(end)}"
            })
            start += step
    return slots


def _tech_matches_area(tec_area, area_norm):
    if area_norm in ('TODAS', 'TODOS', 'ALL'):
        return True
    t_area = str(tec_area or '').strip().upper()
    if area_norm == 'INSTALACIONES':
        return t_area in ('INSTALACIONES', 'MIXTO', '')
    return t_area in ('SOPORTE', 'MIXTO', '')


@visitas_bp.route('/api/visitas/disponibilidad', methods=['GET'])
def disponibilidad_fecha():
    """Calcula huecos libres por técnico y franjas disponibles para una fecha y duración dadas."""
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401

    from datetime import datetime, timedelta
    raw_fecha = (request.args.get('fecha') or '').strip()
    if not raw_fecha:
        raw_fecha = (date.today() + timedelta(days=1)).isoformat()
    try:
        datetime.strptime(raw_fecha, '%Y-%m-%d')
    except (ValueError, TypeError):
        return jsonify({"status": "error", "message": f'Fecha inválida: "{raw_fecha}"'}), 400

    area_norm = (request.args.get('area') or 'SOPORTE').strip().upper()
    try:
        duracion_min = max(30, min(int(float(request.args.get('duracion') or 60)), 240))
    except (ValueError, TypeError):
        duracion_min = 60

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        _asegurar_tabla_almuerzos(cursor)

        cursor.execute("""
            SELECT id_tecnico, nombre, turno, area_trabajo, COALESCE(NULLIF(placa_asignada_hoy, ''), placa_vehiculo, 'S/P') AS placa
            FROM tecnicos
            WHERE activo = 1 AND nombre NOT IN ('NO TECNICO', 'TECNOLOGIA')
            ORDER BY nombre ASC
        """)
        all_tecs = cursor.fetchall()
        tecs = [t for t in all_tecs if _tech_matches_area(t.get('area_trabajo'), area_norm)]

        cursor.execute("""
            SELECT id_visita, contrato, cliente, tecnico_principal, tecnico_apoyo, hora_inicio_apoyo,
                   preferencia_horaria, ventana_inicio_min, ventana_fin_min, estado
            FROM visitas_tecnicas
            WHERE fecha_programada = %s
              AND estado NOT IN ('CANCELADA', 'REAGENDADA', 'SOLVENTADA_REMOTA')
        """, (raw_fecha,))
        visitas_dia = cursor.fetchall()

        cursor.execute("""
            SELECT tecnico, inicio_min, fin_min, oculto
            FROM cronograma_almuerzos
            WHERE fecha = %s
        """, (raw_fecha,))
        lunches_map = {r['tecnico']: r for r in cursor.fetchall()}

        import re
        disponibilidad_tecnicos = []
        slots_index = {}  # rango -> {"inicio_min", "fin_min", "rango", "tecnicos": [...]}

        for t in tecs:
            nombre = (t.get('nombre') or '').strip()
            turno_up = str(t.get('turno') or 'COMPLETO').strip().upper()
            if turno_up in ('MAÑANA', 'MANANA'):
                work_start, work_end = 8 * 60, 13 * 60 + 30
            elif turno_up == 'TARDE':
                work_start, work_end = 13 * 60 + 30, 19 * 60
            else:
                work_start, work_end = 8 * 60 + 30, 18 * 60 + 30

            busy_visits = []
            visitas_asignadas = 0
            for v in visitas_dia:
                tp = (v.get('tecnico_principal') or '').strip()
                ta = (v.get('tecnico_apoyo') or '').strip()
                if tp != nombre and ta != nombre:
                    continue
                visitas_asignadas += 1
                if _is_coordinar_pref(v.get('preferencia_horaria')):
                    continue
                vs, ve = _parsear_rango_min_visita(v)
                if ta == nombre and tp != nombre and v.get('hora_inicio_apoyo'):
                    m_ap = re.search(r'(\d{1,2}):(\d{2})', str(v['hora_inicio_apoyo']))
                    if m_ap:
                        vs = max(vs, int(m_ap.group(1)) * 60 + int(m_ap.group(2)))
                if ve > vs:
                    busy_visits.append((vs, ve))

            # Bloque de almuerzo
            busy_all = list(busy_visits)
            lunch_row = lunches_map.get(nombre)
            if lunch_row:
                if not lunch_row.get('oculto'):
                    busy_all.append((int(lunch_row['inicio_min']), int(lunch_row['fin_min'])))
            elif turno_up not in ('MAÑANA', 'MANANA', 'TARDE'):
                morning_ends = [ve for vs, ve in busy_visits if vs < 14 * 60]
                if morning_ends:
                    l_start = max(12 * 60 + 30, max(morning_ends))
                else:
                    l_start = 12 * 60 + 30
                busy_all.append((l_start, l_start + 60))

            gaps = _compute_free_gaps(work_start, work_end, busy_all, duracion_min)
            slots = _build_discrete_slots(gaps, duracion_min, step=30)

            huecos_fmt = [
                {
                    "inicio_min": gs,
                    "fin_min": ge,
                    "duracion_min": ge - gs,
                    "label": f"{_fmt_min_hhmm(gs)} - {_fmt_min_hhmm(ge)}"
                }
                for gs, ge in gaps
            ]

            tec_info = {
                "id_tecnico": t['id_tecnico'],
                "nombre": nombre,
                "turno": turno_up,
                "area_trabajo": t.get('area_trabajo') or 'SOPORTE',
                "placa": t.get('placa') or 'S/P',
                "visitas_asignadas": visitas_asignadas,
                "huecos": huecos_fmt,
                "slots": slots
            }
            disponibilidad_tecnicos.append(tec_info)

            for sl in slots:
                rng = sl['rango']
                if rng not in slots_index:
                    slots_index[rng] = {
                        "inicio_min": sl['inicio_min'],
                        "fin_min": sl['fin_min'],
                        "rango": rng,
                        "tecnicos": []
                    }
                slots_index[rng]['tecnicos'].append({
                    "id_tecnico": t['id_tecnico'],
                    "nombre": nombre,
                    "placa": t.get('placa') or 'S/P',
                    "visitas_asignadas": visitas_asignadas
                })

        franjas_globales = sorted(slots_index.values(), key=lambda x: x['inicio_min'])
        for fg in franjas_globales:
            fg['tecnicos'].sort(key=lambda x: (x['visitas_asignadas'], x['nombre']))
            fg['cantidad_tecnicos'] = len(fg['tecnicos'])

        return jsonify({
            "status": "success",
            "fecha": raw_fecha,
            "area": area_norm,
            "duracion_min": duracion_min,
            "tecnicos": disponibilidad_tecnicos,
            "franjas_globales": franjas_globales
        })
    except Exception as e:
        print(f"Error en disponibilidad_fecha: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


# =====================================================================
# CHECKLIST DIGITAL, EXCEPCIONES DE POTENCIA (OTP) Y SUPERVISIÓN
# =====================================================================

@visitas_bp.route('/api/admin/autorizaciones_potencia/pendientes', methods=['GET'])
def listar_autorizaciones_potencia_pendientes():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR'):
        return jsonify({"status": "error", "message": "Solo ADMIN o ASESOR pueden gestionar autorizaciones de potencia."}), 403

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute("""
            SELECT a.*, v.contrato, v.cliente, v.sector, v.servicio, v.tecnico_principal, v.fecha_programada
            FROM visitas_autorizaciones_potencia a
            JOIN visitas_tecnicas v ON a.id_visita = v.id_visita
            WHERE a.estado = 'PENDIENTE'
               OR (a.estado = 'APROBADO' AND a.fecha_expiracion >= NOW())
            ORDER BY FIELD(a.estado, 'PENDIENTE', 'APROBADO'), a.id_autorizacion DESC
            LIMIT 40
        """)
        rows = [serializar_fila(r) for r in cursor.fetchall()]
        return jsonify({"status": "success", "autorizaciones": rows})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/admin/visita/<int:id_visita>/generar_otp_potencia', methods=['POST'])
def generar_otp_potencia(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR'):
        return jsonify({"status": "error", "message": "Solo usuarios con rol ADMIN o ASESOR pueden autorizar excepciones de potencia."}), 403

    data = request.get_json(silent=True) or request.form
    motivo = str(data.get('motivo_excepcion') or 'Autorización directa de Supervisión').strip()
    detalle = str(data.get('detalle_solicitud') or '').strip() or None
    aprobador = str(usuario.get('user_name') or 'Supervisor').strip()
    codigo_otp = f"{secrets.randbelow(900000) + 100000}"

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute("SELECT id_visita, contrato, cliente, tecnico_principal, sector FROM visitas_tecnicas WHERE id_visita = %s", (id_visita,))
        visita = cursor.fetchone()
        if not visita:
            return jsonify({"status": "error", "message": "Visita no encontrada"}), 404

        cursor.execute("""
            SELECT * FROM visitas_autorizaciones_potencia
            WHERE id_visita = %s AND estado = 'PENDIENTE'
            ORDER BY id_autorizacion DESC
            LIMIT 1
        """, (id_visita,))
        pend = cursor.fetchone()

        if pend:
            cursor.execute("""
                UPDATE visitas_autorizaciones_potencia
                SET codigo_otp = %s,
                    estado = 'APROBADO',
                    aprobado_por = %s,
                    fecha_aprobacion = NOW(),
                    fecha_expiracion = DATE_ADD(NOW(), INTERVAL 60 MINUTE)
                WHERE id_autorizacion = %s
            """, (codigo_otp, aprobador, pend['id_autorizacion']))
            id_auth = pend['id_autorizacion']
            motivo_final = pend.get('motivo_excepcion') or motivo
        else:
            cursor.execute("""
                INSERT INTO visitas_autorizaciones_potencia
                (id_visita, codigo_otp, motivo_excepcion, detalle_solicitud, tecnico_solicita,
                 estado, aprobado_por, fecha_aprobacion, fecha_expiracion)
                VALUES (%s, %s, %s, %s, %s, 'APROBADO', %s, NOW(), DATE_ADD(NOW(), INTERVAL 60 MINUTE))
            """, (id_visita, codigo_otp, motivo, detalle, visita.get('tecnico_principal') or 'Técnico', aprobador))
            id_auth = cursor.lastrowid
            motivo_final = motivo

        conexion.commit()

        msg = (
            f"✅ *OTP POTENCIA APROBADO (VT-{id_visita})*\n"
            f"🔐 *Código OTP:* `{codigo_otp}` *(Válido 60 min)*\n"
            f"🏠 *Cliente:* {visita.get('cliente')} (#{visita.get('contrato')})\n"
            f"👷 *Técnico:* {visita.get('tecnico_principal') or 'N/D'}\n"
            f"📝 *Motivo:* {motivo_final}\n"
            f"👮 *Autorizado por:* {aprobador} ({rol})"
        )
        telegram_res = enviar_alerta_telegram(msg)

        return jsonify({
            "status": "success",
            "id_autorizacion": id_auth,
            "codigo_otp": codigo_otp,
            "aprobado_por": aprobador,
            "motivo_excepcion": motivo_final,
            "telegram": telegram_res,
            "message": f"Código OTP {codigo_otp} generado con éxito (vigente 60 minutos)."
        })
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/admin/visita/<int:id_visita>/rechazar_otp_potencia', methods=['POST'])
def rechazar_otp_potencia(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR'):
        return jsonify({"status": "error", "message": "No autorizado para rechazar excepciones."}), 403

    aprobador = str(usuario.get('user_name') or 'Supervisor').strip()
    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor()
    try:
        cursor.execute("""
            UPDATE visitas_autorizaciones_potencia
            SET estado = 'RECHAZADO',
                aprobado_por = %s,
                fecha_aprobacion = NOW()
            WHERE id_visita = %s AND estado = 'PENDIENTE'
        """, (aprobador, id_visita))
        conexion.commit()
        return jsonify({"status": "success", "message": "Solicitud rechazada."})
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/visitas/<int:id_visita>/checklist_digital', methods=['GET'])
def obtener_checklist_digital(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute("""
            SELECT v.*, t.placa_vehiculo AS placa_tecnico
            FROM visitas_tecnicas v
            LEFT JOIN tecnicos t ON v.tecnico_principal = t.nombre
            WHERE v.id_visita = %s
        """, (id_visita,))
        visita = cursor.fetchone()
        if not visita:
            return jsonify({"status": "error", "message": "Visita no encontrada"}), 404

        visita_parsed = parsear_informacion_tecnica([visita])[0]
        visita_ser = serializar_fila(visita_parsed)
        ck_parsed = parse_checklist_json(visita.get('checklist_json'))
        visita_ser['checklist_parsed'] = ck_parsed
        visita_ser['semaforo'] = calcular_semaforo_checklist(visita_ser, ck_parsed)

        # Materiales utilizados
        cursor.execute("""
            SELECT vm.id_material, vm.cantidad_usada, m.codigo_material, m.nombre_material, m.unidad_medida, m.categoria
            FROM visitas_materiales vm
            JOIN materiales m ON vm.id_material = m.id_material
            WHERE vm.id_visita = %s
            ORDER BY m.categoria ASC, m.nombre_material ASC
        """, (id_visita,))
        materiales = [serializar_fila(m) for m in cursor.fetchall()]

        # Equipos retirados
        cursor.execute("""
            SELECT * FROM equipos_retirados_visitas
            WHERE id_visita = %s
            ORDER BY id_retiro ASC
        """, (id_visita,))
        equipos_retirados = [serializar_fila(e) for e in cursor.fetchall()]

        # Autorizaciones OTP de potencia
        cursor.execute("""
            SELECT * FROM visitas_autorizaciones_potencia
            WHERE id_visita = %s
            ORDER BY id_autorizacion DESC
        """, (id_visita,))
        autorizaciones = [serializar_fila(a) for a in cursor.fetchall()]

        # Historial previo del cliente (últimas 3 gestiones anteriores)
        historial_previo = []
        contrato_v = (visita.get('contrato') or '').strip()
        cliente_v = (visita.get('cliente') or '').strip()
        if contrato_v or cliente_v:
            cursor.execute("""
                SELECT id_visita, fecha_programada, tecnico_principal, tecnico_apoyo, problema, solucion_tecnico, estado
                FROM visitas_tecnicas
                WHERE id_visita != %s
                  AND ((contrato != '' AND contrato = %s) OR (cliente != '' AND cliente = %s))
                ORDER BY fecha_programada DESC, id_visita DESC
                LIMIT 3
            """, (id_visita, contrato_v, cliente_v))
            historial_previo = [serializar_fila(h) for h in cursor.fetchall()]

        params_op = get_parametros_operativos(cursor)

        return jsonify({
            "status": "success",
            "visita": visita_ser,
            "materiales_usados": materiales,
            "equipos_retirados": equipos_retirados,
            "autorizaciones_potencia": autorizaciones,
            "historial_previo": historial_previo,
            "parametros_operativos": params_op
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/visitas/<int:id_visita>/observacion_supervisor', methods=['POST'])
def guardar_observacion_supervisor(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR', 'CALIDAD', 'AUDITOR', 'SUPERVISOR_ATC', 'ATC_AUDITOR'):
        return jsonify({"status": "error", "message": "No tienes permisos para registrar observaciones de supervisor."}), 403

    data = request.get_json(silent=True) or request.form
    observacion = str(data.get('observacion_supervisor') or '').strip()
    estado_calidad = data.get('estado_calidad_checklist')
    motivo_no_pasa = str(data.get('motivo_no_pasa_checklist') or '').strip() or None
    supervisor = str(usuario.get('user_name') or 'Supervisor').strip()

    estados_validos = ('PENDIENTE', 'APROBADO', 'APROBADO_OBS', 'NO_PASA')
    if estado_calidad is not None:
        estado_calidad = str(estado_calidad).strip().upper()
        if estado_calidad not in estados_validos:
            return jsonify({"status": "error", "message": "Estado de revisión de checklist no válido."}), 400
        if estado_calidad == 'NO_PASA' and not motivo_no_pasa:
            return jsonify({"status": "error", "message": "Debe seleccionar el motivo de rechazo (No Pasa Calidad)."}), 400
        if estado_calidad == 'APROBADO':
            motivo_no_pasa = None

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor()
    try:
        if estado_calidad is not None:
            cursor.execute("""
                UPDATE visitas_tecnicas
                SET observacion_supervisor = %s,
                    estado_calidad_checklist = %s,
                    motivo_no_pasa_checklist = %s,
                    supervisor_reviso = %s,
                    fecha_revision_supervisor = NOW()
                WHERE id_visita = %s
            """, (observacion, estado_calidad, motivo_no_pasa, supervisor, id_visita))
        else:
            cursor.execute("""
                UPDATE visitas_tecnicas
                SET observacion_supervisor = %s,
                    supervisor_reviso = %s,
                    fecha_revision_supervisor = NOW()
                WHERE id_visita = %s
            """, (observacion, supervisor, id_visita))
        conexion.commit()
        return jsonify({
            "status": "success",
            "estado_calidad_checklist": estado_calidad,
            "motivo_no_pasa_checklist": motivo_no_pasa,
            "supervisor_reviso": supervisor,
            "fecha_revision_supervisor": datetime.now().isoformat(sep=" "),
            "message": "Revisión del supervisor guardada con éxito."
        })
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/admin/reportes/excepciones_potencia', methods=['GET'])
def reporte_excepciones_potencia():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR', 'CALIDAD', 'SUPERVISOR_ATC', 'ATC_AUDITOR'):
        return jsonify({"status": "error", "message": "No autorizado"}), 403

    fecha_inicio = request.args.get('fecha_inicio') or date.today().replace(day=1).isoformat()
    fecha_fin = request.args.get('fecha_fin') or date.today().isoformat()

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute("""
            SELECT v.id_visita, v.fecha_programada, v.hora_fin_visita, v.contrato, v.cliente,
                   v.sector, v.servicio, v.tecnico_principal, v.tecnico_cierre,
                   COALESCE(v.potencia_nap_dbm, a.potencia_nap_dbm) AS potencia_nap_dbm,
                   COALESCE(v.potencia_conector_dbm, a.potencia_conector_dbm) AS potencia_conector_dbm,
                   COALESCE(v.potencia_onu_rx_dbm, a.potencia_onu_rx_dbm) AS potencia_onu_rx_dbm,
                   COALESCE(v.potencia_onu_tx_dbm, a.potencia_onu_tx_dbm) AS potencia_onu_tx_dbm,
                   v.potencia_fuera_rango, v.observacion_supervisor,
                   a.id_autorizacion, a.motivo_excepcion, a.detalle_solicitud,
                   a.estado AS estado_otp, a.aprobado_por, a.fecha_solicitud, a.fecha_uso
            FROM visitas_tecnicas v
            LEFT JOIN visitas_autorizaciones_potencia a ON a.id_autorizacion = (
                SELECT a2.id_autorizacion
                FROM visitas_autorizaciones_potencia a2
                WHERE a2.id_visita = v.id_visita
                ORDER BY a2.id_autorizacion DESC
                LIMIT 1
            )
            WHERE (v.potencia_fuera_rango = 1 OR a.id_autorizacion IS NOT NULL)
              AND v.fecha_programada BETWEEN %s AND %s
            ORDER BY v.fecha_programada DESC, v.id_visita DESC
            LIMIT 200
        """, (fecha_inicio, fecha_fin))
        rows = [serializar_fila(r) for r in cursor.fetchall()]
        return jsonify({"status": "success", "excepciones": rows})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/admin/parametros_operativos', methods=['GET', 'POST'])
def admin_parametros_operativos():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR'):
        return jsonify({"status": "error", "message": "No autorizado"}), 403

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        if request.method == 'GET':
            return jsonify({"status": "success", "parametros": get_parametros_operativos(cursor)})

        if rol != 'ADMIN':
            return jsonify({"status": "error", "message": "Solo ADMIN puede modificar parámetros operativos."}), 403

        data = request.get_json(silent=True) or {}
        editor = str(usuario.get('user_name') or 'Admin').strip()
        for k, v in data.items():
            if k in (
                "potencia_rx_max_dbm", "potencia_tx_max_dbm", "potencia_nap_max_dbm",
                "potencia_conector_max_dbm", "dns_futurity_primario", "dns_futurity_secundario",
                "app_min_version_code", "app_latest_version_code", "app_latest_version_name",
                "app_release_notes"
            ):
                cursor.execute("""
                    INSERT INTO parametros_operativos (clave, valor, actualizado_por)
                    VALUES (%s, %s, %s)
                    ON DUPLICATE KEY UPDATE valor = VALUES(valor), actualizado_por = VALUES(actualizado_por)
                """, (k, str(v), editor))
        conexion.commit()
        return jsonify({"status": "success", "parametros": get_parametros_operativos(cursor)})
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/calidad/checklists_revision', methods=['GET'])
def calidad_checklists_revision():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR', 'CALIDAD', 'AUDITOR', 'SUPERVISOR_ATC', 'ATC_AUDITOR'):
        return jsonify({"status": "error", "message": "No autorizado"}), 403

    fecha_inicio = request.args.get('fecha_inicio') or date.today().isoformat()
    fecha_fin = request.args.get('fecha_fin') or date.today().isoformat()
    estado_rev = (request.args.get('estado_revision') or 'TODOS').strip().upper()
    tecnico_filtro = (request.args.get('tecnico') or 'TODOS').strip()
    semaforo_filtro = (request.args.get('semaforo') or 'TODOS').strip().upper()
    area_filtro = (request.args.get('area') or 'TODAS').strip().upper()
    search = (request.args.get('search') or '').strip().lower()

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        area_clause = ""
        params = [fecha_inicio, fecha_fin]
        if area_filtro == 'SOPORTE':
            area_clause = "AND v.es_instalacion = 0"
        elif area_filtro == 'INSTALACIONES':
            area_clause = "AND v.es_instalacion = 1"

        cursor.execute(f"""
            SELECT v.id_visita, v.fecha_programada, v.hora_fin_visita, v.contrato, v.cliente,
                   v.sector, v.servicio, v.producto, v.es_instalacion, v.problema, v.solucion_tecnico,
                   v.observacion_tecnico, v.tecnico_principal, v.tecnico_apoyo, v.tecnico_cierre,
                   v.modelo_onu, v.numero_serie_onu, v.modelo_router, v.ssid_wifi, v.dns_primario, v.dns_secundario,
                   v.potencia_nap_dbm, v.potencia_conector_dbm, v.potencia_onu_rx_dbm, v.potencia_onu_tx_dbm,
                   v.potencia_fuera_rango, v.foto_equipos, v.foto_equipos_2, v.firma_cliente,
                   v.checklist_json, v.estado_calidad_checklist, v.motivo_no_pasa_checklist,
                   v.observacion_supervisor, v.supervisor_reviso, v.fecha_revision_supervisor
            FROM visitas_tecnicas v
            WHERE v.estado = 'FINALIZADA'
              AND v.fecha_programada BETWEEN %s AND %s
              {area_clause}
            ORDER BY v.fecha_programada DESC, v.id_visita DESC
            LIMIT 400
        """, tuple(params))
        raw_rows = cursor.fetchall()

        all_enriched = []
        kpis = {
            "total_finalizadas": 0,
            "pendientes": 0,
            "revisados": 0,
            "aprobados": 0,
            "aprobados_obs": 0,
            "no_pasa": 0,
            "tasa_aprobacion_pct": 0.0,
            "first_time_right_pct": 0.0,
            "semaforo": {"ROJO": 0, "AMARILLO": 0, "VERDE": 0},
        }
        por_tecnico_map = {}
        motivos_map = {}
        tecnicos_set = set()

        for row in raw_rows:
            ser = serializar_fila(row)
            ck = parse_checklist_json(row.get('checklist_json'))
            sem = calcular_semaforo_checklist(ser, ck)
            ser['semaforo'] = sem
            ser['tiene_checklist_digital'] = bool(ck)
            ser.pop('checklist_json', None)

            est_rev = (ser.get('estado_calidad_checklist') or 'PENDIENTE').upper()
            ser['estado_calidad_checklist'] = est_rev

            tec_name = (ser.get('tecnico_cierre') or ser.get('tecnico_principal') or 'Sin Asignar').strip()
            ser['tecnico_responsable'] = tec_name
            tecnicos_set.add(tec_name)

            kpis["total_finalizadas"] += 1
            kpis["semaforo"][sem["nivel"]] = kpis["semaforo"].get(sem["nivel"], 0) + 1

            if est_rev == 'PENDIENTE':
                kpis["pendientes"] += 1
            else:
                kpis["revisados"] += 1
                if est_rev == 'APROBADO':
                    kpis["aprobados"] += 1
                elif est_rev == 'APROBADO_OBS':
                    kpis["aprobados_obs"] += 1
                elif est_rev == 'NO_PASA':
                    kpis["no_pasa"] += 1
                    motivo_np = (ser.get('motivo_no_pasa_checklist') or 'Sin motivo especificado').strip()
                    motivos_map[motivo_np] = motivos_map.get(motivo_np, 0) + 1

            if tec_name not in por_tecnico_map:
                por_tecnico_map[tec_name] = {
                    "tecnico": tec_name,
                    "total": 0,
                    "pendientes": 0,
                    "revisados": 0,
                    "aprobados": 0,
                    "aprobados_obs": 0,
                    "no_pasa": 0,
                    "rojos": 0,
                }
            tm = por_tecnico_map[tec_name]
            tm["total"] += 1
            if sem["nivel"] == "ROJO":
                tm["rojos"] += 1
            if est_rev == 'PENDIENTE':
                tm["pendientes"] += 1
            else:
                tm["revisados"] += 1
                if est_rev == 'APROBADO':
                    tm["aprobados"] += 1
                elif est_rev == 'APROBADO_OBS':
                    tm["aprobados_obs"] += 1
                elif est_rev == 'NO_PASA':
                    tm["no_pasa"] += 1

            all_enriched.append(ser)

        if kpis["revisados"] > 0:
            kpis["tasa_aprobacion_pct"] = round(((kpis["aprobados"] + kpis["aprobados_obs"]) / kpis["revisados"]) * 100.0, 1)
            kpis["first_time_right_pct"] = round((kpis["aprobados"] / kpis["revisados"]) * 100.0, 1)

        por_tecnico = []
        for tm in por_tecnico_map.values():
            rev = tm["revisados"]
            tm["tasa_aprobacion_pct"] = round(((tm["aprobados"] + tm["aprobados_obs"]) / rev) * 100.0, 1) if rev > 0 else None
            por_tecnico.append(tm)
        por_tecnico.sort(key=lambda x: (-x["no_pasa"], -x["total"], x["tecnico"]))

        top_motivos = [{"motivo": m, "cantidad": c} for m, c in sorted(motivos_map.items(), key=lambda x: -x[1])]

        filtrados = []
        for item in all_enriched:
            if estado_rev != 'TODOS' and item['estado_calidad_checklist'] != estado_rev:
                continue
            if tecnico_filtro and tecnico_filtro.upper() != 'TODOS' and item['tecnico_responsable'].upper() != tecnico_filtro.upper():
                continue
            if semaforo_filtro != 'TODOS' and item['semaforo']['nivel'] != semaforo_filtro:
                continue
            if search:
                haystack = f"vt-{item['id_visita']} {item.get('contrato') or ''} {item.get('cliente') or ''} {item.get('sector') or ''} {item['tecnico_responsable']}".lower()
                if search not in haystack:
                    continue
            filtrados.append(item)

        filtrados.sort(
            key=lambda x: (
                0 if x['estado_calidad_checklist'] == 'PENDIENTE' else 1,
                x['semaforo']['prioridad_orden'],
                -x['id_visita'],
            )
        )

        return jsonify({
            "status": "success",
            "kpis": kpis,
            "por_tecnico": por_tecnico,
            "top_motivos_rechazo": top_motivos,
            "tecnicos_disponibles": sorted(tecnicos_set),
            "checklists": filtrados,
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


def _responder_pdf_checklist(where_sql, params):
    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor(dictionary=True)
    try:
        cursor.execute(f"""
            SELECT v.*, t.placa_vehiculo AS placa_tecnico
            FROM visitas_tecnicas v
            LEFT JOIN tecnicos t ON v.tecnico_principal = t.nombre
            WHERE {where_sql}
            LIMIT 1
        """, params)
        visita = cursor.fetchone()
        if not visita:
            return jsonify({"status": "error", "message": "Checklist no encontrado"}), 404

        visita_parsed = parsear_informacion_tecnica([visita])[0]
        visita_ser = serializar_fila(visita_parsed)

        id_v = visita['id_visita']
        cursor.execute("""
            SELECT vm.id_material, vm.cantidad_usada, m.codigo_material, m.nombre_material, m.unidad_medida, m.categoria
            FROM visitas_materiales vm
            JOIN materiales m ON vm.id_material = m.id_material
            WHERE vm.id_visita = %s
            ORDER BY m.categoria ASC, m.nombre_material ASC
        """, (id_v,))
        materiales = [serializar_fila(m) for m in cursor.fetchall()]

        cursor.execute("""
            SELECT * FROM equipos_retirados_visitas
            WHERE id_visita = %s
            ORDER BY id_retiro ASC
        """, (id_v,))
        equipos_retirados = [serializar_fila(e) for e in cursor.fetchall()]

        pdf_bytes = generar_checklist_pdf_bytes(visita_ser, materiales, equipos_retirados)
        inline = request.args.get('inline') == '1'
        return send_file(
            BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=not inline,
            download_name=f"Checklist_VT-{id_v}.pdf",
        )
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()


@visitas_bp.route('/api/visitas/<int:id_visita>/checklist_pdf', methods=['GET'])
def descargar_checklist_pdf(id_visita):
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    return _responder_pdf_checklist("v.id_visita = %s", (id_visita,))


@visitas_bp.route('/api/public/checklist/<token_rastreo>/pdf', methods=['GET'])
def descargar_checklist_pdf_publico(token_rastreo):
    tok = str(token_rastreo or '').strip()
    if len(tok) < 16:
        return jsonify({"status": "error", "message": "Enlace de checklist no válido"}), 404
    return _responder_pdf_checklist("v.token_rastreo = %s", (tok,))


@visitas_bp.route('/api/calidad/checklists_aprobar_lote', methods=['POST'])
def aprobar_checklists_lote():
    usuario = obtener_usuario_visitas()
    if not usuario:
        return jsonify({"status": "error", "message": "No autorizado"}), 401
    rol = str(usuario.get('user_role') or '').upper()
    if rol not in ('ADMIN', 'ASESOR', 'CALIDAD', 'AUDITOR', 'SUPERVISOR_ATC'):
        return jsonify({"status": "error", "message": "No tienes permisos para aprobar checklists en lote."}), 403

    data = request.get_json(silent=True) or {}
    ids = data.get('ids') or []
    ids_limpios = []
    for x in ids:
        try:
            ids_limpios.append(int(x))
        except (ValueError, TypeError):
            continue
    if not ids_limpios:
        return jsonify({"status": "error", "message": "No se seleccionaron visitas válidas."}), 400

    supervisor = str(usuario.get('user_name') or 'Supervisor').strip()
    nota = str(data.get('observacion_supervisor') or 'Aprobado por verificación automática (Semáforo OK).').strip()

    conexion = get_db_connection()
    if not conexion:
        return jsonify({"status": "error", "message": "Error de conexión a BD"}), 500
    cursor = conexion.cursor()
    try:
        placeholders = ', '.join(['%s'] * len(ids_limpios))
        cursor.execute(f"""
            UPDATE visitas_tecnicas
            SET estado_calidad_checklist = 'APROBADO',
                motivo_no_pasa_checklist = NULL,
                observacion_supervisor = COALESCE(NULLIF(observacion_supervisor, ''), %s),
                supervisor_reviso = %s,
                fecha_revision_supervisor = NOW()
            WHERE id_visita IN ({placeholders})
              AND estado = 'FINALIZADA'
        """, tuple([nota, supervisor] + ids_limpios))
        afectados = cursor.rowcount
        conexion.commit()
        return jsonify({"status": "success", "aprobados": afectados, "message": f"{afectados} checklist(s) aprobados con éxito."})
    except Exception as e:
        conexion.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cursor.close()
        conexion.close()

