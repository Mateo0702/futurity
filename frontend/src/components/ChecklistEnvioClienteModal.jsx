import React, { useMemo, useState, useEffect } from 'react';

function normalizarTelefonoEC(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return { raw: '', digits: '', wa: '', esMovil: false, tipoLabel: 'Inválido' };

  // Ej: 593991112233 -> 0991112233
  let local = digits;
  if (digits.startsWith('593') && digits.length >= 11) {
    local = '0' + digits.slice(3);
  } else if (digits.length === 9 && digits.startsWith('9')) {
    local = '0' + digits;
  }

  const esMovil = local.length === 10 && local.startsWith('09');
  const esConvencional =
    (local.length === 9 && /^0[2-7]/.test(local)) ||
    (local.length === 7 && /^[2-7]/.test(local));

  let wa = digits;
  if (esMovil) {
    wa = '593' + local.slice(1);
  } else if (digits.startsWith('0') && digits.length >= 9) {
    wa = '593' + digits.slice(1);
  } else if (!digits.startsWith('593') && digits.length === 9) {
    wa = '593' + digits;
  }

  let tipoLabel = 'Otro formato';
  if (esMovil) tipoLabel = 'Celular / WhatsApp';
  else if (esConvencional) tipoLabel = 'Convencional / Fijo';

  return {
    raw: String(raw || '').trim(),
    local,
    digits,
    wa,
    esMovil,
    esConvencional,
    tipoLabel,
  };
}

function parsearContactosVisita(telefonosStr) {
  if (!telefonosStr) return [];
  const partes = String(telefonosStr)
    .split(/[\/,;|]+|\s+-\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const seen = new Set();
  const res = [];
  partes.forEach((p) => {
    const info = normalizarTelefonoEC(p);
    if (!info.digits || info.digits.length < 7) return;
    if (seen.has(info.digits)) return;
    seen.add(info.digits);
    res.push(info);
  });
  return res;
}

function getPublicDomain() {
  if (
    typeof window !== 'undefined' &&
    window.location &&
    window.location.origin &&
    !window.location.origin.includes('localhost') &&
    !window.location.origin.includes('127.0.0.1')
  ) {
    return window.location.origin;
  }
  return 'https://atlas.futurity.com.ec';
}

function ChecklistEnvioClienteModal({ visita, token, tecnicoNombre, onClose, esPostCierre = false }) {
  const contactos = useMemo(() => parsearContactosVisita(visita?.telefonos), [visita?.telefonos]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [usarManual, setUsarManual] = useState(false);
  const [numeroManual, setNumeroManual] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (!contactos.length) {
      setUsarManual(true);
      return;
    }
    const firstMobileIdx = contactos.findIndex((c) => c.esMovil);
    setSelectedIdx(firstMobileIdx >= 0 ? firstMobileIdx : 0);
    setUsarManual(false);
  }, [contactos]);

  if (!visita || !visita.id_visita) return null;

  const idVisita = visita.id_visita;
  const filename = `Checklist_VT-${idVisita}.pdf`;
  const pdfAuthUrl = `/api/visitas/${idVisita}/checklist_pdf`;
  const pdfTokenUrl = `${pdfAuthUrl}?token=${encodeURIComponent(token || '')}`;
  const publicPdfUrl = visita.token_rastreo
    ? `${getPublicDomain()}/api/public/checklist/${visita.token_rastreo}/pdf`
    : null;

  const contactoActivo = usarManual
    ? normalizarTelefonoEC(numeroManual)
    : contactos[selectedIdx] || null;

  const descargarPdf = async () => {
    setDownloading(true);
    setStatusMsg('');
    try {
      // En WebView Android usar URL con token para que DownloadListener dispare la descarga del sistema
      if (typeof window !== 'undefined' && window.AndroidBridge) {
        window.open(pdfTokenUrl, '_blank');
        setStatusMsg(`✓ Descarga iniciada (${filename})`);
        return;
      }

      const res = await fetch(pdfAuthUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errTxt = await res.text();
        throw new Error(errTxt || 'No se pudo generar el PDF.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMsg(`✓ PDF descargado: ${filename}`);
    } catch (e) {
      setStatusMsg(`⚠️ Error descargando PDF: ${e.message || 'verifica tu conexión'}`);
    } finally {
      setDownloading(false);
    }
  };

  const compartirArchivoPdf = async () => {
    setSharing(true);
    setStatusMsg('');
    try {
      const res = await fetch(pdfAuthUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('No se pudo obtener el PDF');
      const blob = await res.blob();
      const file = new File([blob], filename, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Checklist Técnico VT-${idVisita}`,
          text: `Comprobante de visita técnica Futurity - Orden VT-${idVisita} (${visita.cliente || ''})`,
          files: [file],
        });
        setStatusMsg('✓ Archivo PDF compartido.');
      } else {
        setStatusMsg('ℹ️ Tu navegador no permite adjuntar archivos directo; usa "Descargar PDF" o "Enviar por WhatsApp".');
      }
    } catch (e) {
      if (e?.name !== 'AbortError') {
        setStatusMsg('⚠️ No se pudo compartir el archivo directamente.');
      }
    } finally {
      setSharing(false);
    }
  };

  const enviarWhatsApp = () => {
    if (!contactoActivo || !contactoActivo.wa || contactoActivo.digits.length < 7) {
      setStatusMsg('⚠️ Selecciona o ingresa un número celular válido antes de enviar.');
      return;
    }
    const pdfLinkText = publicPdfUrl
      ? `\n\n📄 Descarga tu Checklist Técnico oficial en PDF aquí:\n${publicPdfUrl}`
      : '';
    const msg =
      `Estimado/a *${visita.cliente || 'Cliente'}*, le saluda *${tecnicoNombre || 'Técnico Futurity'}* de *Futurity*.\n` +
      `Su orden técnica *#VT-${idVisita}* (Contrato *#${visita.contrato || 'S/C'}*) ha sido finalizada con éxito.` +
      pdfLinkText +
      `\n\n¡Gracias por confiar en Futurity, el Internet del Futuro!`;

    window.open(`https://wa.me/${contactoActivo.wa}?text=${encodeURIComponent(msg)}`, '_blank');
    setStatusMsg(`✓ Abriendo WhatsApp hacia ${contactoActivo.local || contactoActivo.raw}`);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 250000,
        background: 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: '#111827',
          color: '#f8fafc',
          borderRadius: '18px',
          width: '100%',
          maxWidth: '460px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1.5px solid #b91c1c',
          boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
        }}
      >
        {/* Cabecera Futurity Rojo/Negro */}
        <div
          style={{
            padding: '16px 18px',
            background: 'linear-gradient(135deg, #111827 0%, #991b1b 100%)',
            borderBottom: '2px solid #dc2626',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#fca5a5', letterSpacing: '0.7px' }}>
              {esPostCierre ? '✅ VISITA FINALIZADA CON ÉXITO' : '📄 COMPROBANTE DEL CLIENTE'}
            </div>
            <h4 style={{ margin: '2px 0 0 0', fontSize: '1.05rem', fontWeight: 900, color: '#ffffff' }}>
              Checklist PDF — Orden #VT-{idVisita}
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.14)',
              border: 'none',
              color: 'white',
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              fontSize: '1.1rem',
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Contenido */}
        <div style={{ padding: '16px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid #334155', borderRadius: '10px', padding: '10px 12px', fontSize: '0.8rem' }}>
            <div style={{ fontWeight: 800, color: '#ffffff' }}>{visita.cliente || 'Cliente'}</div>
            <div style={{ color: '#94a3b8', fontSize: '0.74rem', marginTop: '2px' }}>
              Contrato #{visita.contrato || 'S/C'} • {visita.sector || 'Sin sector'}
            </div>
          </div>

          {/* Paso 1: Descargar PDF */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#fca5a5', textTransform: 'uppercase' }}>
              1. Descargar Checklist en PDF
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={downloading}
                onClick={descargarPdf}
                style={{
                  flex: 1,
                  minWidth: '170px',
                  padding: '11px 14px',
                  borderRadius: '10px',
                  border: '1px solid #dc2626',
                  background: '#b91c1c',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: downloading ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                }}
              >
                <i className="fa-solid fa-file-pdf"></i>
                {downloading ? 'Generando PDF...' : 'Descargar Checklist PDF'}
              </button>

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  disabled={sharing}
                  onClick={compartirArchivoPdf}
                  style={{
                    padding: '11px 12px',
                    borderRadius: '10px',
                    border: '1px solid #475569',
                    background: '#1e293b',
                    color: '#e2e8f0',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: sharing ? 'wait' : 'pointer',
                  }}
                >
                  {sharing ? '...' : '📤 Adjuntar PDF'}
                </button>
              )}
            </div>
          </div>

          {/* Paso 2: Seleccionar Contacto */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
              2. Selecciona a qué contacto enviar por WhatsApp
            </div>

            {contactos.length === 0 ? (
              <div style={{ fontSize: '0.76rem', color: '#fbbf24', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', padding: '8px 10px', borderRadius: '8px' }}>
                No se encontraron teléfonos guardados en la orden. Ingresa uno manualmente abajo.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {contactos.map((c, idx) => {
                  const selected = !usarManual && selectedIdx === idx;
                  return (
                    <button
                      key={c.digits + idx}
                      type="button"
                      onClick={() => {
                        setUsarManual(false);
                        setSelectedIdx(idx);
                      }}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: selected ? '2px solid #25d366' : '1px solid #334155',
                        background: selected ? 'rgba(37, 211, 102, 0.12)' : '#1e293b',
                        color: '#f8fafc',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>
                          {selected ? '🔘 ' : '⚪ '}Contacto #{idx + 1}: {c.raw}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: c.esConvencional ? '#fbbf24' : '#34d399', fontWeight: 700, marginTop: '2px' }}>
                          {c.esConvencional ? '⚠️ Convencional / Fijo (no suele tener WhatsApp)' : `✓ ${c.tipoLabel}`}
                        </div>
                      </div>
                      {c.esMovil && (
                        <span style={{ fontSize: '0.68rem', background: 'rgba(37,211,102,0.2)', color: '#4ade80', padding: '3px 7px', borderRadius: '6px', fontWeight: 800 }}>
                          WhatsApp
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Opción ingresar otro número */}
            <button
              type="button"
              onClick={() => setUsarManual(true)}
              style={{
                padding: '8px 12px',
                borderRadius: '10px',
                border: usarManual ? '2px solid #38bdf8' : '1px dashed #475569',
                background: usarManual ? 'rgba(56, 189, 248, 0.1)' : 'transparent',
                color: usarManual ? '#38bdf8' : '#cbd5e1',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {usarManual ? '🔘 ' : '⚪ '}Escribir otro número celular...
            </button>

            {usarManual && (
              <input
                type="tel"
                value={numeroManual}
                onChange={(e) => setNumeroManual(e.target.value)}
                placeholder="Ej. 0991234567"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #38bdf8',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  boxSizing: 'border-box',
                }}
              />
            )}

            {contactoActivo?.esConvencional && (
              <div style={{ fontSize: '0.72rem', color: '#fbbf24', fontWeight: 700 }}>
                ⚠️ El número seleccionado parece convencional ({contactoActivo.raw}). Verifica si el cliente usa WhatsApp en otro contacto.
              </div>
            )}
          </div>

          {statusMsg && (
            <div
              style={{
                fontSize: '0.76rem',
                fontWeight: 700,
                padding: '8px 10px',
                borderRadius: '8px',
                background: statusMsg.startsWith('⚠️') ? 'rgba(239,68,68,0.14)' : 'rgba(16,185,129,0.14)',
                color: statusMsg.startsWith('⚠️') ? '#fca5a5' : '#6ee7b7',
              }}
            >
              {statusMsg}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '11px',
                borderRadius: '10px',
                border: '1px solid #475569',
                background: 'transparent',
                color: '#cbd5e1',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={enviarWhatsApp}
              style={{
                padding: '11px',
                borderRadius: '10px',
                border: 'none',
                background: '#25d366',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
              }}
            >
              <i className="fa-brands fa-whatsapp"></i> Enviar por WhatsApp
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ChecklistEnvioClienteModal;
