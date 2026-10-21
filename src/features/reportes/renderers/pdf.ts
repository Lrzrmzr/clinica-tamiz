import type { Content, ContentTable, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import { formatDateTime } from '@/core/utils/dates';
import type { ChartSpec, ReportDocument, ReportSection } from '../engine/types';
import { chartHeight, chartOption } from './chart-option';
import { echarts } from './echarts-setup';
import { formatCell, formatDelta } from './format';

export interface PdfHeader {
  clinica: string;
  direccion?: string;
  /** data URL (png/jpeg) */
  logo?: string;
  generadoPor: string;
  generadoEn: string;
}

const BRAND = '#0f766e';
const MUTED = '#64748b';

/** Gráfica como SVG vía SSR de ECharts (sin DOM): funciona en el WebView y en pruebas. */
export function chartSvg(spec: ChartSpec, width: number, height: number): string {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width, height });
  try {
    chart.setOption(chartOption(spec, { animation: false, width }));
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}

/** La gráfica se dibuja a 1.25× y se reduce al ancho en pt: textos de ~9 pt en papel. */
const PDF_SCALE = 1.25;

function pdfChart(spec: ChartSpec, widthPt: number, basePt: number): Content {
  const w = Math.round(widthPt * PDF_SCALE);
  const h = chartHeight(spec, w, Math.round(basePt * PDF_SCALE));
  return { svg: chartSvg(spec, w, h), width: widthPt };
}

/** Solo las gráficas sencillas caben a media página sin amontonarse. */
function fitsHalfWidth(spec: ChartSpec): boolean {
  if (spec.type === 'pie') return spec.categories.length <= 6;
  if (spec.series.length > 1) return false;
  return spec.type === 'hbar' ? spec.categories.length <= 10 : spec.categories.length <= 8;
}

type Table = Extract<ReportSection, { kind: 'table' }>;

function tableContent(s: Table, fontSize: number): Content {
  const header: TableCell[] = s.columns.map((c) => ({
    text: c.label,
    bold: true,
    color: '#ffffff',
    fillColor: BRAND,
    alignment: c.align ?? 'left',
  }));
  const max = s.heatmap
    ? Math.max(
        0,
        ...s.rows.flatMap((r) =>
          s.columns.filter((c) => c.format === 'int' && c.key !== 'total').map((c) => Number(r[c.key] ?? 0)),
        ),
      )
    : 0;
  const body: TableCell[][] = s.rows.map((r) =>
    s.columns.map((c) => {
      const v = r[c.key] ?? null;
      const cell: TableCell = { text: formatCell(v, c), alignment: c.align ?? 'left' };
      if (s.heatmap && max && c.format === 'int' && c.key !== 'total' && Number(v)) {
        const a = 0.12 + 0.6 * (Number(v) / max);
        (cell as { fillColor?: string; fillOpacity?: number }).fillColor = BRAND;
        (cell as { fillOpacity?: number }).fillOpacity = a;
      }
      return cell;
    }),
  );
  if (s.totals) {
    body.push(
      s.columns.map((c) => ({
        text: formatCell(s.totals![c.key] ?? null, c),
        bold: true,
        alignment: c.align ?? 'left',
      })),
    );
  }
  const table: ContentTable = {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: s.columns.map((_c, i) => (i === 0 ? '*' : 'auto')),
      body: [
        header,
        ...(body.length
          ? body
          : [s.columns.map((_, i) => ({ text: i === 0 ? 'Sin registros' : '', color: MUTED }))]),
      ],
    },
    layout: {
      hLineWidth: (i, node) =>
        i === 0 || i === 1 || i === node.table.body.length || (s.totals && i === node.table.body.length - 1)
          ? 0.8
          : 0.3,
      vLineWidth: () => 0,
      hLineColor: () => '#cbd5e1',
      paddingTop: () => 2,
      paddingBottom: () => 2,
    },
    fontSize,
  };
  return {
    stack: [{ text: s.title, style: 'h2' }, table],
    margin: [0, 0, 0, 10],
    unbreakable: s.rows.length < 25,
  };
}

/**
 * Convierte un ReportDocument en la definición de pdfmake (§6.4): carta,
 * encabezado con logo y clínica, KPIs, gráficas, tablas con encabezado
 * repetido, filas que no se parten y pie con fecha y paginación.
 */
export function buildPdfDefinition(doc: ReportDocument, h: PdfHeader): TDocumentDefinitions {
  const landscape = doc.orientation === 'landscape';
  const contentWidth = landscape ? 712 : 532;
  const content: Content[] = [];
  const sections = [...doc.sections];

  for (let i = 0; i < sections.length; i++) {
    const s = sections[i]!;
    switch (s.kind) {
      case 'kpis':
        content.push({
          columns: s.items.map((k) => ({
            stack: [
              { text: k.label, color: MUTED, fontSize: 8 },
              { text: k.value.toLocaleString('es-MX'), fontSize: 18, bold: true },
              ...(formatDelta(k.delta, { signos: true })
                ? [
                    {
                      text: `${formatDelta(k.delta, { signos: true })} vs mes anterior`,
                      fontSize: 7,
                      color: MUTED,
                    },
                  ]
                : []),
            ],
          })),
          margin: [0, 0, 0, 12],
        });
        break;
      case 'chart': {
        // Dos gráficas sencillas seguidas van lado a lado; las demás, a todo el ancho.
        const next = sections[i + 1];
        if (next?.kind === 'chart' && fitsHalfWidth(s.spec) && fitsHalfWidth(next.spec)) {
          const w = contentWidth / 2 - 6;
          content.push({
            columns: [s, next].map((c) => ({
              stack: [{ text: c.title, style: 'h2' }, pdfChart(c.spec, w, 190)],
            })),
            columnGap: 12,
            margin: [0, 0, 0, 10],
          });
          i++;
        } else {
          content.push({
            stack: [{ text: s.title, style: 'h2' }, pdfChart(s.spec, contentWidth, 210)],
            margin: [0, 0, 0, 10],
            unbreakable: true,
          });
        }
        break;
      }
      case 'table': {
        const next = sections[i + 1];
        if (s.compact && next?.kind === 'table' && next.compact && !landscape) {
          content.push({ columns: [tableContent(s, 8), tableContent(next, 8)], columnGap: 14 });
          i++;
        } else content.push(tableContent(s, landscape && s.columns.length > 12 ? 6.5 : 8));
        break;
      }
      case 'text':
        content.push({ text: s.text, margin: [0, 0, 0, 8] });
        break;
      case 'pagebreak':
        content.push({ text: '', pageBreak: 'after' });
        break;
    }
  }

  return {
    pageSize: 'LETTER',
    pageOrientation: doc.orientation,
    pageMargins: [40, 90, 40, 50],
    info: { title: `${doc.title} · ${doc.subtitle}`, author: h.clinica, creator: 'Clínica Tamiz' },
    defaultStyle: { font: 'Roboto', fontSize: 9, color: '#0f172a' },
    styles: { h2: { fontSize: 10, bold: true, color: BRAND, margin: [0, 4, 0, 4] } },
    header: () => ({
      margin: [40, 24, 40, 0],
      columns: [
        ...(h.logo ? [{ image: h.logo, fit: [48, 48] as [number, number], width: 56 }] : []),
        {
          stack: [
            { text: h.clinica.toUpperCase(), bold: true, fontSize: 12, color: BRAND },
            ...(h.direccion ? [{ text: h.direccion, fontSize: 7, color: MUTED }] : []),
            { text: `${doc.title} · ${doc.subtitle}`, fontSize: 10, margin: [0, 3, 0, 0] },
          ],
        },
      ],
    }),
    footer: (page, pages) => ({
      margin: [40, 10, 40, 0],
      columns: [
        {
          text: `Generado: ${formatDateTime(h.generadoEn)} · ${h.generadoPor} · Contiene datos sensibles`,
          fontSize: 7,
          color: MUTED,
        },
        { text: `Página ${page} de ${pages}`, alignment: 'right', fontSize: 7, color: MUTED },
      ],
    }),
    content,
  };
}

/** Genera el PDF en el dispositivo (sin descargas: fuentes embebidas). */
export async function renderPdf(doc: ReportDocument, header: PdfHeader): Promise<Uint8Array> {
  const [{ default: pdfMake }, fonts] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const vfs =
    (fonts as unknown as { pdfMake?: { vfs: Record<string, string> }; default?: unknown }).pdfMake?.vfs ??
    ((fonts as { default?: Record<string, string> }).default as Record<string, string>);
  const def = buildPdfDefinition(doc, header);
  return new Promise((resolve, reject) => {
    try {
      pdfMake
        .createPdf(def, undefined, undefined, vfs)
        .getBuffer((buf: Uint8Array) => resolve(new Uint8Array(buf)));
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}
