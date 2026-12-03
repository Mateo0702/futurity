import React, { useState, useEffect, useRef } from 'react';
import html2canvas from 'html2canvas';
import ReporteArcotelSubTab from './ReporteArcotelSubTab';

const LISTA_HORARIOS_TURNO = [
  "LIBRE",
  "7 AM - 4 PM",
  "2 PM - 9 PM",
  "10 AM - 8 PM",
  "7AM - 2PM",
  "7 AM - 4PM",
  "7AM - 5PM",
  "8 AM - 5 PM",
  "8AM - 6PM",
  "10 AM - 6PM",
  "10 AM - 8PM",
  "1PM - 9PM",
  "9AM - 9PM",
  "2PM - 9PM",
  "8AM - 7PM",
  "8AM - 8PM"
];

function ReportesTab({ token, user, initialSubTab, initialFecha }) {

  const userRole = user?.rol || user?.role || localStorage.getItem('user_role') || '';
  const Chart = window.Chart;
  const getTodayStr = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Report Sub-tabs: 'calidad', 'actividades', 'dia-siguiente', 'cuadro-mando'
  const [reportSubTab, setReportSubTab] = useState(() => {
    if (userRole === 'AUDITOR' && initialSubTab === 'cuadro-mando') return 'calidad';
    return initialSubTab || 'calidad';
  });

  // Filters
  const [fecha, setFecha] = useState(initialFecha || getTodayStr());
  const [tipoServicio, setTipoServicio] = useState('0'); // 0 = Soporte, 1 = Instalaciones
  const [tecnicoFiltro, setTecnicoFiltro] = useState('TODOS');
  const [todasSoluciones, setTodasSoluciones] = useState('1'); // '1' = Todas (efectivas, parciales, FO), '0' = Solo efectivas
  const [tecnicosList, setTecnicosList] = useState([]);
  const [calidadViewMode, setCalidadViewMode] = useState(localStorage.getItem('calidad_view_mode') || 'table'); // 'table' or 'cards'

  // Photo modal zoom
  const [previewPhoto, setPreviewPhoto] = useState(null);

  // Turnos Config for Cuadro de Mando
  const [agentesList, setAgentesList] = useState([]);
  const [agenteA, setAgenteA] = useState(localStorage.getItem('cm_saved_cm_agente_a') || '');
  const [agenteB, setAgenteB] = useState(localStorage.getItem('cm_saved_cm_agente_b') || '');
  const [agenteC, setAgenteC] = useState(localStorage.getItem('cm_saved_cm_agente_c') || '');

  const [horarioA, setHorarioA] = useState(localStorage.getItem('cm_saved_cm_horario_a') || '7 AM - 4 PM');
  const [horarioB, setHorarioB] = useState(localStorage.getItem('cm_saved_cm_horario_b') || '2 PM - 9 PM');
  const [horarioC, setHorarioC] = useState(localStorage.getItem('cm_saved_cm_horario_c') || '10 AM - 8 PM');

  const [soporteA, setSoporteA] = useState(parseInt(localStorage.getItem('cm_saved_cm_soporte_a')) || 0);
  const [soporteB, setSoporteB] = useState(parseInt(localStorage.getItem('cm_saved_cm_soporte_b')) || 0);
  const [soporteC, setSoporteC] = useState(parseInt(localStorage.getItem('cm_saved_cm_soporte_c')) || 0);

  // Data states
  const [loading, setLoading] = useState(true);
  const [dataCalidad, setDataCalidad] = useState([]);
  const [dataActividades, setDataActividades] = useState([]);
  const [dataDiaSiguiente, setDataDiaSiguiente] = useState([]);
  const [dataCuadroMando, setDataCuadroMando] = useState(null);

  // KPIs
  const [totalKpi, setTotalKpi] = useState(0);

  // Chart refs
  const chartAgenteRef = useRef(null);
  const chartTipoRef = useRef(null);
  const chartAgenteInstance = useRef(null);
  const chartTipoInstance = useRef(null);

  // Cargar lista de técnicos para selector
  useEffect(() => {
    const fetchTecnicos = async () => {
      try {
        const res = await fetch('/api/v2/tecnicos', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'success') {
          setTecnicosList(data.tecnicos || []);
        }
      } catch (e) {
        console.error("Error al cargar tecnicos en reportes:", e);
      }
    };
    if (token) fetchTecnicos();
  }, [token]);

  // Update browser URL state without reloading
  useEffect(() => {
    const url = new URL(window.location);
    url.searchParams.set('tab', 'reportes');
    url.searchParams.set('subtab', reportSubTab);
    url.searchParams.set('fecha', fecha);
    window.history.replaceState({}, '', url);
  }, [reportSubTab, fecha]);

  useEffect(() => {
    loadReportData();
  }, [reportSubTab, fecha, tipoServicio, tecnicoFiltro, todasSoluciones]);

  const loadReportData = async (overrideAgents = null) => {
    if (reportSubTab === 'arcotel') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      if (reportSubTab === 'calidad') {
        const queryParams = new URLSearchParams({
          fecha: fecha,
          es_instalacion: tipoServicio,
          tecnico: tecnicoFiltro,
          todas_soluciones: todasSoluciones
        });
        const res = await fetch(`/api/admin/reporte_calidad/preview?${queryParams.toString()}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'ok') {
          const list = data.visitas || [];
          setDataCalidad(list);
          setTotalKpi(list.length);
        }
      } else if (reportSubTab === 'actividades') {
        const res = await fetch(`/api/admin/reporte_actividades/preview?fecha=${fecha}&es_instalacion=${tipoServicio}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'ok') {
          const list = data.reporte || [];
          setDataActividades(list);
          let sum = 0;
          list.forEach(g => { sum += (g.total || 0); });
          setTotalKpi(sum || list.length);
        }
      } else if (reportSubTab === 'dia-siguiente') {
        const res = await fetch(`/api/admin/reporte_dia_siguiente/preview?fecha=${fecha}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'ok') {
          const list = data.visitas || [];
          setDataDiaSiguiente(list);
          setTotalKpi(list.length);
        }
      } else if (reportSubTab === 'cuadro-mando') {
        let query = `/api/admin/cuadro_mando/preview?fecha=${fecha}`;
        if (overrideAgents) {
          if (overrideAgents.a) query += `&agente_a=${encodeURIComponent(overrideAgents.a)}`;
          if (overrideAgents.b) query += `&agente_b=${encodeURIComponent(overrideAgents.b)}`;
          if (overrideAgents.c) query += `&agente_c=${encodeURIComponent(overrideAgents.c)}`;
        }

        const res = await fetch(query, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.status === 'ok') {
          setDataCuadroMando(data);
          setAgentesList(data.agentes_list || []);

          if (overrideAgents) {
            setAgenteA(overrideAgents.a);
            setAgenteB(overrideAgents.b);
            setAgenteC(overrideAgents.c);
          } else {
            setAgenteA(data.agente_a || '');
            setAgenteB(data.agente_b || '');
            setAgenteC(data.agente_c || '');
            setHorarioA(data.horario_a || '7 AM - 4 PM');
            setHorarioB(data.horario_b || '2 PM - 9 PM');
            setHorarioC(data.horario_c || '10 AM - 8 PM');
            setSoporteA(data.soporte_a !== undefined ? data.soporte_a : 0);
            setSoporteB(data.soporte_b !== undefined ? data.soporte_b : 0);
            setSoporteC(data.soporte_c !== undefined ? data.soporte_c : 0);
          }

          setTotalKpi(data.kpis?.total_carga || 0);
        }
      }
    } catch (e) {
      console.error("Error al cargar reporte:", e);
    } finally {
      setLoading(false);
    }
  };

  const saveCuadroMandoConfig = async (customParams = {}) => {
    try {
      const payload = {
        fecha: fecha,
        agente_a: customParams.agente_a ?? agenteA,
        agente_b: customParams.agente_b ?? agenteB,
        agente_c: customParams.agente_c ?? agenteC,
        horario_a: customParams.horario_a ?? horarioA,
        horario_b: customParams.horario_b ?? horarioB,
        horario_c: customParams.horario_c ?? horarioC,
        soporte_a: customParams.soporte_a ?? soporteA,
        soporte_b: customParams.soporte_b ?? soporteB,
        soporte_c: customParams.soporte_c ?? soporteC
      };
      await fetch('/api/admin/cuadro_mando/guardar_config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
    } catch (err) {
      console.error("Error al guardar configuración de turnos:", err);
    }
  };

  const handleAgenteChange = (turno, val) => {
    const newA = turno === 'A' ? val : agenteA;
    const newB = turno === 'B' ? val : agenteB;
    const newC = turno === 'C' ? val : agenteC;
    if (turno === 'A') setAgenteA(val);
    if (turno === 'B') setAgenteB(val);
    if (turno === 'C') setAgenteC(val);
    localStorage.setItem(`cm_saved_cm_agente_${turno.toLowerCase()}`, val);
    saveCuadroMandoConfig({ agente_a: newA, agente_b: newB, agente_c: newC });
    loadReportData({ a: newA, b: newB, c: newC });
  };

  const handleHorarioChange = (turno, val) => {
    const newHA = turno === 'A' ? val : horarioA;
    const newHB = turno === 'B' ? val : horarioB;
    const newHC = turno === 'C' ? val : horarioC;
    if (turno === 'A') setHorarioA(val);
    if (turno === 'B') setHorarioB(val);
    if (turno === 'C') setHorarioC(val);
    localStorage.setItem(`cm_saved_cm_horario_${turno.toLowerCase()}`, val);
    saveCuadroMandoConfig({ horario_a: newHA, horario_b: newHB, horario_c: newHC });
  };

  const handleSoporteChange = (turno, valRaw) => {
    const val = parseInt(valRaw) || 0;
    const newSA = turno === 'A' ? val : soporteA;
    const newSB = turno === 'B' ? val : soporteB;
    const newSC = turno === 'C' ? val : soporteC;
    if (turno === 'A') setSoporteA(val);
    if (turno === 'B') setSoporteB(val);
    if (turno === 'C') setSoporteC(val);
    localStorage.setItem(`cm_saved_cm_soporte_${turno.toLowerCase()}`, val);
    saveCuadroMandoConfig({ soporte_a: newSA, soporte_b: newSB, soporte_c: newSC });
  };

  // Render Charts for Cuadro de Mando
  useEffect(() => {
    if (reportSubTab === 'cuadro-mando' && dataCuadroMando && !loading) {
      renderCharts();
    }
  }, [reportSubTab, dataCuadroMando, loading, agenteA, agenteB, agenteC, soporteA, soporteB, soporteC]);

  const renderCharts = () => {
    if (!dataCuadroMando || !Chart) return;
    const at = dataCuadroMando.atenciones;
    if (!at) return;

    const totA = (at.visitas_coordinadas?.[0] || 0) + (at.solventado_llamada?.[0] || 0) + (at.solventado_mensajes?.[0] || 0) + (at.solventado_oficina?.[0] || 0) + (soporteA || 0) + (at.otros?.[0] || 0);
    const totB = (at.visitas_coordinadas?.[1] || 0) + (at.solventado_llamada?.[1] || 0) + (at.solventado_mensajes?.[1] || 0) + (at.solventado_oficina?.[1] || 0) + (soporteB || 0) + (at.otros?.[1] || 0);
    const totC = (at.visitas_coordinadas?.[2] || 0) + (at.solventado_llamada?.[2] || 0) + (at.solventado_mensajes?.[2] || 0) + (at.solventado_oficina?.[2] || 0) + (soporteC || 0) + (at.otros?.[2] || 0);

    const buildPieOptions = () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 200 },
      layout: { padding: { top: 4, bottom: 4, left: 4, right: 4 } },
      plugins: {
        legend: {
          position: 'bottom',
          align: 'center',
          labels: {
            color: '#0f172a',
            boxWidth: 9,
            padding: 6,
            font: { size: 9.5, weight: '700' },
            generateLabels: (chart) => {
              const ds = chart.data.datasets?.[0];
              const labels = chart.data.labels || [];
              const values = ds?.data || [];
              const total = values.reduce((acc, v) => acc + (Number(v) || 0), 0);
              return labels.map((lbl, idx) => {
                const val = Number(values[idx] || 0);
                const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                return {
                  text: `${lbl}: ${val} (${pct}%)`,
                  fillStyle: ds.backgroundColor[idx],
                  strokeStyle: '#ffffff',
                  lineWidth: 1,
                  hidden: !chart.getDataVisibility(idx),
                  index: idx
                };
              });
            }
          }
        },
        datalabels: {
          color: '#ffffff',
          font: { weight: '800', size: 11 },
          textAlign: 'center',
          textShadowBlur: 4,
          textShadowColor: 'rgba(0,0,0,0.45)',
          formatter: (value, ctx) => {
            const val = Number(value || 0);
            if (val <= 0) return null;
            const total = ctx.dataset.data.reduce((a, b) => a + (Number(b) || 0), 0);
            const pct = total > 0 ? Math.round((val / total) * 100) : 0;
            if (pct < 8) return null;
            return `${val}\n(${pct}%)`;
          }
        }
      }
    });

    const chartPlugins = window.ChartDataLabels ? [window.ChartDataLabels] : [];

    // Chart Agente (filtrando turnos sin nombre/gestión solo si es 0 para no encimar texto)
    if (chartAgenteRef.current) {
      if (chartAgenteInstance.current) chartAgenteInstance.current.destroy();
      const rawAgents = [
        { label: agenteA || 'Turno A', val: totA, color: '#3b82f6' },
        { label: agenteB || 'Turno B', val: totB, color: '#ef4444' },
        { label: agenteC || 'Turno C', val: totC, color: '#84cc16' }
      ];
      const activeAgents = rawAgents.some(a => a.val > 0) ? rawAgents.filter(a => a.val > 0) : rawAgents;
      chartAgenteInstance.current = new Chart(chartAgenteRef.current, {
        type: 'pie',
        data: {
          labels: activeAgents.map(a => a.label),
          datasets: [{
            data: activeAgents.map(a => a.val),
            backgroundColor: activeAgents.map(a => a.color),
            borderColor: '#ffffff',
            borderWidth: 2
          }]
        },
        plugins: chartPlugins,
        options: buildPieOptions()
      });
    }

    // Chart Tipo (ocultar categorías en 0 para evitar '0; 0%' encimado)
    if (chartTipoRef.current) {
      if (chartTipoInstance.current) chartTipoInstance.current.destroy();
      const rawTipos = [
        { label: 'Visitas Coord.', val: (at.visitas_coordinadas?.[0] || 0) + (at.visitas_coordinadas?.[1] || 0) + (at.visitas_coordinadas?.[2] || 0), color: '#2563eb' },
        { label: 'Solv. Llamada', val: (at.solventado_llamada?.[0] || 0) + (at.solventado_llamada?.[1] || 0) + (at.solventado_llamada?.[2] || 0), color: '#dc2626' },
        { label: 'Solv. Mensajes', val: (at.solventado_mensajes?.[0] || 0) + (at.solventado_mensajes?.[1] || 0) + (at.solventado_mensajes?.[2] || 0), color: '#84cc16' },
        { label: 'Solv. Oficina', val: (at.solventado_oficina?.[0] || 0) + (at.solventado_oficina?.[1] || 0) + (at.solventado_oficina?.[2] || 0), color: '#7c3aed' },
        { label: 'Soporte Téc.', val: (soporteA + soporteB + soporteC), color: '#06b6d4' },
        { label: 'Info / Otros', val: (at.otros?.[0] || 0) + (at.otros?.[1] || 0) + (at.otros?.[2] || 0), color: '#f97316' }
      ];
      const activeTipos = rawTipos.some(t => t.val > 0) ? rawTipos.filter(t => t.val > 0) : rawTipos;

      chartTipoInstance.current = new Chart(chartTipoRef.current, {
        type: 'pie',
        data: {
          labels: activeTipos.map(t => t.label),
          datasets: [{
            data: activeTipos.map(t => t.val),
            backgroundColor: activeTipos.map(t => t.color),
            borderColor: '#ffffff',
            borderWidth: 2
          }]
        },
        plugins: chartPlugins,
        options: buildPieOptions()
      });
    }

    // Reajustar tamaño tras estabilizarse el CSS Grid (evita pies desplazados)
    setTimeout(() => {
      try {
        chartAgenteInstance.current?.resize();
        chartTipoInstance.current?.resize();
      } catch (e) {}
    }, 80);
  };

  const reportCaptureRef = useRef(null);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [exportingImg, setExportingImg] = useState(false);
  const [copiedImgFeedback, setCopiedImgFeedback] = useState(false);

  const handleExportReportImage = async (mode = 'download') => {
    const el = reportCaptureRef.current;
    if (!el || exportingImg) return;
    setExportingImg(true);
    try {
      const origCanvases = Array.from(el.querySelectorAll('canvas'));
      const canvasImages = origCanvases.map((c) => {
        try {
          return c.toDataURL('image/png');
        } catch {
          return null;
        }
      });

      const canvas = await html2canvas(el, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        onclone: (clonedDoc) => {
          const root = clonedDoc.querySelector('[data-report-capture="true"]');
          if (root) {
            root.style.width = reportSubTab === 'cuadro-mando' ? '1280px' : '980px';
            root.style.maxWidth = 'none';
            root.style.boxShadow = 'none';
            root.querySelectorAll('[data-expand-on-capture="true"]').forEach((node) => {
              node.style.maxHeight = 'none';
              node.style.overflow = 'visible';
            });
            // Reemplazar canvas en vivo por su snapshot PNG centrado para evitar desplazamientos al reescalar
            const clonedCanvases = Array.from(root.querySelectorAll('canvas'));
            clonedCanvases.forEach((cNode, idx) => {
              const dataUrl = canvasImages[idx];
              if (dataUrl && cNode.parentNode) {
                const img = clonedDoc.createElement('img');
                img.src = dataUrl;
                img.style.display = 'block';
                img.style.margin = '0 auto';
                img.style.maxWidth = '100%';
                img.style.maxHeight = '100%';
                img.style.objectFit = 'contain';
                cNode.parentNode.replaceChild(img, cNode);
              }
            });
          }
        }
      });

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 1.0));
      if (!blob) throw new Error('No se pudo generar la imagen PNG.');

      const tabSlug =
        reportSubTab === 'cuadro-mando' ? 'Reporte_General' :
          reportSubTab === 'actividades' ? 'Resumen_Tecnicos' :
            'Visitas_Dia_Siguiente';
      const filename = `${tabSlug}_${fecha}.png`;

      if (mode === 'copy' && navigator.clipboard && window.ClipboardItem) {
        try {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
          setCopiedImgFeedback(true);
          setTimeout(() => setCopiedImgFeedback(false), 2600);
          return;
        } catch (clipErr) {
          console.warn('Clipboard image write failed, falling back to PNG download:', clipErr);
        }
      }

      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Error exportando imagen:', err);
      alert('No se pudo generar la imagen del reporte. Intenta nuevamente.');
    } finally {
      setExportingImg(false);
    }
  };

  const handleDownloadExcel = async () => {
    setDownloadingExcel(true);
    try {
      let endpoint = '';
      let filename = `Reporte_${reportSubTab}_${fecha}.xlsx`;

      if (reportSubTab === 'calidad') {
        const queryParams = new URLSearchParams({
          fecha: fecha,
          es_instalacion: tipoServicio,
          tecnico: tecnicoFiltro,
          todas_soluciones: todasSoluciones
        });
        endpoint = `/api/admin/reporte_calidad/excel?${queryParams.toString()}`;
        filename = `Reporte_Calidad_${fecha}.xlsx`;
      } else if (reportSubTab === 'actividades') {
        endpoint = `/api/admin/reporte_actividades/excel?fecha=${fecha}&es_instalacion=${tipoServicio}`;
        filename = `Reporte_Actividades_${fecha}.xlsx`;
      } else if (reportSubTab === 'dia-siguiente') {
        endpoint = `/api/admin/reporte_dia_siguiente/excel?fecha=${fecha}`;
        filename = `Reporte_Dia_Siguiente_${fecha}.xlsx`;
      } else if (reportSubTab === 'cuadro-mando') {
        await saveCuadroMandoConfig();
        const queryParams = new URLSearchParams({
          fecha: fecha,
          agente_a: agenteA || '',
          agente_b: agenteB || '',
          agente_c: agenteC || '',
          horario_a: horarioA || '7 AM - 4 PM',
          horario_b: horarioB || '2 PM - 9 PM',
          horario_c: horarioC || '10 AM - 8 PM',
          soporte_a: soporteA || 0,
          soporte_b: soporteB || 0,
          soporte_c: soporteC || 0
        });
        endpoint = `/api/admin/cuadro_mando/excel?${queryParams.toString()}`;
        filename = `Reporte_Cuadro_Mando_${fecha}.xlsx`;
      }

      const res = await fetch(endpoint, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!res.ok) {
        throw new Error("Error en la respuesta del servidor al generar el Excel.");
      }

      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error("Error al descargar Excel:", err);
      alert("No se pudo descargar el archivo Excel. Por favor reintenta.");
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleShareLink = async () => {
    try {
      await saveCuadroMandoConfig();
      const res = await fetch(`/api/admin/cuadro_mando/share_link?fecha=${fecha}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.status === 'ok' && data.url) {
        let copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(data.url);
            copied = true;
          }
        } catch (clipErr) {
          console.warn("Clipboard write failed, using prompt fallback:", clipErr);
        }

        if (copied) {
          alert(`¡Enlace del Reporte Público Gerencial copiado al portapapeles! 🔗\n\n${data.url}`);
        } else {
          window.prompt("Copia el siguiente enlace del Reporte Público Gerencial:", data.url);
        }
      } else {
        alert(data.message || "No se pudo generar el enlace público.");
      }
    } catch (err) {
      console.error("Error al compartir el enlace:", err);
      alert("No se pudo obtener el enlace público. Por favor verifica la conexión.");
    }
  };

  const setViewModeHandler = (mode) => {
    setCalidadViewMode(mode);
    localStorage.setItem('calidad_view_mode', mode);
  };

  const fmtDt = (isoStr) => {
    if (!isoStr) return '-';
    try {
      const d = new Date(isoStr);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = String(d.getFullYear()).substring(2);
      const hours = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      return `${day}/${month}/${year} ${hours}:${mins}`;
    } catch (e) {
      return isoStr;
    }
  };

  const getSolucionBadge = (sol) => {
    const s = (sol || '').toUpperCase();
    if (s.includes('PARCIAL')) {
      return {
        bg: 'rgba(249, 115, 22, 0.12)',
        color: '#ea580c',
        border: 'rgba(249, 115, 22, 0.3)',
        borderCard: '#f97316',
        icon: 'fa-triangle-exclamation',
        label: 'Solución Parcial'
      };
    }
    if (s.includes('CAMBIO DE FO') || s.includes('CAMBIO FO') || s.includes('FIBRA')) {
      return {
        bg: 'rgba(147, 51, 234, 0.12)',
        color: '#9333ea',
        border: 'rgba(147, 51, 234, 0.3)',
        borderCard: '#a855f7',
        icon: 'fa-bolt',
        label: 'Cambio de FO'
      };
    }
    if (s.includes('SATURACIÓN') || s.includes('SATURACION') || s.includes('SIN RESPUESTA') || s.includes('NO SE PUEDE')) {
      return {
        bg: 'rgba(239, 68, 68, 0.12)',
        color: '#dc2626',
        border: 'rgba(239, 68, 68, 0.3)',
        borderCard: '#ef4444',
        icon: 'fa-ban',
        label: 'No Realizada / Pendiente'
      };
    }
    return {
      bg: 'rgba(22, 163, 74, 0.12)',
      color: '#16a34a',
      border: 'rgba(22, 163, 74, 0.3)',
      borderCard: 'var(--primary)',
      icon: 'fa-circle-check',
      label: 'Efectiva'
    };
  };

  return (
    <div id="tab-reportes" className="tab-content active" style={{ display: 'block', padding: '25px', overflowY: 'auto', flexGrow: 1 }}>

      {/* Hero Banner */}
      <div style={{ background: 'var(--card-bg)', padding: '24px 30px', borderRadius: '20px', marginBottom: '25px', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '16px', boxShadow: 'var(--shadow-sm)' }}>
        <div style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#059669', width: '52px', height: '52px', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem', flexShrink: 0 }}>
          <i className="fa-solid fa-file-excel"></i>
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem', color: 'var(--text-main)', fontWeight: 800, letterSpacing: '-0.02em' }}>
            Módulo de Reportes Operativos
          </h1>
          <p style={{ margin: '4px 0 0 0', color: 'var(--sidebar-text)', fontSize: '0.9rem', fontWeight: 500 }}>
            Generación y previsualización de reportes operativos de Futurity para auditoría de calidad y despachos gerenciales.
          </p>
        </div>
      </div>

      {/* Sub-pestañas de Reportes */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '25px', borderBottom: '2px solid var(--border-color)', paddingBottom: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setReportSubTab('calidad')}
          style={{
            background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
            color: reportSubTab === 'calidad' ? 'var(--primary)' : 'var(--sidebar-text)',
            borderBottom: reportSubTab === 'calidad' ? '3px solid var(--primary)' : 'none',
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-clipboard-check"></i> Detalle de Visitas (Calidad)
        </button>

        <button
          type="button"
          onClick={() => setReportSubTab('actividades')}
          style={{
            background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
            color: reportSubTab === 'actividades' ? '#ea580c' : 'var(--sidebar-text)',
            borderBottom: reportSubTab === 'actividades' ? '3px solid #ea580c' : 'none',
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-people-carry-box"></i> Resumen por Técnico
        </button>

        <button
          type="button"
          onClick={() => setReportSubTab('dia-siguiente')}
          style={{
            background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
            color: reportSubTab === 'dia-siguiente' ? '#0284c7' : 'var(--sidebar-text)',
            borderBottom: reportSubTab === 'dia-siguiente' ? '3px solid #0284c7' : 'none',
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-calendar-day"></i> Visitas Día Siguiente
        </button>

        {userRole !== 'AUDITOR' && (
          <button
            type="button"
            onClick={() => setReportSubTab('cuadro-mando')}
            style={{
              background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
              color: reportSubTab === 'cuadro-mando' ? '#1f497d' : 'var(--sidebar-text)',
              borderBottom: reportSubTab === 'cuadro-mando' ? '3px solid #1f497d' : 'none',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <i className="fa-solid fa-gauge-high"></i> Reporte General
          </button>
        )}

        <button
          type="button"
          onClick={() => setReportSubTab('arcotel')}
          style={{
            background: 'none', border: 'none', padding: '10px 18px', fontWeight: 800, fontSize: '0.95rem',
            color: reportSubTab === 'arcotel' ? '#0284c7' : 'var(--sidebar-text)',
            borderBottom: reportSubTab === 'arcotel' ? '3px solid #0284c7' : 'none',
            cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
          }}
        >
          <i className="fa-solid fa-shield-halved"></i> Reportes ARCOTEL
        </button>
      </div>

      {reportSubTab === 'arcotel' ? (
        <ReporteArcotelSubTab token={token} />
      ) : (
        <>
          {/* Filtros de Fecha y Acciones */}
          <div style={{ background: 'var(--card-bg)', padding: '20px 24px', borderRadius: '20px', border: '1px solid var(--border-color)', marginBottom: '25px', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <label style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.82rem', marginBottom: '6px', display: 'block', textTransform: 'uppercase' }}>
                  Fecha del Reporte:
                </label>
                <input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 600 }}
                />
              </div>

              {(reportSubTab === 'calidad' || reportSubTab === 'actividades') && (
                <div style={{ flex: 1, minWidth: '180px' }}>
                  <label style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.82rem', marginBottom: '6px', display: 'block', textTransform: 'uppercase' }}>
                    Tipo de Servicio:
                  </label>
                  <select
                    value={tipoServicio}
                    onChange={(e) => setTipoServicio(e.target.value)}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700, height: '44px' }}
                  >
                    <option value="0">Visitas de Soporte</option>
                    <option value="1">Instalaciones</option>
                  </select>
                </div>
              )}

              {reportSubTab === 'calidad' && (
                <>
                  <div style={{ flex: 1, minWidth: '200px' }}>
                    <label style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.82rem', marginBottom: '6px', display: 'block', textTransform: 'uppercase' }}>
                      <i className="fa-solid fa-user-gear"></i> Técnico:
                    </label>
                    <select
                      value={tecnicoFiltro}
                      onChange={(e) => setTecnicoFiltro(e.target.value)}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700, height: '44px' }}
                    >
                      <option value="TODOS">Todos los Técnicos</option>
                      {tecnicosList.map(t => (
                        <option key={t.id_tecnico} value={t.nombre}>{t.nombre}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ flex: 1, minWidth: '220px' }}>
                    <label style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.82rem', marginBottom: '6px', display: 'block', textTransform: 'uppercase' }}>
                      <i className="fa-solid fa-filter"></i> Soluciones:
                    </label>
                    <select
                      value={todasSoluciones}
                      onChange={(e) => setTodasSoluciones(e.target.value)}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 700, height: '44px' }}
                    >
                      <option value="1">Todas (Efectivas, Parciales, FO)</option>
                      <option value="0">Solo Visitas Efectivas</option>
                    </select>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={loadReportData}
                  style={{ background: 'var(--profile-bg)', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '11px 20px', borderRadius: '12px', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <i className="fa-solid fa-arrows-rotate"></i> Actualizar Vista
                </button>

                {reportSubTab === 'cuadro-mando' && (
                  <button
                    type="button"
                    onClick={handleShareLink}
                    style={{ background: '#4f46e5', color: 'white', border: 'none', padding: '11px 18px', borderRadius: '12px', fontWeight: 800, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)' }}
                  >
                    <i className="fa-solid fa-share-nodes"></i> Compartir Link
                  </button>
                )}

                {(reportSubTab === 'cuadro-mando' || reportSubTab === 'actividades' || reportSubTab === 'dia-siguiente') && (
                  <>
                    <button
                      type="button"
                      disabled={exportingImg || loading}
                      onClick={() => handleExportReportImage('copy')}
                      style={{
                        background: copiedImgFeedback ? '#16a34a' : '#0f172a',
                        color: 'white', border: 'none', padding: '11px 18px', borderRadius: '12px', fontWeight: 800, fontSize: '0.88rem',
                        cursor: exportingImg ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '7px',
                        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.2)', opacity: exportingImg ? 0.7 : 1
                      }}
                    >
                      <i className={`fa-solid ${copiedImgFeedback ? 'fa-check' : 'fa-copy'}`}></i>
                      {copiedImgFeedback ? '¡Imagen Copiada!' : 'Copiar Imagen'}
                    </button>

                    <button
                      type="button"
                      disabled={exportingImg || loading}
                      onClick={() => handleExportReportImage('download')}
                      style={{
                        background: '#dc2626',
                        color: 'white', border: 'none', padding: '11px 18px', borderRadius: '12px', fontWeight: 800, fontSize: '0.88rem',
                        cursor: exportingImg ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '7px',
                        boxShadow: '0 4px 12px rgba(220, 38, 38, 0.25)', opacity: exportingImg ? 0.7 : 1
                      }}
                    >
                      <i className={`fa-solid ${exportingImg ? 'fa-spinner fa-spin' : 'fa-camera'}`}></i>
                      {exportingImg ? 'Generando...' : 'Descargar Imagen (PNG)'}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={downloadingExcel}
                  onClick={handleDownloadExcel}
                  style={{
                    background: reportSubTab === 'calidad' ? '#16a34a' : reportSubTab === 'actividades' ? '#ea580c' : reportSubTab === 'dia-siguiente' ? '#0284c7' : '#1f497d',
                    color: 'white', border: 'none', padding: '11px 24px', borderRadius: '12px', fontWeight: 800, fontSize: '0.9rem', cursor: downloadingExcel ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)', opacity: downloadingExcel ? 0.7 : 1
                  }}
                >
                  <i className={`fa-solid ${downloadingExcel ? 'fa-spinner fa-spin' : 'fa-file-excel'}`}></i>
                  {downloadingExcel ? 'Generando Excel...' : 'Descargar Reporte Excel'}
                </button>
              </div>
            </div>
          </div>

          {/* Configuración de Turnos del Cuadro de Mando (Visible solo en 'cuadro-mando') */}
          {reportSubTab === 'cuadro-mando' && (
            <div style={{ background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)', padding: '20px 24px', marginBottom: '25px', boxShadow: 'var(--shadow-sm)' }}>
              <h4 style={{ margin: '0 0 15px 0', color: 'var(--text-main)', fontWeight: 800, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="fa-solid fa-sliders" style={{ color: '#4f46e5' }}></i> Configuración de Turnos y Gestión Manual
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                {/* Turno A */}
                <div style={{ background: 'var(--profile-bg)', padding: '16px', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
                  <strong style={{ color: '#4f46e5', display: 'block', marginBottom: '10px', fontSize: '0.85rem' }}>TURNO A</strong>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Asesor:</label>
                    <select value={agenteA} onChange={(e) => handleAgenteChange('A', e.target.value)} style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }}>
                      {agentesList.map((a, i) => <option key={i} value={a}>{a}</option>)}
                      <option value="Sin asignar">Sin asignar</option>
                    </select>
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Horario:</label>
                    <select
                      value={horarioA}
                      onChange={(e) => handleHorarioChange('A', e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 600 }}
                    >
                      {LISTA_HORARIOS_TURNO.map((h, i) => <option key={i} value={h}>{h}</option>)}
                      {!LISTA_HORARIOS_TURNO.includes(horarioA) && horarioA && <option value={horarioA}>{horarioA}</option>}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Soporte Técnicos VT (Manual):</label>
                    <input type="number" min="0" value={soporteA} onChange={(e) => handleSoporteChange('A', e.target.value)} style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }} />
                  </div>
                </div>

                {/* Turno B */}
                <div style={{ background: 'var(--profile-bg)', padding: '16px', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
                  <strong style={{ color: '#10b981', display: 'block', marginBottom: '10px', fontSize: '0.85rem' }}>TURNO B</strong>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Asesor:</label>
                    <select value={agenteB} onChange={(e) => handleAgenteChange('B', e.target.value)} style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }}>
                      {agentesList.map((a, i) => <option key={i} value={a}>{a}</option>)}
                      <option value="Sin asignar">Sin asignar</option>
                    </select>
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Horario:</label>
                    <select
                      value={horarioB}
                      onChange={(e) => handleHorarioChange('B', e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 600 }}
                    >
                      {LISTA_HORARIOS_TURNO.map((h, i) => <option key={i} value={h}>{h}</option>)}
                      {!LISTA_HORARIOS_TURNO.includes(horarioB) && horarioB && <option value={horarioB}>{horarioB}</option>}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Soporte Técnicos VT (Manual):</label>
                    <input type="number" min="0" value={soporteB} onChange={(e) => handleSoporteChange('B', e.target.value)} style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }} />
                  </div>
                </div>

                {/* Turno C */}
                <div style={{ background: 'var(--profile-bg)', padding: '16px', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
                  <strong style={{ color: '#ea580c', display: 'block', marginBottom: '10px', fontSize: '0.85rem' }}>TURNO C</strong>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Asesor:</label>
                    <select value={agenteC} onChange={(e) => handleAgenteChange('C', e.target.value)} style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }}>
                      {agentesList.map((a, i) => <option key={i} value={a}>{a}</option>)}
                      <option value="Sin asignar">Sin asignar</option>
                    </select>
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Horario:</label>
                    <select
                      value={horarioC}
                      onChange={(e) => handleHorarioChange('C', e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)', fontWeight: 600 }}
                    >
                      {LISTA_HORARIOS_TURNO.map((h, i) => <option key={i} value={h}>{h}</option>)}
                      {!LISTA_HORARIOS_TURNO.includes(horarioC) && horarioC && <option value={horarioC}>{horarioC}</option>}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--sidebar-text)', display: 'block', marginBottom: '4px' }}>Soporte Técnicos VT (Manual):</label>
                    <input type="number" min="0" value={soporteC} onChange={(e) => handleSoporteChange('C', e.target.value)} style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-main)' }} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* KPI Conteo Global */}
          {reportSubTab !== 'cuadro-mando' && (
            <div style={{ background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--border-color)', padding: '20px 24px', marginBottom: '25px', display: 'flex', alignItems: 'center', gap: '16px', boxShadow: 'var(--shadow-sm)' }}>
              <div style={{ background: 'rgba(5, 150, 105, 0.12)', color: '#059669', width: '48px', height: '48px', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem' }}>
                <i className="fa-solid fa-chart-line"></i>
              </div>
              <div>
                <span style={{ fontSize: '0.78rem', color: 'var(--sidebar-text)', fontWeight: 800, textTransform: 'uppercase' }}>
                  Total Visitas / Actividades Registradas en Vista Previa
                </span>
                <h3 style={{ margin: 0, fontSize: '1.9rem', color: 'var(--text-main)', fontWeight: 900 }}>
                  {totalKpi}
                </h3>
              </div>
            </div>
          )}

          {/* Previsualización de Datos */}
          <div style={{ background: 'var(--card-bg)', borderRadius: '24px', border: '1px solid var(--border-color)', padding: '26px', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid var(--border-color)', paddingBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.25rem', fontWeight: 850, display: 'flex', alignItems: 'center', gap: '10px' }}>
                <i className="fa-solid fa-magnifying-glass-chart" style={{ color: 'var(--primary)' }}></i>
                {reportSubTab === 'calidad' && 'Previsualización: Detalle de Visitas (Calidad)'}
                {reportSubTab === 'actividades' && 'Previsualización: Resumen por Técnico'}
                {reportSubTab === 'dia-siguiente' && 'Previsualización: Visitas del Día Siguiente'}
                {reportSubTab === 'cuadro-mando' && 'Previsualización: Cuadro de Mando Diario'}
              </h3>

              {reportSubTab === 'calidad' && (
                <div style={{ display: 'flex', gap: '6px', background: 'var(--profile-bg)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                  <button
                    type="button"
                    onClick={() => setViewModeHandler('table')}
                    style={{ border: 'none', background: calidadViewMode === 'table' ? 'var(--primary)' : 'transparent', color: calidadViewMode === 'table' ? 'white' : 'var(--sidebar-text)', padding: '6px 14px', fontSize: '0.8rem', fontWeight: 800, borderRadius: '8px', cursor: 'pointer' }}
                  >
                    <i className="fa-solid fa-table"></i> Vista Tabla
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewModeHandler('cards')}
                    style={{ border: 'none', background: calidadViewMode === 'cards' ? 'var(--primary)' : 'transparent', color: calidadViewMode === 'cards' ? 'white' : 'var(--sidebar-text)', padding: '6px 14px', fontSize: '0.8rem', fontWeight: 800, borderRadius: '8px', cursor: 'pointer' }}
                  >
                    <i className="fa-solid fa-table-cells-large"></i> Fichas de Auditoría
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--sidebar-text)' }}>
                <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '2.5rem', color: 'var(--primary)', marginBottom: '15px' }}></i>
                <p style={{ margin: 0, fontWeight: 700 }}>Generando vista previa del reporte...</p>
              </div>
            ) : (
              <>
                {/* SUBTAB 1: CALIDAD */}
                {reportSubTab === 'calidad' && (
                  <>
                    {calidadViewMode === 'table' ? (
                      <div style={{ overflowX: 'auto', maxHeight: '550px', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                          <thead>
                            <tr style={{ background: 'var(--profile-bg)', borderBottom: '1px solid var(--border-color)', color: 'var(--sidebar-text)', fontWeight: 800 }}>
                              <th style={{ padding: '14px 16px', textAlign: 'center', width: '50px' }}>#</th>
                              <th style={{ padding: '14px 16px' }}>Fecha Registro</th>
                              <th style={{ padding: '14px 16px', textAlign: 'center' }}>Contrato</th>
                              <th style={{ padding: '14px 16px' }}>Cliente</th>
                              <th style={{ padding: '14px 16px' }}>Teléfonos</th>
                              <th style={{ padding: '14px 16px' }}>Sector</th>
                              <th style={{ padding: '14px 16px' }}>Servicio</th>
                              <th style={{ padding: '14px 16px' }}>Solución Técnico</th>
                              <th style={{ padding: '14px 16px' }}>Observación Técnico</th>
                              <th style={{ padding: '14px 16px' }}>Técnico(s)</th>
                              <th style={{ padding: '14px 16px' }}>Finalización</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dataCalidad.length > 0 ? (
                              dataCalidad.map((v, idx) => (
                                <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                  <td style={{ padding: '14px 16px', textAlign: 'center', fontWeight: 800 }}>{idx + 1}</td>
                                  <td style={{ padding: '14px 16px', color: 'var(--sidebar-text)', whiteSpace: 'nowrap' }}>{fmtDt(v.fecha_registro)}</td>
                                  <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                                    <span style={{ background: 'rgba(2, 132, 199, 0.12)', color: '#0284c7', padding: '4px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.78rem' }}>
                                      {v.contrato || '-'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '14px 16px', fontWeight: 800, color: 'var(--text-main)' }}>{v.cliente}</td>
                                  <td style={{ padding: '14px 16px', color: 'var(--sidebar-text)' }}>{v.telefonos || ''}</td>
                                  <td style={{ padding: '14px 16px', fontWeight: 700 }}>{v.sector}</td>
                                  <td style={{ padding: '14px 16px' }}>
                                    <span style={{ background: '#e0f2fe', color: '#0369a1', fontSize: '0.75rem', fontWeight: 800, padding: '3px 8px', borderRadius: '6px' }}>
                                      {v.servicio || ''}
                                    </span>
                                  </td>
                                  <td style={{ padding: '14px 16px', color: '#16a34a', fontWeight: 600, maxWidth: '200px' }}>{v.solucion_tecnico || ''}</td>
                                  <td style={{ padding: '14px 16px', color: 'var(--sidebar-text)', fontStyle: 'italic', maxWidth: '220px' }}>{v.observacion_tecnico || 'Sin observaciones.'}</td>
                                  <td style={{ padding: '14px 16px', fontWeight: 700, color: '#4f46e5' }}>
                                    {v.tecnico_principal}{v.tecnico_apoyo ? ` / ${v.tecnico_apoyo}` : ''}
                                  </td>
                                  <td style={{ padding: '14px 16px', fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtDt(v.hora_fin_visita)}</td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan="11" style={{ padding: '50px', textAlign: 'center', color: 'var(--sidebar-text)', fontWeight: 600 }}>
                                  No hay visitas efectivas registradas en esta fecha.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      /* Cards View */
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '20px', maxHeight: '580px', overflowY: 'auto', paddingRight: '4px' }}>
                        {dataCalidad.length > 0 ? (
                          dataCalidad.map((v, idx) => {
                            const solBadge = getSolucionBadge(v.solucion_tecnico);
                            const extraPhotos = [v.foto_extra_1, v.foto_extra_2, v.foto_extra_3, v.foto_extra_4].filter(Boolean);

                            return (
                              <div key={idx} style={{ background: 'var(--profile-bg)', borderRadius: '16px', border: '1px solid var(--border-color)', borderLeft: `5px solid ${solBadge.borderCard}`, padding: '22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
                                  <div>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--primary)', fontWeight: 800, textTransform: 'uppercase' }}>Contrato #{v.contrato || '-'}</span>
                                    <h4 style={{ margin: '4px 0 0 0', fontSize: '1.2rem', color: 'var(--text-main)', fontWeight: 850 }}>{v.cliente}</h4>
                                    <div style={{ fontSize: '0.85rem', color: 'var(--sidebar-text)', marginTop: '4px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                                      <span>📞 {v.telefonos}</span>
                                      <span>|</span>
                                      <span>📍 Sector: {v.sector}</span>
                                      <span>|</span>
                                      <span>🆔 VT-{v.id_visita}</span>
                                    </div>
                                  </div>
                                  <div style={{ textAlign: 'right' }}>
                                    <span style={{ background: '#e0f2fe', color: '#0369a1', fontSize: '0.75rem', fontWeight: 800, padding: '4px 10px', borderRadius: '6px', textTransform: 'uppercase', display: 'inline-block', marginBottom: '4px' }}>{v.servicio}</span>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--sidebar-text)' }}>⏰ Cierre: {fmtDt(v.hora_fin_visita)}</div>
                                  </div>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: '20px' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.85rem', borderRight: '1px solid var(--border-color)', paddingRight: '15px' }}>
                                    <div><strong>👥 Técnico(s):</strong> <span style={{ color: '#4f46e5', fontWeight: 700 }}>{v.tecnico_principal}{v.tecnico_apoyo ? ` / ${v.tecnico_apoyo}` : ''}</span></div>
                                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                                      <strong>🛠️ Solución Aplicada:</strong>
                                      <span style={{ color: solBadge.color, fontWeight: 700 }}>{v.solucion_tecnico}</span>
                                      <span style={{ background: solBadge.bg, color: solBadge.color, border: `1px solid ${solBadge.border}`, fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                        <i className={`fa-solid ${solBadge.icon}`}></i> {solBadge.label}
                                      </span>
                                    </div>
                                    <div><strong>📝 Observación Técnico:</strong> <span style={{ color: 'var(--sidebar-text)', fontStyle: 'italic' }}>{v.observacion_tecnico || 'Sin observaciones.'}</span></div>
                                    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '10px', marginTop: '6px', fontSize: '0.8rem' }}>
                                      <div><strong>ONU Instalada:</strong> {v.modelo_onu || 'N/A'}</div>
                                      <div><strong>Router Instalado:</strong> {v.modelo_router || 'N/A'}</div>
                                      {v.coordenadas_tecnico && (
                                        <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--border-color)' }}>
                                          <strong>📍 GPS Cierre:</strong> {v.coordenadas_tecnico}
                                          <a href={`https://maps.google.com/?q=${v.coordenadas_tecnico}`} target="_blank" rel="noreferrer" style={{ marginLeft: '8px', color: '#0284c7', fontWeight: 800, textDecoration: 'none' }}>Ver Mapa</a>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Evidencias Visuales */}
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    <strong style={{ fontSize: '0.75rem', color: 'var(--sidebar-text)', textTransform: 'uppercase' }}>Evidencias de Cierre</strong>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                                      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '8px', textAlign: 'center' }}>
                                        <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Equipos:</div>
                                        {v.foto_equipos ? (
                                          <img src={`/static/uploads/${v.foto_equipos}`} alt="Equipos" style={{ maxHeight: '70px', maxWidth: '100%', borderRadius: '4px', cursor: 'pointer' }} onClick={() => setPreviewPhoto(`/static/uploads/${v.foto_equipos}`)} />
                                        ) : <span style={{ fontSize: '0.75rem', color: 'var(--sidebar-text)' }}>Sin foto</span>}
                                      </div>

                                      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '8px', textAlign: 'center' }}>
                                        <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>Firma:</div>
                                        {v.firma_cliente ? (
                                          v.firma_cliente.includes('SIN_FIRMA') ? (
                                            <span style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: 700 }}>⚠️ Sin Firma</span>
                                          ) : (
                                            <img src={`/static/uploads/${v.firma_cliente}`} alt="Firma" style={{ maxHeight: '65px', maxWidth: '100%', borderRadius: '4px', cursor: 'pointer' }} onClick={() => setPreviewPhoto(`/static/uploads/${v.firma_cliente}`)} />
                                          )
                                        ) : <span style={{ fontSize: '0.75rem', color: 'var(--sidebar-text)' }}>Sin firma</span>}
                                      </div>

                                      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '8px', textAlign: 'center' }}>
                                        <div style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--sidebar-text)', marginBottom: '4px' }}>
                                          Extras ({extraPhotos.length}):
                                        </div>
                                        {extraPhotos.length > 0 ? (
                                          <div style={{ display: 'flex', justifyContent: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                            {extraPhotos.map((f, fIdx) => (
                                              <img
                                                key={fIdx}
                                                src={`/static/uploads/${f}`}
                                                alt={`Extra ${fIdx + 1}`}
                                                style={{ maxHeight: '65px', maxWidth: extraPhotos.length > 1 ? '45%' : '100%', borderRadius: '4px', cursor: 'pointer', objectFit: 'cover' }}
                                                onClick={() => setPreviewPhoto(`/static/uploads/${f}`)}
                                              />
                                            ))}
                                          </div>
                                        ) : <span style={{ fontSize: '0.75rem', color: 'var(--sidebar-text)' }}>0 fotos</span>}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div style={{ textAlign: 'center', padding: '50px', color: 'var(--sidebar-text)', fontWeight: 600 }}>No hay visitas registradas para esta fecha.</div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* SUBTAB 2: ACTIVIDADES */}
                {reportSubTab === 'actividades' && (() => {
                  const totalActividades = dataActividades.reduce((acc, g) => acc + (Number(g.total) || 0), 0);
                  return (
                    <div
                      ref={reportCaptureRef}
                      data-report-capture="true"
                      style={{ background: '#ffffff', color: '#0f172a', borderRadius: '16px', border: '1px solid #cbd5e1', padding: '18px', boxShadow: '0 2px 10px rgba(0,0,0,0.04)' }}
                    >
                      {/* Encabezado Ejecutivo para captura */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px', paddingBottom: '12px', borderBottom: '2px solid #ea580c' }}>
                        <div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.01em' }}>
                            🛠️ RESUMEN DE ACTIVIDADES POR TÉCNICO
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#475569', fontWeight: 700, marginTop: '2px' }}>
                            Fecha: <strong style={{ color: '#0f172a' }}>{fecha}</strong> · Área: <strong style={{ color: '#ea580c' }}>{tipoServicio === '1' ? 'Instalaciones' : 'Visitas de Soporte'}</strong>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>
                            👷 Técnicos: <strong style={{ color: '#0f172a' }}>{dataActividades.length}</strong>
                          </span>
                          <span style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: '10px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 800, color: '#c2410c' }}>
                            ✅ Total Realizadas: <strong style={{ fontSize: '0.92rem' }}>{totalActividades}</strong>
                          </span>
                        </div>
                      </div>

                      <div data-expand-on-capture="true" style={{ overflowX: 'auto', maxHeight: '600px', borderRadius: '12px', border: '1px solid #cbd5e1' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.86rem', background: '#ffffff' }}>
                          <thead>
                            <tr style={{ background: '#1f497d', color: '#ffffff', fontWeight: 800 }}>
                              <th style={{ padding: '11px 14px', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Técnico de Campo</th>
                              <th style={{ padding: '11px 14px', borderRight: '1px solid rgba(255,255,255,0.2)' }}>Actividad Realizada</th>
                              <th style={{ padding: '11px 14px', textAlign: 'center', borderRight: '1px solid rgba(255,255,255,0.2)', width: '95px' }}>Cantidad</th>
                              <th style={{ padding: '11px 14px', textAlign: 'center', width: '120px' }}>Total Técnico</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dataActividades.length > 0 ? (
                              dataActividades.map((group, idx) => (
                                <React.Fragment key={idx}>
                                  {group.actividades?.map((act, aIdx) => (
                                    <tr key={aIdx} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                      {aIdx === 0 && (
                                        <td rowSpan={group.actividades.length} style={{ padding: '11px 14px', fontWeight: 850, color: '#0f172a', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', background: idx % 2 === 0 ? '#f8fafc' : '#f1f5f9' }}>
                                          🛠️ {group.tecnico}
                                        </td>
                                      )}
                                      <td style={{ padding: '9px 14px', fontWeight: 600, color: '#1e293b', borderRight: '1px solid #e2e8f0' }}>{act.actividad || act.nombre}</td>
                                      <td style={{ padding: '9px 14px', textAlign: 'center', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #e2e8f0' }}>{act.cantidad}</td>
                                      {aIdx === 0 && (
                                        <td rowSpan={group.actividades.length} style={{ padding: '11px 14px', textAlign: 'center', fontWeight: 900, color: '#c2410c', background: '#fff7ed', fontSize: '1.1rem', verticalAlign: 'middle' }}>
                                          {group.total}
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </React.Fragment>
                              ))
                            ) : (
                              <tr>
                                <td colSpan="4" style={{ padding: '40px', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                                  No hay actividades finalizadas en esta fecha.
                                </td>
                              </tr>
                            )}
                          </tbody>
                          {dataActividades.length > 0 && (
                            <tfoot>
                              <tr style={{ background: '#0f172a', color: '#ffffff', fontWeight: 900 }}>
                                <td colSpan="2" style={{ padding: '10px 14px', textAlign: 'right', textTransform: 'uppercase', fontSize: '0.82rem' }}>
                                  TOTAL GENERAL DEL DÍA
                                </td>
                                <td style={{ padding: '10px 14px', textAlign: 'center', fontSize: '0.95rem' }}>{totalActividades}</td>
                                <td style={{ padding: '10px 14px', textAlign: 'center', background: '#ea580c', color: '#ffffff', fontSize: '1.05rem' }}>{totalActividades}</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {/* SUBTAB 3: DÍA SIGUIENTE */}
                {reportSubTab === 'dia-siguiente' && (() => {
                  const generadasHoy = dataDiaSiguiente.filter(r => r.grupo === 'HOY').length;
                  const reagendadasAnt = dataDiaSiguiente.length - generadasHoy;
                  return (
                    <div
                      ref={reportCaptureRef}
                      data-report-capture="true"
                      style={{ background: '#ffffff', color: '#0f172a', borderRadius: '16px', border: '1px solid #cbd5e1', padding: '18px', boxShadow: '0 2px 10px rgba(0,0,0,0.04)' }}
                    >
                      {/* Encabezado Ejecutivo para captura */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px', paddingBottom: '12px', borderBottom: '2px solid #0284c7' }}>
                        <div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.01em' }}>
                            📅 VISITAS GENERADAS PARA EL DÍA SIGUIENTE
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#475569', fontWeight: 700, marginTop: '2px' }}>
                            Fecha de consulta: <strong style={{ color: '#0f172a' }}>{fecha}</strong>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '10px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 800, color: '#15803d' }}>
                            🆕 Generadas Hoy: <strong>{generadasHoy}</strong>
                          </span>
                          <span style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '10px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 800, color: '#b45309' }}>
                            🔄 Reagendadas / Ant.: <strong>{reagendadasAnt}</strong>
                          </span>
                          <span style={{ background: '#f0f9ff', border: '1px solid #7dd3fc', borderRadius: '10px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 800, color: '#0369a1' }}>
                            📋 Total Mañana: <strong style={{ fontSize: '0.92rem' }}>{dataDiaSiguiente.length}</strong>
                          </span>
                        </div>
                      </div>

                      <div data-expand-on-capture="true" style={{ overflowX: 'auto', maxHeight: '600px', borderRadius: '12px', border: '1px solid #cbd5e1' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.84rem', background: '#ffffff' }}>
                          <thead>
                            <tr style={{ background: '#1f497d', color: '#ffffff', fontWeight: 800 }}>
                              <th style={{ padding: '11px 12px', textAlign: 'center', width: '44px' }}>#</th>
                              <th style={{ padding: '11px 12px', whiteSpace: 'nowrap' }}>Fecha Registro</th>
                              <th style={{ padding: '11px 12px' }}>Cliente</th>
                              <th style={{ padding: '11px 12px' }}>Sector</th>
                              <th style={{ padding: '11px 12px' }}>Problema</th>
                              <th style={{ padding: '11px 12px', textAlign: 'center' }}>Grupo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dataDiaSiguiente.length > 0 ? (
                              dataDiaSiguiente.map((r, idx) => (
                                <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                  <td style={{ padding: '9px 12px', textAlign: 'center', fontWeight: 800, color: '#0284c7' }}>{idx + 1}</td>
                                  <td style={{ padding: '9px 12px', color: '#475569', whiteSpace: 'nowrap', fontSize: '0.78rem', fontWeight: 600 }}>{fmtDt(r.fecha_registro)}</td>
                                  <td style={{ padding: '9px 12px', fontWeight: 800, color: '#0f172a' }}>{r.cliente}</td>
                                  <td style={{ padding: '9px 12px', fontWeight: 700, color: '#334155' }}>{r.sector}</td>
                                  <td style={{ padding: '9px 12px', color: '#b91c1c', fontWeight: 700 }}>{r.problema}</td>
                                  <td style={{ padding: '9px 12px', textAlign: 'center', fontWeight: 800, whiteSpace: 'nowrap' }}>
                                    <span style={{ background: r.grupo === 'HOY' ? '#dcfce7' : '#fef3c7', color: r.grupo === 'HOY' ? '#15803d' : '#b45309', padding: '4px 10px', borderRadius: '6px', fontSize: '0.72rem', border: r.grupo === 'HOY' ? '1px solid #86efac' : '1px solid #fcd34d' }}>
                                      {r.grupo === 'HOY' ? 'GENERADAS HOY' : 'REAGENDADAS Y ANTERIORES'}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan="6" style={{ padding: '40px', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
                                  No hay visitas programadas para el día siguiente.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {/* SUBTAB 4: CUADRO DE MANDO COMPLETO */}
                {reportSubTab === 'cuadro-mando' && (
                  <div>
                    {dataCuadroMando ? (
                      <div
                        ref={reportCaptureRef}
                        data-report-capture="true"
                        style={{ background: '#ffffff', color: '#0f172a', borderRadius: '16px', border: '1px solid #cbd5e1', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', boxSizing: 'border-box', width: '100%', overflow: 'hidden' }}
                      >
                        {/* Encabezado Ejecutivo compacto con Fecha */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #1f497d', paddingBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ fontWeight: 900, fontSize: '1rem', color: '#1f497d', letterSpacing: '-0.01em' }}>
                            📊 REPORTE GENERAL DE OPERACIONES & CALL CENTER — FUTURITY
                          </div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', background: '#f1f5f9', padding: '4px 12px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
                            📅 Fecha: {fecha}
                          </div>
                        </div>

                        {/* Grid Rectangular Ejecutivo: Izquierda (Call Center + 2 Gráficas debajo) | Derecha (Visitas + Daños) */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.06fr) minmax(0, 1fr)', gap: '14px', alignItems: 'start', width: '100%' }}>
                          {/* COLUMNA IZQUIERDA: Tabla Call Center + Pasteles debajo */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
                            <div style={{ border: '1px solid #94a3b8', borderRadius: '12px', overflow: 'hidden', background: '#ffffff' }}>
                              <div style={{ background: '#1f497d', color: 'white', padding: '8px 10px', fontSize: '0.84rem', fontWeight: 900, textAlign: 'center', textTransform: 'uppercase' }}>
                                ATENCIONES DIARIAS POR CALL CENTER
                              </div>
                              <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
                                      <th style={{ padding: '7px 8px', textAlign: 'left', background: '#8064a2', color: 'white', fontWeight: 800 }}>HORARIO</th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#d9e1f2', color: '#000', fontWeight: 800 }}>HORARIO A<br /><span style={{ fontSize: '0.67rem', fontWeight: 600 }}>{horarioA}</span></th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#e2efda', color: '#000', fontWeight: 800 }}>HORARIO B<br /><span style={{ fontSize: '0.67rem', fontWeight: 600 }}>{horarioB}</span></th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#fce4d6', color: '#000', fontWeight: 800 }}>HORARIO C<br /><span style={{ fontSize: '0.67rem', fontWeight: 600 }}>{horarioC}</span></th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#f2f2f2', color: '#000', fontWeight: 800 }}>TOTAL CC</th>
                                    </tr>
                                    <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
                                      <th style={{ padding: '7px 8px', textAlign: 'left', background: '#8064a2', color: 'white', fontWeight: 800 }}>AGENTE DE TURNO</th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#d9e1f2', color: '#000', fontWeight: 800 }}>{agenteA || '-'}</th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#e2efda', color: '#000', fontWeight: 800 }}>{agenteB || '-'}</th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#fce4d6', color: '#000', fontWeight: 800 }}>{agenteC || '-'}</th>
                                      <th style={{ padding: '7px 6px', textAlign: 'center', background: '#f2f2f2', color: '#1f497d', fontWeight: 900, fontSize: '1.02rem' }}>
                                        {
                                          (dataCuadroMando.atenciones?.visitas_coordinadas?.[0] || 0) + (dataCuadroMando.atenciones?.visitas_coordinadas?.[1] || 0) + (dataCuadroMando.atenciones?.visitas_coordinadas?.[2] || 0) +
                                          (dataCuadroMando.atenciones?.solventado_llamada?.[0] || 0) + (dataCuadroMando.atenciones?.solventado_llamada?.[1] || 0) + (dataCuadroMando.atenciones?.solventado_llamada?.[2] || 0) +
                                          (dataCuadroMando.atenciones?.solventado_mensajes?.[0] || 0) + (dataCuadroMando.atenciones?.solventado_mensajes?.[1] || 0) + (dataCuadroMando.atenciones?.solventado_mensajes?.[2] || 0) +
                                          (dataCuadroMando.atenciones?.solventado_oficina?.[0] || 0) + (dataCuadroMando.atenciones?.solventado_oficina?.[1] || 0) + (dataCuadroMando.atenciones?.solventado_oficina?.[2] || 0) +
                                          (soporteA + soporteB + soporteC) +
                                          (dataCuadroMando.atenciones?.otros?.[0] || 0) + (dataCuadroMando.atenciones?.otros?.[1] || 0) + (dataCuadroMando.atenciones?.otros?.[2] || 0)
                                        }
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {[
                                      { label: "VISITAS COORDINADAS", key: 'visitas_coordinadas' },
                                      { label: "SOLVENTADO POR LLAMADA", key: 'solventado_llamada' },
                                      { label: "SOLVENTADO POR MENSAJES", key: 'solventado_mensajes' },
                                      { label: "SOLVENTADO EN OFICINA", key: 'solventado_oficina' },
                                      { label: "SOPORTE A TÉCNICOS VT / INST", manual: [soporteA, soporteB, soporteC] },
                                      { label: "INFO / TRANSFERENCIAS - OTROS", key: 'otros' }
                                    ].map((row, rIdx) => {
                                      const vals = row.manual ? row.manual : (dataCuadroMando.atenciones?.[row.key] || [0, 0, 0]);
                                      const totalRow = vals[0] + vals[1] + vals[2];
                                      return (
                                        <tr key={rIdx} style={{ borderBottom: '1px solid #cbd5e1' }}>
                                          <td style={{ padding: '6px 8px', fontWeight: 800, background: '#8064a2', color: 'white', fontSize: '0.73rem' }}>{row.label}</td>
                                          <td style={{ padding: '6px 6px', textAlign: 'center', background: '#d9e1f2', color: '#000', fontWeight: 700 }}>{vals[0]}</td>
                                          <td style={{ padding: '6px 6px', textAlign: 'center', background: '#e2efda', color: '#000', fontWeight: 700 }}>{vals[1]}</td>
                                          <td style={{ padding: '6px 6px', textAlign: 'center', background: '#fce4d6', color: '#000', fontWeight: 700 }}>{vals[2]}</td>
                                          <td style={{ padding: '6px 6px', textAlign: 'center', background: '#f2f2f2', color: '#1f497d', fontWeight: 900 }}>{totalRow}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                  {(() => {
                                    const at = dataCuadroMando.atenciones || {};
                                    const totA = (at.visitas_coordinadas?.[0] || 0) + (at.solventado_llamada?.[0] || 0) + (at.solventado_mensajes?.[0] || 0) + (at.solventado_oficina?.[0] || 0) + (soporteA || 0) + (at.otros?.[0] || 0);
                                    const totB = (at.visitas_coordinadas?.[1] || 0) + (at.solventado_llamada?.[1] || 0) + (at.solventado_mensajes?.[1] || 0) + (at.solventado_oficina?.[1] || 0) + (soporteB || 0) + (at.otros?.[1] || 0);
                                    const totC = (at.visitas_coordinadas?.[2] || 0) + (at.solventado_llamada?.[2] || 0) + (at.solventado_mensajes?.[2] || 0) + (at.solventado_oficina?.[2] || 0) + (soporteC || 0) + (at.otros?.[2] || 0);
                                    const totGeneral = totA + totB + totC;
                                    return (
                                      <tfoot>
                                        <tr style={{ borderTop: '2px solid #334155', fontWeight: 900 }}>
                                          <td style={{ padding: '8px 8px', textAlign: 'left', fontWeight: 900, background: '#0f172a', color: 'white', textTransform: 'uppercase', fontSize: '0.73rem' }}>TOTAL GESTIONES</td>
                                          <td style={{ padding: '8px 6px', textAlign: 'center', background: '#d9e1f2', color: '#1f497d', fontWeight: 900, fontSize: '0.96rem' }}>{totA}</td>
                                          <td style={{ padding: '8px 6px', textAlign: 'center', background: '#e2efda', color: '#1f497d', fontWeight: 900, fontSize: '0.96rem' }}>{totB}</td>
                                          <td style={{ padding: '8px 6px', textAlign: 'center', background: '#fce4d6', color: '#1f497d', fontWeight: 900, fontSize: '0.96rem' }}>{totC}</td>
                                          <td style={{ padding: '8px 6px', textAlign: 'center', background: '#1f497d', color: 'white', fontWeight: 900, fontSize: '1.05rem' }}>{totGeneral}</td>
                                        </tr>
                                      </tfoot>
                                    );
                                  })()}
                                </table>
                              </div>
                            </div>

                            {/* Gráficas Chart.js nítidas directamente debajo de Call Center */}
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '12px', width: '100%' }}>
                              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '10px', textAlign: 'center', minWidth: 0, overflow: 'hidden', boxSizing: 'border-box' }}>
                                <h5 style={{ margin: '0 0 6px 0', color: '#0f172a', fontWeight: 900, fontSize: '0.8rem' }}>GESTIÓN POR AGENTE</h5>
                                <div style={{ height: '270px', width: '100%', position: 'relative' }}>
                                  <canvas ref={chartAgenteRef}></canvas>
                                </div>
                              </div>

                              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '10px', textAlign: 'center', minWidth: 0, overflow: 'hidden', boxSizing: 'border-box' }}>
                                <h5 style={{ margin: '0 0 6px 0', color: '#0f172a', fontWeight: 900, fontSize: '0.8rem' }}>TIPO DE ATENCIÓN</h5>
                                <div style={{ height: '270px', width: '100%', position: 'relative' }}>
                                  <canvas ref={chartTipoRef}></canvas>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* COLUMNA DERECHA: KPIs Visitas + Detalle de Soluciones y Problemas */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
                            <div style={{ border: '1px solid #94a3b8', borderRadius: '12px', overflow: 'hidden', background: '#ffffff' }}>
                              <div style={{ background: '#1f497d', color: 'white', padding: '8px 10px', fontWeight: 900, fontSize: '0.82rem', textAlign: 'center', textTransform: 'uppercase' }}>
                                VISITAS TÉCNICAS POR TÉCNICO OPERADOR
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', borderBottom: '1px solid #cbd5e1' }}>
                                <div style={{ padding: '8px 6px', textAlign: 'center', borderRight: '1px solid #cbd5e1' }}>
                                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#475569', minHeight: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', textTransform: 'uppercase' }}>Pendientes Anteriores</div>
                                  <strong style={{ fontSize: '1.35rem', color: '#0f172a', display: 'block', marginTop: '2px' }}>{dataCuadroMando.kpis?.pendientes_anteriores || 0}</strong>
                                </div>
                                <div style={{ padding: '8px 6px', textAlign: 'center', borderRight: '1px solid #cbd5e1' }}>
                                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#475569', minHeight: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', textTransform: 'uppercase' }}>Generadas Hoy</div>
                                  <strong style={{ fontSize: '1.35rem', color: '#0284c7', display: 'block', marginTop: '2px' }}>{dataCuadroMando.kpis?.generadas_hoy || 0}</strong>
                                </div>
                                <div style={{ padding: '8px 6px', textAlign: 'center' }}>
                                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#475569', minHeight: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', textTransform: 'uppercase' }}>Total Carga Visitas</div>
                                  <strong style={{ fontSize: '1.35rem', color: '#1f497d', display: 'block', marginTop: '2px' }}>{dataCuadroMando.kpis?.total_carga || 0}</strong>
                                </div>
                              </div>

                              <div style={{ background: '#1f497d', color: 'white', padding: '6px', fontWeight: 800, fontSize: '0.76rem', textAlign: 'center' }}>
                                DETALLE DE VISITAS POR DAÑOS
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                                <div style={{ padding: '10px 8px', textAlign: 'center', background: '#eff6ff', borderRight: '1px solid #cbd5e1' }}>
                                  <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase' }}>Atendidas & Solucionadas</div>
                                  <strong style={{ fontSize: '1.45rem', color: '#1e40af', display: 'block', marginTop: '2px' }}>{dataCuadroMando.kpis?.atendidas_hoy || 0}</strong>
                                </div>
                                <div style={{ padding: '10px 8px', textAlign: 'center', background: '#f0fdf4' }}>
                                  <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase' }}>Pendientes Mañana</div>
                                  <strong style={{ fontSize: '1.45rem', color: '#166534', display: 'block', marginTop: '2px' }}>{dataCuadroMando.kpis?.pendientes_manana || 0}</strong>
                                </div>
                              </div>
                            </div>

                            {/* Listas lado a lado de Soluciones de Hoy y Problemas de Mañana */}
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)', gap: '10px', alignItems: 'start', width: '100%' }}>
                              <div style={{ border: '1px solid #94a3b8', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', minWidth: 0 }}>
                                <div style={{ background: '#ddebf7', color: '#1e3a8a', padding: '7px 8px', fontWeight: 800, fontSize: '0.72rem', textAlign: 'center' }}>
                                  PROBLEMA / SOLUCIÓN HOY
                                </div>
                                <div data-expand-on-capture="true" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.69rem', tableLayout: 'fixed' }}>
                                    <tbody>
                                      {Object.entries(dataCuadroMando.soluciones || {}).map(([name, val], idx) => (
                                        <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                          <td style={{ padding: '4px 7px', color: '#0f172a', width: '82%', lineHeight: 1.25, wordBreak: 'break-word' }}>{name}</td>
                                          <td style={{ padding: '4px 4px', fontWeight: 800, textAlign: 'center', color: val > 0 ? '#1e3a8a' : '#94a3b8', width: '18%' }}>{val}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>

                              <div style={{ border: '1px solid #94a3b8', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', minWidth: 0 }}>
                                <div style={{ background: '#e2efda', color: '#14532d', padding: '7px 8px', fontWeight: 800, fontSize: '0.72rem', textAlign: 'center' }}>
                                  PROBLEMAS MAÑANA
                                </div>
                                <div data-expand-on-capture="true" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.69rem', tableLayout: 'fixed' }}>
                                    <tbody>
                                      {Object.entries(dataCuadroMando.problemas || {}).map(([name, val], idx) => (
                                        <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                                          <td style={{ padding: '4px 7px', color: '#0f172a', width: '82%', lineHeight: 1.25, wordBreak: 'break-word' }}>{name}</td>
                                          <td style={{ padding: '4px 4px', fontWeight: 800, textAlign: 'center', color: val > 0 ? '#14532d' : '#94a3b8', width: '18%' }}>{val}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: '40px', color: 'var(--sidebar-text)', fontWeight: 600 }}>Cargando Cuadro de Mando...</div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {/* Photo Modal Zoom */}
      {previewPhoto && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '20px' }} onClick={() => setPreviewPhoto(null)}>
          <div style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
            <img src={previewPhoto} alt="Evidencia Zoom" style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: '12px', boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }} />
            <button type="button" onClick={() => setPreviewPhoto(null)} style={{ position: 'absolute', top: '-15px', right: '-15px', background: '#ef4444', color: 'white', border: 'none', width: '36px', height: '36px', borderRadius: '50%', fontWeight: 800, cursor: 'pointer' }}>✕</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default ReportesTab;
