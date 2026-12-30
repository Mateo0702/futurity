/**
 * Helpers compartidos para gráficas Chart.js con etiquetas visibles permanentes (ChartDataLabels)
 * y colores adaptativos para modo claro / oscuro.
 */

export function getDataLabelsPlugins() {
  return typeof window !== 'undefined' && window.ChartDataLabels
    ? [window.ChartDataLabels]
    : [];
}

export function getChartThemeColors() {
  const isDark = typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
  return {
    isDark,
    textColor: isDark ? '#f8fafc' : '#475569',
    strongTextColor: isDark ? '#f8fafc' : '#1e293b',
    gridColor: isDark ? '#334155' : '#e2e8f0',
    surfaceBorder: isDark ? '#1e293b' : '#ffffff'
  };
}

/**
 * Opciones para gráficas de dona/pastel: muestra valor y % dentro de los segmentos grandes
 * y enriquece la leyenda con "Etiqueta: valor (%)" para que incluso los segmentos pequeños se lean sin hover.
 */
export function buildDoughnutOptions({
  legendPosition = 'bottom',
  cutout = '64%',
  legendFontSize = 11,
  legendPadding = 12,
  minSlicePct = 6,
  tooltipFormatter
} = {}) {
  const { strongTextColor } = getChartThemeColors();

  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout,
    plugins: {
      legend: {
        position: legendPosition,
        labels: {
          color: strongTextColor,
          font: { family: 'Inter', weight: 700, size: legendFontSize },
          padding: legendPadding,
          boxWidth: 12,
          generateLabels: (chart) => {
            const labels = chart.data.labels || [];
            const ds = chart.data.datasets?.[0];
            if (!ds) return [];
            const dataArr = ds.data || [];
            const total = dataArr.reduce((acc, v) => acc + (Number(v) || 0), 0);
            const bg = Array.isArray(ds.backgroundColor) ? ds.backgroundColor : [];
            const meta = chart.getDatasetMeta(0);

            return labels.map((lbl, idx) => {
              const val = Number(dataArr[idx] || 0);
              const pct = total > 0 ? Math.round((val / total) * 100) : 0;
              const hidden = meta?.data?.[idx]?.hidden === true;
              return {
                text: `${lbl}: ${val.toLocaleString()} (${pct}%)`,
                fillStyle: bg[idx] || '#94a3b8',
                strokeStyle: ds.borderColor || '#ffffff',
                lineWidth: 1,
                fontColor: strongTextColor,
                hidden,
                index: idx
              };
            });
          }
        }
      },
      tooltip: {
        callbacks: {
          label: tooltipFormatter || ((ctxItem) => {
            const val = Number(ctxItem.parsed || 0);
            const total = (ctxItem.dataset.data || []).reduce((a, b) => a + (Number(b) || 0), 0);
            const pct = total > 0 ? Math.round((val / total) * 100) : 0;
            return ` ${ctxItem.label}: ${val.toLocaleString()} (${pct}%)`;
          })
        }
      },
      datalabels: {
        color: '#ffffff',
        font: { family: 'Inter', weight: '800', size: 11 },
        textAlign: 'center',
        textShadowBlur: 4,
        textShadowColor: 'rgba(0,0,0,0.45)',
        formatter: (value, ctx) => {
          const val = Number(value || 0);
          if (val <= 0) return null;
          const total = (ctx.dataset.data || []).reduce((a, b) => a + (Number(b) || 0), 0);
          const pct = total > 0 ? Math.round((val / total) * 100) : 0;
          if (pct < minSlicePct) return null;
          return `${val.toLocaleString()}\n(${pct}%)`;
        }
      }
    }
  };
}

/**
 * Configuración datalabels para barras verticales (valor visible sobre cada barra).
 */
export function buildVerticalBarDatalabels({ textColor, formatter, fontSize = 10 } = {}) {
  return {
    display: (ctx) => Number(ctx.dataset.data?.[ctx.dataIndex] || 0) > 0,
    anchor: 'end',
    align: 'top',
    offset: 2,
    clamp: true,
    color: textColor,
    font: { family: 'Inter', weight: '800', size: fontSize },
    formatter: formatter || ((val) => Number(val || 0).toLocaleString())
  };
}

/**
 * Configuración datalabels para barras horizontales (valor visible a la derecha de cada barra).
 */
export function buildHorizontalBarDatalabels({ textColor, formatter, fontSize = 10 } = {}) {
  return {
    display: (ctx) => Number(ctx.dataset.data?.[ctx.dataIndex] || 0) > 0,
    anchor: 'end',
    align: 'right',
    offset: 6,
    clamp: true,
    color: textColor,
    font: { family: 'Inter', weight: '800', size: fontSize },
    formatter: formatter || ((val) => Number(val || 0).toLocaleString())
  };
}

/**
 * Configuración datalabels para líneas con anti-saturación en rangos largos.
 * Si hay <= 15 puntos muestra todos; si hay más, muestra extremos, máximos, mínimos y puntos espaciados.
 */
export function buildLineDatalabels({
  textColor,
  values = [],
  suffix = '',
  align = 'top',
  colorByDataset = false
} = {}) {
  const n = values.length;
  let maxIdx = 0;
  let minIdx = 0;
  if (n > 0) {
    values.forEach((v, idx) => {
      const num = Number(v || 0);
      if (num > Number(values[maxIdx] || 0)) maxIdx = idx;
      if (num < Number(values[minIdx] || 0)) minIdx = idx;
    });
  }
  const step = n > 15 ? Math.ceil(n / 10) : 1;

  return {
    display: (ctx) => {
      const val = ctx.dataset.data?.[ctx.dataIndex];
      if (val === null || val === undefined) return false;
      if (n <= 15) return true;
      const i = ctx.dataIndex;
      return i === 0 || i === n - 1 || i === maxIdx || i === minIdx || i % step === 0;
    },
    anchor: 'end',
    align,
    offset: 4,
    clamp: true,
    color: (ctx) => (colorByDataset ? (ctx.dataset.borderColor || textColor) : textColor),
    font: { family: 'Inter', weight: '700', size: 10 },
    formatter: (val) => (val === null || val === undefined ? '' : `${Number(val).toLocaleString()}${suffix}`)
  };
}
