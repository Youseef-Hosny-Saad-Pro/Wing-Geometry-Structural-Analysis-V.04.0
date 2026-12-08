import Plotly from 'plotly.js-dist-min';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SpanwiseAnalysisResult } from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import { getSectionUnitFormatter, SectionMetricScale } from '../utils/sectionUnits';

export type SpanwiseChartKey = 'area' | 'centroid' | 'inertia' | 'principal' | 'modulus';

interface SpanwisePlotsProps {
  spanwise: SpanwiseAnalysisResult;
  selectedEta: number;
  unitSystem: UnitSystem;
  metricScale: SectionMetricScale;
  onSelectEta: (eta: number) => void;
}

const CHART_TABS: Array<{ id: SpanwiseChartKey | 'all'; label: string }> = [
  { id: 'all', label: 'All Curves (Grid)' },
  { id: 'area', label: 'Area' },
  { id: 'centroid', label: 'Centroid (Xc, Yc)' },
  { id: 'inertia', label: 'Ixx / Iyy / Ixy' },
  { id: 'principal', label: 'Principal I₁ / I₂ & θp' },
  { id: 'modulus', label: 'Section Moduli' },
];

interface SinglePlotProps {
  title: string;
  heightPx: number;
  data: Partial<Plotly.PlotData>[];
  layoutExtra?: Partial<Plotly.Layout>;
  selectedEtaPct: number;
  yAxisTitle: string;
  onSelectEta: (eta: number) => void;
}

const PlotlyCard: React.FC<SinglePlotProps> = ({
  title,
  heightPx,
  data,
  layoutExtra,
  selectedEtaPct,
  yAxisTitle,
  onSelectEta,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelectEta);
  onSelectRef.current = onSelectEta;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const layout: Partial<Plotly.Layout> = {
      title: {
        text: title,
        font: { size: 12, color: '#e2e8f0', family: 'Inter, system-ui, sans-serif' },
        x: 0.02,
        xanchor: 'left',
      },
      paper_bgcolor: '#080C14',
      plot_bgcolor: '#0B0F17',
      margin: { l: 58, r: 44, t: 34, b: 36 },
      height: heightPx,
      font: { size: 10, color: '#94a3b8' },
      xaxis: {
        title: { text: 'Normalized Span η (%)', font: { size: 10, color: '#94a3b8' } },
        gridcolor: '#1e293b',
        zerolinecolor: '#334155',
        range: [0, 100],
      },
      yaxis: {
        title: { text: yAxisTitle, font: { size: 10, color: '#94a3b8' } },
        gridcolor: '#1e293b',
        zerolinecolor: '#334155',
      },
      legend: {
        orientation: 'h',
        x: 0,
        y: -0.22,
        font: { size: 10, color: '#cbd5e1' },
      },
      shapes: [
        {
          type: 'line',
          x0: selectedEtaPct,
          x1: selectedEtaPct,
          y0: 0,
          y1: 1,
          yref: 'paper',
          line: { color: '#22d3ee', width: 1.5, dash: 'dot' },
        },
      ],
      hovermode: 'x unified',
      ...layoutExtra,
    };

    const config: Partial<Plotly.Config> = {
      responsive: true,
      displayModeBar: false,
    };

    void Plotly.react(el, data, layout, config);

    const handleClick = (evt: Plotly.PlotMouseEvent) => {
      const pt = evt?.points?.[0];
      if (!pt || typeof pt.x !== 'number') return;
      const clampedEta = Math.max(0.01, Math.min(0.99, pt.x / 100));
      onSelectRef.current(clampedEta);
    };

    const plotEl = el as unknown as Plotly.PlotlyHTMLElement;
    plotEl.removeAllListeners?.('plotly_click');
    plotEl.on('plotly_click', handleClick);
  }, [title, heightPx, data, layoutExtra, selectedEtaPct, yAxisTitle]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) Plotly.purge(el);
    };
  }, []);

  return (
    <div className="bg-[#080C14] border border-slate-800 rounded-lg overflow-hidden">
      <div ref={containerRef} className="w-full" />
    </div>
  );
};

export const SpanwisePlots: React.FC<SpanwisePlotsProps> = ({
  spanwise,
  selectedEta,
  unitSystem,
  metricScale,
  onSelectEta,
}) => {
  const [activeChart, setActiveChart] = useState<SpanwiseChartKey | 'all'>('all');
  const fmt = getSectionUnitFormatter(unitSystem, metricScale);

  const series = useMemo(() => {
    const etasPct = spanwise.stations.map((s) => Number((s.eta * 100).toFixed(2)));
    const validOrNull = (val: number, valid: boolean) => (valid ? val : null);

    return {
      etasPct,
      area: spanwise.stations.map((s) => validOrNull(fmt.convertAreaValue(s.areaM2), s.valid)),
      cx: spanwise.stations.map((s) => validOrNull(fmt.convertCoordValue(s.centroidXM), s.valid)),
      cy: spanwise.stations.map((s) => validOrNull(fmt.convertCoordValue(s.centroidYM), s.valid)),
      ixx: spanwise.stations.map((s) => validOrNull(fmt.convertInertiaValue(s.ixxM4), s.valid)),
      iyy: spanwise.stations.map((s) => validOrNull(fmt.convertInertiaValue(s.iyyM4), s.valid)),
      ixy: spanwise.stations.map((s) => validOrNull(fmt.convertInertiaValue(s.ixyM4), s.valid)),
      i1: spanwise.stations.map((s) => validOrNull(fmt.convertInertiaValue(s.i1M4), s.valid)),
      i2: spanwise.stations.map((s) => validOrNull(fmt.convertInertiaValue(s.i2M4), s.valid)),
      angle: spanwise.stations.map((s) => validOrNull(s.principalAngleDeg, s.valid)),
      sxxPos: spanwise.stations.map((s) => validOrNull(fmt.convertModulusValue(s.sxxPosM3), s.valid)),
      sxxNeg: spanwise.stations.map((s) => validOrNull(fmt.convertModulusValue(s.sxxNegM3), s.valid)),
      syyPos: spanwise.stations.map((s) => validOrNull(fmt.convertModulusValue(s.syyPosM3), s.valid)),
      syyNeg: spanwise.stations.map((s) => validOrNull(fmt.convertModulusValue(s.syyNegM3), s.valid)),
    };
  }, [spanwise.stations, fmt]);

  const selectedEtaPct = selectedEta * 100;
  const h = activeChart === 'all' ? 245 : 390;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {CHART_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveChart(t.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${
                activeChart === t.id
                  ? 'bg-sky-600 border-sky-500 text-white'
                  : 'bg-[#151C28] border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-slate-400">
          Click any plotted point to synchronize 2D Section &amp; 3D Cutting Plane
        </span>
      </div>

      <div
        className={`grid gap-3 ${
          activeChart === 'all' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(activeChart === 'all' || activeChart === 'area') && (
          <PlotlyCard
            title={`Spanwise Structural Area (${fmt.areaUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={fmt.areaUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.area as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Total Area',
                line: { color: '#38bdf8', width: 2.2 },
                marker: { size: 5 },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'centroid') && (
          <PlotlyCard
            title={`Spanwise Centroid Position (${fmt.coordUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={`Xc (${fmt.coordUnit})`}
            onSelectEta={onSelectEta}
            layoutExtra={{
              yaxis2: {
                title: { text: `Yc (${fmt.coordUnit})`, font: { size: 10, color: '#fbbf24' } },
                overlaying: 'y',
                side: 'right',
                gridcolor: 'rgba(0,0,0,0)',
              },
            }}
            data={[
              {
                x: series.etasPct,
                y: series.cx as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Centroid Xc',
                line: { color: '#38bdf8', width: 2 },
                marker: { size: 5 },
              },
              {
                x: series.etasPct,
                y: series.cy as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Centroid Yc',
                yaxis: 'y2',
                line: { color: '#fbbf24', width: 2 },
                marker: { size: 5 },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'inertia') && (
          <PlotlyCard
            title={`Spanwise Second Moments (${fmt.inertiaUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={fmt.inertiaUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.ixx as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Ixx',
                line: { color: '#38bdf8', width: 2.2 },
                marker: { size: 5 },
              },
              {
                x: series.etasPct,
                y: series.iyy as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Iyy',
                line: { color: '#34d399', width: 2 },
                marker: { size: 4 },
              },
              {
                x: series.etasPct,
                y: series.ixy as number[],
                type: 'scatter',
                mode: 'lines',
                name: 'Ixy',
                line: { color: '#f472b6', width: 1.8, dash: 'dash' },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'principal') && (
          <PlotlyCard
            title={`Spanwise Principal Moments (${fmt.inertiaUnit}) & Angle θp`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={fmt.inertiaUnit}
            onSelectEta={onSelectEta}
            layoutExtra={{
              yaxis2: {
                title: { text: 'θp (deg)', font: { size: 10, color: '#fb923c' } },
                overlaying: 'y',
                side: 'right',
                gridcolor: 'rgba(0,0,0,0)',
              },
            }}
            data={[
              {
                x: series.etasPct,
                y: series.i1 as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'I₁ (Major)',
                line: { color: '#fbbf24', width: 2.2 },
                marker: { size: 5 },
              },
              {
                x: series.etasPct,
                y: series.i2 as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'I₂ (Minor)',
                line: { color: '#38bdf8', width: 2 },
                marker: { size: 4 },
              },
              {
                x: series.etasPct,
                y: series.angle as number[],
                type: 'scatter',
                mode: 'lines',
                name: 'θp (deg)',
                yaxis: 'y2',
                line: { color: '#fb923c', width: 1.6, dash: 'dot' },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'modulus') && (
          <PlotlyCard
            title={`Spanwise Section Moduli (${fmt.modulusUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={fmt.modulusUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.sxxPos as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Sxx+ (Upper)',
                line: { color: '#38bdf8', width: 2 },
                marker: { size: 4 },
              },
              {
                x: series.etasPct,
                y: series.sxxNeg as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Sxx- (Lower)',
                line: { color: '#818cf8', width: 2 },
                marker: { size: 4 },
              },
              {
                x: series.etasPct,
                y: series.syyPos as number[],
                type: 'scatter',
                mode: 'lines',
                name: 'Syy+ (Aft)',
                line: { color: '#34d399', width: 1.7, dash: 'dash' },
              },
              {
                x: series.etasPct,
                y: series.syyNeg as number[],
                type: 'scatter',
                mode: 'lines',
                name: 'Syy- (Fwd)',
                line: { color: '#fbbf24', width: 1.7, dash: 'dot' },
              },
            ]}
          />
        )}
      </div>
    </div>
  );
};
