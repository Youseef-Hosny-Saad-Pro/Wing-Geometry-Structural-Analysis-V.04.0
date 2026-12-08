import Plotly from 'plotly.js-dist-min';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { UnitSystem } from '../types/engineering';
import { Phase3SpanwiseResult } from '../types/phase3';

export type SpanwiseTorsionChartKey =
  | 'shear-flow'
  | 'shear-stress'
  | 'sc-x'
  | 'sc-y'
  | 'torsion-j'
  | 'twist-rate'
  | 'twist-angle';

interface SpanwiseTorsionPlotsProps {
  spanwise: Phase3SpanwiseResult;
  compareSpanwise?: Phase3SpanwiseResult | null;
  selectedEta: number;
  unitSystem: UnitSystem;
  onSelectEta: (eta: number) => void;
}

const CHART_TABS: Array<{ id: SpanwiseTorsionChartKey | 'all'; label: string }> = [
  { id: 'all', label: 'All 7 Torsion Curves (Grid)' },
  { id: 'shear-flow', label: 'Max/Min Shear Flow' },
  { id: 'shear-stress', label: 'Max Shear Stress' },
  { id: 'sc-x', label: 'Shear Center X' },
  { id: 'sc-y', label: 'Shear Center Y' },
  { id: 'torsion-j', label: 'Torsional Constant J' },
  { id: 'twist-rate', label: 'Twist Rate dθ/dy' },
  { id: 'twist-angle', label: 'Angle of Twist θ' },
];

interface TorsionPlotCardProps {
  title: string;
  heightPx: number;
  data: Partial<Plotly.PlotData>[];
  selectedEtaPct: number;
  yAxisTitle: string;
  onSelectEta: (eta: number) => void;
}

const TorsionPlotCard: React.FC<TorsionPlotCardProps> = ({
  title,
  heightPx,
  data,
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
      margin: { l: 60, r: 22, t: 34, b: 38 },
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
  }, [title, heightPx, data, selectedEtaPct, yAxisTitle]);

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

export const SpanwiseTorsionPlots: React.FC<SpanwiseTorsionPlotsProps> = ({
  spanwise,
  compareSpanwise,
  selectedEta,
  unitSystem,
  onSelectEta,
}) => {
  const [activeChart, setActiveChart] = useState<SpanwiseTorsionChartKey | 'all'>('all');

  const isImp = unitSystem === 'IMPERIAL';
  const flowFactor = isImp ? 0.00571015 : 0.001; // N/m -> lbf/in or kN/m
  const flowUnit = isImp ? 'lbf/in' : 'kN/m';
  const stressFactor = isImp ? 0.145038 : 1.0; // MPa -> ksi or MPa
  const stressUnit = isImp ? 'ksi' : 'MPa';
  const coordFactor = isImp ? 39.3701 : 1.0; // m -> in or m
  const coordUnit = isImp ? 'in' : 'm';
  const jFactor = isImp ? 2402509.61 : 1e4; // m^4 -> in^4 or 10^-4 m^4
  const jUnit = isImp ? 'in⁴' : '×10⁻⁴ m⁴';
  const twistRateFactor = isImp ? 0.3048 : 1.0; // deg/m -> deg/ft or deg/m
  const twistRateUnit = isImp ? 'deg/ft' : 'deg/m';

  const series = useMemo(() => {
    const etasPct = spanwise.stations.map((s) => Number((s.eta * 100).toFixed(2)));
    const ok = (val: number, valid: boolean) => (valid ? val : null);

    return {
      etasPct,
      qMax: spanwise.stations.map((s) => ok(s.maxAbsShearFlowNm * flowFactor, s.valid)),
      qMin: spanwise.stations.map((s) => ok(s.minSignedShearFlowNm * flowFactor, s.valid)),
      tauMax: spanwise.stations.map((s) => ok(s.maxShearStressMPa * stressFactor, s.valid)),
      xSc: spanwise.stations.map((s) => ok(s.shearCenterXM * coordFactor, s.valid)),
      ySc: spanwise.stations.map((s) => ok(s.shearCenterYM * coordFactor, s.valid)),
      jVal: spanwise.stations.map((s) => ok(s.torsionalConstantJM4 * jFactor, s.valid)),
      twistRate: spanwise.stations.map((s) => ok(s.twistRateDegPerM * twistRateFactor, s.valid)),
      twistAngle: spanwise.stations.map((s) => ok(s.accumulatedTwistDeg, s.valid)),
    };
  }, [spanwise.stations, flowFactor, stressFactor, coordFactor, jFactor, twistRateFactor]);

  const cmpSeries = useMemo(() => {
    if (!compareSpanwise) return null;
    const etasPct = compareSpanwise.stations.map((s) => Number((s.eta * 100).toFixed(2)));
    const ok = (val: number, valid: boolean) => (valid ? val : null);
    return {
      etasPct,
      qMax: compareSpanwise.stations.map((s) => ok(s.maxAbsShearFlowNm * flowFactor, s.valid)),
      tauMax: compareSpanwise.stations.map((s) => ok(s.maxShearStressMPa * stressFactor, s.valid)),
      twistRate: compareSpanwise.stations.map((s) => ok(s.twistRateDegPerM * twistRateFactor, s.valid)),
      twistAngle: compareSpanwise.stations.map((s) => ok(s.accumulatedTwistDeg, s.valid)),
    };
  }, [compareSpanwise, flowFactor, stressFactor, twistRateFactor]);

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
          Click any plotted point to synchronize 3D Wing, Cutting Plane &amp; 2D Viewer
        </span>
      </div>

      <div
        className={`grid gap-3 ${
          activeChart === 'all' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {(activeChart === 'all' || activeChart === 'shear-flow') && (
          <TorsionPlotCard
            title={`1. Max & Min Shear Flow vs Span (${flowUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={flowUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.qMax as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Max q (Case A)',
                line: { color: '#38bdf8', width: 2.2 },
                marker: { size: 5 },
              },
              {
                x: series.etasPct,
                y: series.qMin as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Min q (Case A)',
                line: { color: '#f59e0b', width: 2 },
                marker: { size: 4 },
              },
              ...(cmpSeries
                ? [
                    {
                      x: cmpSeries.etasPct,
                      y: cmpSeries.qMax as number[],
                      type: 'scatter' as const,
                      mode: 'lines' as const,
                      name: 'Max q (Case B)',
                      line: { color: '#94a3b8', width: 1.8, dash: 'dash' as const },
                    },
                  ]
                : []),
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'shear-stress') && (
          <TorsionPlotCard
            title={`2. Max Shear Stress vs Span (${stressUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={stressUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.tauMax as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Max |τ| (Case A)',
                line: { color: '#f43f5e', width: 2.2 },
                marker: { size: 5 },
              },
              ...(cmpSeries
                ? [
                    {
                      x: cmpSeries.etasPct,
                      y: cmpSeries.tauMax as number[],
                      type: 'scatter' as const,
                      mode: 'lines' as const,
                      name: 'Max |τ| (Case B)',
                      line: { color: '#94a3b8', width: 1.8, dash: 'dash' as const },
                    },
                  ]
                : []),
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'sc-x') && (
          <TorsionPlotCard
            title={`3. Shear Center X Position vs Span (${coordUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={`x_sc (${coordUnit})`}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.xSc as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Shear Center X_sc',
                line: { color: '#22d3ee', width: 2.2 },
                marker: { size: 5 },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'sc-y') && (
          <TorsionPlotCard
            title={`4. Shear Center Y Position vs Span (${coordUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={`y_sc (${coordUnit})`}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.ySc as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Shear Center Y_sc',
                line: { color: '#a78bfa', width: 2.2 },
                marker: { size: 5 },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'torsion-j') && (
          <TorsionPlotCard
            title={`5. Torsional Constant J vs Span (${jUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={jUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.jVal as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Equivalent J',
                line: { color: '#34d399', width: 2.2 },
                marker: { size: 5 },
              },
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'twist-rate') && (
          <TorsionPlotCard
            title={`6. Twist Rate dθ/dy vs Span (${twistRateUnit})`}
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle={twistRateUnit}
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.twistRate as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'dθ/dy (Case A)',
                line: { color: '#fbbf24', width: 2.2 },
                marker: { size: 5 },
              },
              ...(cmpSeries
                ? [
                    {
                      x: cmpSeries.etasPct,
                      y: cmpSeries.twistRate as number[],
                      type: 'scatter' as const,
                      mode: 'lines' as const,
                      name: 'dθ/dy (Case B)',
                      line: { color: '#94a3b8', width: 1.8, dash: 'dash' as const },
                    },
                  ]
                : []),
            ]}
          />
        )}

        {(activeChart === 'all' || activeChart === 'twist-angle') && (
          <TorsionPlotCard
            title="7. Accumulated Angle of Twist θ(y) vs Span (deg)"
            heightPx={h}
            selectedEtaPct={selectedEtaPct}
            yAxisTitle="θ (deg)"
            onSelectEta={onSelectEta}
            data={[
              {
                x: series.etasPct,
                y: series.twistAngle as number[],
                type: 'scatter',
                mode: 'lines+markers',
                name: 'θ(y) (Case A)',
                line: { color: '#38bdf8', width: 2.4 },
                marker: { size: 5 },
              },
              ...(cmpSeries
                ? [
                    {
                      x: cmpSeries.etasPct,
                      y: cmpSeries.twistAngle as number[],
                      type: 'scatter' as const,
                      mode: 'lines' as const,
                      name: 'θ(y) (Case B)',
                      line: { color: '#94a3b8', width: 1.8, dash: 'dash' as const },
                    },
                  ]
                : []),
            ]}
          />
        )}
      </div>
    </div>
  );
};
