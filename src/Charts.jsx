/**
 * Charts Component
 * 
 * This component provides interactive data visualizations and analytics for the STI survey data.
 * Features include:
 * - D3.js powered charts and visualizations
 * - Interactive flip cards with statistics and charts
 * - Download functionality for SVG charts
 * - Responsive design with Tailwind CSS
 * - Comprehensive data analysis and statistics
 */
import { useState, useRef, useMemo, useEffect } from 'react';
import Navigation from './Navigation';
import * as d3 from "d3";
import Icon from './Icon';
import ChartFlipCard from './components/charts/ChartFlipCard';
import downloadSvg from './lib/downloadSvg';
import MainMethodStackedChart from './components/charts/MainMethodStackedChart';
import { buildSystemLevelSeries, SYSTEM_LEVEL_CRITERIA } from './components/charts/systemLevelSvg';
import { CORE_TASKS } from './lib/surveyTerms';
import { buildYearlyCounts } from './lib/yearlyCounts';
import ConferenceJournalBarChart from './components/charts/ConferenceJournalBarChart';
import YearWiseCoreTasksChart from './components/charts/YearWiseCoreTasksChart';
import useResizeObserver from './hooks/useResizeObserver';
import { buildBaseSurveyStats, toChartsStats } from './lib/surveyStats';
import { getTechniqueTags } from './lib/surveyDataAccess';

const TECHNIQUE_TRENDS = {
  label: 'Technique trends by publication year',
  categories: ['ontology-driven', 'rule-based', 'embeddings', 'transformer', 'CRF'],
};
const CORE_TASK_TRENDS = {
  label: 'Core tasks by publication year',
  categories: Object.keys(CORE_TASKS),
  labels: Object.keys(CORE_TASKS).map((task) => task.toUpperCase()),
};
const coreTasksForPaper = (paper) => CORE_TASK_TRENDS.categories.filter((task) => paper.coreTasks?.[task]);

const TAXONOMY_COLORS = {
  coreTasks: '#ef4444',
  supportTasks: '#f97316',
  applicationPurpose: '#f59e0b',
  mainMethod: '#eab308',
  systemLevel: '#84cc16',
  revision: '#22c55e',
  domain: '#10b981',
  codeAvailability: '#14b8a6',
  resourcheImplementation: '#06b6d4',
  license: '#0ea5e9',
  userInterfaceTool: '#3b82f6',
  inputs: '#6366f1',
  dataInterface: '#8b5cf6',
  output: '#8b5cf6'
};

function getMonochromeShade(baseColor, index, total, options = {}) {
  const {
    minLightness = 0.36,
    maxLightness = 0.68,
    minSaturation = 0.5,
    maxSaturation = 0.92
  } = options;
  const base = d3.hsl(baseColor);
  const ratio = total <= 1 ? 1 : 1 - index / (total - 1);
  const lightness = minLightness + ratio * (maxLightness - minLightness);
  const saturation = minSaturation + ratio * (maxSaturation - minSaturation);
  return d3.hsl(base.h, saturation, lightness).formatHex();
}

/**
 * Technique Trends Chart Component
 * 
 * Creates a multi-line chart showing the evolution of specific technique tags over time
 * using D3.js for data visualization.
 */
const TechniqueTrendsChart = ({ entries }) => {
  const containerRef = useRef();
  const svgRef = useRef();
  const dimensions = useResizeObserver(containerRef);

  useEffect(() => {
    if (!entries.length || !dimensions) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const selectedTags = TECHNIQUE_TRENDS.categories;
    const legendRowHeight = 18;
    const legendHeight = selectedTags.length * legendRowHeight;
    const legendTopGap = 10;
    const margin = { top: 24 + legendHeight + legendTopGap, right: 20, left: 40, bottom: 44 };
    const width = Math.max(0, dimensions.width - margin.left - margin.right);
    const height = Math.max(220, Math.min(400, dimensions.height || 400) - margin.top - margin.bottom);

    if (width <= 0) return;

    const years = entries.map(({ year }) => year);
    const yearExtent = d3.extent(years);
    if (!Number.isFinite(yearExtent[0]) || !Number.isFinite(yearExtent[1])) return;

    const chartSvg = svg
      .append("svg")
      .attr("role", "img")
      .attr("aria-label", TECHNIQUE_TRENDS.label)
      .attr("width", dimensions.width)
      .attr("height", height + margin.top + margin.bottom)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const milestones = [
      { year: 2010, label: "STI Pioneers" },
      { year: 2013, label: "Word2Vec" },
      { year: 2017, label: "Transformers" },
      { year: 2019, label: "SemTab" },
      { year: 2022, label: "ChatGPT" }
    ];

    const x = d3.scaleLinear()
      .domain(yearExtent)
      .range([0, width]);

    const maxValue = d3.max(entries, ({ counts }) => Math.max(...selectedTags.map((tag) => counts[tag])));
    const y = d3.scaleLinear()
      .domain([0, maxValue + 1]) // Add some headroom
      .range([height, 0]);

    const color = d3.scaleOrdinal()
      .domain(selectedTags)
      .range(['#fff7cc', '#fde047', '#f59e0b', '#d97706', '#92400e']);
    const dashPattern = d3
      .scaleOrdinal()
      .domain(selectedTags)
      .range(['0', '12,4', '8,3', '4,3', '2,4']);

    const line = d3.line()
      .x(d => x(d.year))
      .y(d => y(d.count))
      .curve(d3.curveMonotoneX);

    const xTickCount = width < 520 ? Math.min(years.length, 6) : Math.min(years.length, 10);
    chartSvg.append("g")
      .attr("transform", `translate(0,${height})`)
      .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(xTickCount))
      .selectAll("text")
      .style("fill", "#9ca3af")
      .style("font-size", "11px");

    chartSvg.append("g")
      .call(d3.axisLeft(y).ticks(5))
      .selectAll("text")
      .style("fill", "#9ca3af")
      .style("font-size", "11px");

    milestones.forEach((m, i) => {
      if (m.year >= d3.min(years) && m.year <= d3.max(years)) {
        chartSvg.append("line")
          .attr("x1", x(m.year))
          .attr("x2", x(m.year))
          .attr("y1", 0)
          .attr("y2", height)
          .attr("stroke", "#9ca3af")
          .attr("stroke-width", 1)
          .attr("stroke-dasharray", "4,4")
          .attr("opacity", 0.5);

        chartSvg.append("text")
          .attr("x", x(m.year) + 5)
          .attr("y", 12 + (i % 2) * 12)
          .text(m.label)
          .style("fill", "#9ca3af")
          .style("font-size", "10px")
          .style("font-style", "italic");
      }
    });

    const dotRadius = width < 520 ? 3 : 4;
    selectedTags.forEach(tag => {
      const lineData = entries.map(({ year, counts }) => ({ year, count: counts[tag] }));

      chartSvg.append("path")
        .datum(lineData)
        .attr("fill", "none")
        .attr("stroke", color(tag))
        .attr("stroke-width", 2.3)
        .attr("stroke-linecap", "round")
        .attr("stroke-linejoin", "round")
        .attr("stroke-dasharray", dashPattern(tag))
        .attr("d", line);

      chartSvg.selectAll(`.dot-${tag}`)
        .data(lineData)
        .join("circle")
        .attr("cx", d => x(d.year))
        .attr("cy", d => y(d.count))
        .attr("r", dotRadius)
        .attr("fill", color(tag))
        .append("title")
        .text(d => `${tag} (${d.year}): ${d.count}`);
    });

    const legendItemWidth = Math.max(120, Math.min(170, Math.floor(width * 0.4)));
    const legendOffsetX = Math.max(0, width - legendItemWidth);
    const legendVerticalOffset = 8;
    const legendY = -legendHeight - legendTopGap + legendVerticalOffset;
    const legend = chartSvg.append("g")
      .attr("font-family", "sans-serif")
      .attr("font-size", 11)
      .attr("text-anchor", "start")
      .selectAll("g")
      .data(selectedTags)
      .join("g")
      .attr("transform", (d, i) => `translate(${legendOffsetX},${legendY + i * legendRowHeight})`);

    legend.append("line")
      .attr("x", 0)
      .attr("x2", 12)
      .attr("y1", 6)
      .attr("y2", 6)
      .attr("stroke", color)
      .attr("stroke-width", 2.3)
      .attr("stroke-linecap", "round")
      .attr("stroke-linejoin", "round")
      .attr("stroke-dasharray", dashPattern);

    legend.append("circle")
      .attr("cx", 6)
      .attr("cy", 6)
      .attr("r", 3.2)
      .attr("fill", color);

    legend.append("text")
      .attr("x", 18)
      .attr("y", 6)
      .attr("dy", "0.32em")
      .style("fill", "#d1d5db")
      .text(d => d);

    chartSvg.append("text")
      .attr("x", width / 2)
      .attr("y", height + margin.bottom - 8)
      .style("text-anchor", "middle")
      .style("fill", "#9ca3af")
      .style("font-size", "12px")
      .text("Year");

    chartSvg.append("text")
      .attr("transform", "rotate(-90)")
      .attr("y", 0 - margin.left)
      .attr("x", 0 - (height / 2))
      .attr("dy", "1em")
      .style("text-anchor", "middle")
      .style("fill", "#9ca3af")
      .style("font-size", "12px")
      .text("Count");

  }, [entries, dimensions]);

  return (
    <div ref={containerRef} className="w-full h-full overflow-hidden">
      <div ref={svgRef} className="w-full h-full flex justify-center items-center" />
    </div>
  );
};

function AnnualDataTable({ entries, config, label = 'Annual data table', percentages = true }) {
  return (
    <details className="mb-6 border-t border-neutral-700">
      <summary className="cursor-pointer py-3 font-medium">{label}</summary>
      <div className="overflow-x-auto">
        <table className="table table-sm w-full text-sm tabular-nums">
          <caption className="sr-only">{config.label}{percentages ? ' by publication year' : ''}</caption>
          <thead><tr>
            <th scope="col">Year</th>
            <th scope="col">{percentages ? 'Total' : 'Papers'}</th>
            {config.categories.map((category, index) => <th scope="col" key={category}>{config.labels?.[index] ?? category}</th>)}
          </tr></thead>
          <tbody>
            {entries.map(({ year, total, counts: byCategory }) => (
              <tr key={year}>
                <th scope="row">{year}</th><td>{total}</td>
                {config.categories.map((category) => (
                  <td key={category}>{byCategory[category]}{percentages && total > 0 && ` (${(byCategory[category] / total * 100).toFixed(1)}%)`}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Charts({ data = [] }) {
  // Calculate summary statistics using the data
  const summaryStats = useMemo(() => toChartsStats(buildBaseSurveyStats(data)), [data]);

  const [systemLevelCriterion, setSystemLevelCriterion] = useState('supervision');
  const systemLevel = SYSTEM_LEVEL_CRITERIA[systemLevelCriterion];
  const annualData = useMemo(() => {
    try {
      return buildSystemLevelSeries(data, systemLevelCriterion);
    } catch {
      return null;
    }
  }, [data, systemLevelCriterion]);
  const techniqueTrends = useMemo(() =>
    buildYearlyCounts(data, TECHNIQUE_TRENDS.categories, getTechniqueTags), [data]);
  const coreTaskTrends = useMemo(() =>
    buildYearlyCounts(data, CORE_TASK_TRENDS.categories, coreTasksForPaper), [data]);
  const coreTasksChartRef = useRef(null);

  if (!data || !summaryStats) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-neutral-400">Loading charts...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-900 flex flex-col">
      <Navigation />
      <main id="charts-main" className="flex-1 flex flex-col items-center justify-center py-12 px-4">
        <div className="w-full max-w-7xl flex flex-col items-center">
          <div className="w-full pb-4 mb-8">
            <h1 className="text-3xl md:text-4xl text-neutral-100 font-bold tracking-tight mb-2">Data Analytics & Charts</h1>
            <p className="text-neutral-400 text-base">Interactive visualizations and statistics from the STI survey data</p>
          </div>
        </div>
        
        {/* Charts Content */}
        <div className="w-full">
          <div className="w-full flex justify-center items-center">
            <div className="w-full max-w-7xl">
              <ChartFlipCard
                accent="yellow"
                chartLabel="Annual charts"
                summary={{
                  title: 'Main Method Types',
                  count: Object.keys(summaryStats.mainMethodTypeDistribution).length,
                  content: (
                    <div className="space-y-3">
                      {Object.entries(summaryStats.mainMethodTypeDistribution)
                        .sort(([, a], [, b]) => b.count - a.count)
                        .map(([type, data], index, items) => (
                        <div key={type} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-yellow-200 text-sm font-medium">{type}</span>
                            <span className="text-yellow-300 text-sm">{data.count} ({data.percentage.toFixed(1)}%)</span>
                          </div>
                          <div className="h-2 w-full bg-gray-700 overflow-hidden">
                            <div
                              className="h-2 transition-all duration-1000 ease-out"
                              style={{
                                width: `${data.percentage}%`,
                                backgroundColor: getMonochromeShade(TAXONOMY_COLORS.mainMethod, index, items.length)
                              }}
                            ></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ),
                }}
                chart={{
                  title: 'System-level Distribution by Year',
                  count: systemLevel.categories.length,
                  filename: systemLevel.filename,
                  content: (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-yellow-200">
                        <label className="flex items-center gap-2">
                          Criterion
                          <select className="select select-sm" aria-label="System-level criterion" value={systemLevelCriterion} onChange={(event) => setSystemLevelCriterion(event.target.value)}>
                            {Object.entries(SYSTEM_LEVEL_CRITERIA).map(([key, config]) => <option key={key} value={key}>{config.label}</option>)}
                          </select>
                        </label>
                        <span id="annual-chart-guide" role="status" className="text-neutral-300">
                          {systemLevel.categories.length} categories ·{' '}
                          <span className="sm:hidden">n per year · Scroll sideways</span>
                          <span className="hidden sm:inline">n per year above each bar</span>
                        </span>
                      </div>
                      {annualData === null ? (
                        <p className="mt-5 text-sm text-yellow-200" role="alert">This criterion has incomplete data. Select another criterion.</p>
                      ) : (
                        <div className="mt-3 min-h-0 flex-1 overflow-x-auto" role="region" tabIndex={0} aria-label="Scrollable annual distribution chart" aria-describedby="annual-chart-guide">
                          <div className="min-w-[38rem] h-full">
                            <MainMethodStackedChart data={data} criterion={systemLevelCriterion} />
                          </div>
                        </div>
                      )}
                    </>
                  ),
                }}
                footer={annualData?.length > 0 && <AnnualDataTable entries={annualData} config={systemLevel} />}
              />

              {/* Row 2: Domains & Tasks Addressed (Two Columns) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                {/* Domains */}
                <div className="bg-gradient-to-r from-emerald-500/10 to-emerald-600/10 p-4 h-[500px]">
                  <div className="flex items-center justify-between gap-2 mb-4 w-full">
                    <h2 className="text-emerald-300 font-semibold text-lg flex items-center gap-2">
                      Domains
                      <span className="ml-2 px-2 py-0.5 bg-emerald-700/40 text-emerald-200 text-xs font-mono align-middle">
                        {Object.keys(summaryStats.domainDistribution).length}
                      </span>
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {Object.entries(summaryStats.domainDistribution)
                      .sort(([, a], [, b]) => b.count - a.count)
                      .map(([domain, data], index, items) => (
                      <div key={domain} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-emerald-200 text-sm font-medium">{domain}</span>
                          <span className="text-emerald-300 text-sm">{data.count} ({data.percentage.toFixed(1)}%)</span>
                        </div>
                        <div className="h-2 w-full bg-gray-700 overflow-hidden">
                          <div 
                            className="h-2 transition-all duration-1000 ease-out"
                            style={{
                              width: `${data.percentage}%`,
                              backgroundColor: getMonochromeShade(TAXONOMY_COLORS.domain, index, items.length)
                            }}
                          ></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tasks Addressed */}
                <div className="bg-gradient-to-r from-red-500/10 to-red-600/10 p-4 h-[500px]">
                  <div className="flex items-center justify-between gap-2 mb-4 w-full">
                    <h2 className="text-red-300 font-semibold text-lg flex items-center gap-2">
                      Tasks Addressed
                      <span className="ml-2 px-2 py-0.5 bg-red-700/40 text-red-200 text-xs font-mono align-middle">
                        {Object.keys(summaryStats.taskCounts).length}
                      </span>
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {Object.entries(summaryStats.taskPercentages).map(([task, percentage], index, items) => (
                      <div key={task} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-red-200 text-sm font-medium">{task.toUpperCase()} <span className="text-red-100/85">· {CORE_TASKS[task]}</span></span>
                          <span className="text-red-300 text-sm">{summaryStats.taskCounts[task]} ({percentage.toFixed(1)}%)</span>
                        </div>
                        <div className="h-2 w-full bg-gray-700 overflow-hidden">
                          <div 
                            className="h-2 transition-all duration-1000 ease-out"
                            style={{
                              width: `${percentage}%`,
                              backgroundColor: getMonochromeShade(TAXONOMY_COLORS.coreTasks, index, items.length)
                            }}
                          ></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Row 3: Steps Coverage & User Revision (Two Columns) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                {/* Steps Coverage */}
                <div className="bg-gradient-to-r from-orange-500/10 to-orange-600/10 p-4 h-[500px]">
                  <div className="flex items-center justify-between gap-2 mb-4 w-full">
                    <h2 className="text-orange-300 font-semibold text-lg flex items-center gap-2">
                      Steps Coverage
                      <span className="ml-2 px-2 py-0.5 bg-orange-700/40 text-orange-200 text-xs font-mono align-middle">
                        {Object.keys(summaryStats.stepsCoverage).length}
                      </span>
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {Object.entries(summaryStats.stepsCoverage)
                      .sort(([, a], [, b]) => b - a)
                      .map(([step, count], index, items) => (
                      <div key={step} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-orange-200 text-sm font-medium">{step.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase())}</span>
                          <span className="text-orange-300 text-sm">{count} ({(count / summaryStats.totalEntries * 100).toFixed(1)}%)</span>
                        </div>
                        <div className="h-2 w-full bg-gray-700 overflow-hidden">
                          <div 
                            className="h-2 transition-all duration-1000 ease-out"
                            style={{
                              width: `${(count / summaryStats.totalEntries * 100)}%`,
                              backgroundColor: getMonochromeShade(TAXONOMY_COLORS.supportTasks, index, items.length)
                            }}
                          ></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* User Revision */}
                <div className="bg-gradient-to-r from-green-500/10 to-green-600/10 p-4 h-[500px]">
                  <div className="flex items-center justify-between gap-2 mb-4 w-full">
                    <h2 className="text-green-300 font-semibold text-lg flex items-center gap-2">
                      User Revision
                      <span className="ml-2 px-2 py-0.5 bg-green-700/40 text-green-200 text-xs font-mono align-middle">
                        {Object.keys(summaryStats.userRevisionDistribution).length}
                      </span>
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {Object.entries(summaryStats.userRevisionDistribution)
                      .sort(([, a], [, b]) => b - a)
                      .map(([type, count], index, items) => (
                      <div key={type} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-green-200 text-sm font-medium">{type}</span>
                          <span className="text-green-300 text-sm">{count} ({(count / summaryStats.totalEntries * 100).toFixed(1)}%)</span>
                        </div>
                        <div className="h-2 w-full bg-gray-700 overflow-hidden">
                          <div 
                            className="h-2 transition-all duration-1000 ease-out"
                            style={{
                              width: `${(count / summaryStats.totalEntries * 100)}%`,
                              backgroundColor: getMonochromeShade(TAXONOMY_COLORS.revision, index, items.length)
                            }}
                          ></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <ChartFlipCard
                accent="yellow"
                chartLabel="By year"
                summary={{
                  title: 'Technique Evolution',
                  count: Object.keys(summaryStats.techniqueTagDistribution).length,
                  content: (
                    <div className="space-y-3">
                      {Object.entries(summaryStats.techniqueTagDistribution)
                        .sort(([, a], [, b]) => b.count - a.count)
                        .map(([tag, data], index, items) => (
                        <div key={tag} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-yellow-200 text-sm font-medium">{tag}</span>
                            <span className="text-yellow-300 text-sm">{data.count} ({data.percentage.toFixed(1)}%)</span>
                          </div>
                          <div className="h-2 w-full bg-gray-700 rounded-full overflow-hidden">
                            <div
                              className="h-2 rounded-full transition-all duration-1000 ease-out"
                              style={{
                                width: `${data.percentage}%`,
                                backgroundColor: getMonochromeShade(TAXONOMY_COLORS.mainMethod, index, items.length)
                              }}
                            ></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ),
                }}
                chart={{
                  title: 'Technique Trends over Time',
                  filename: 'technique-trends.svg',
                  content: (
                    <div className="flex-grow flex flex-col justify-end pt-2 h-[400px] w-full min-w-0 overflow-hidden">
                      <TechniqueTrendsChart entries={techniqueTrends} />
                    </div>
                  ),
                }}
                footer={techniqueTrends.length > 0 && <AnnualDataTable entries={techniqueTrends} config={TECHNIQUE_TRENDS} label="Technique data table" percentages={false} />}
              />

              <ChartFlipCard
                accent="sky"
                chartLabel="Bar chart"
                summary={{
                  title: 'Licenses',
                  count: Object.keys(summaryStats.licenseDistribution).length,
                  content: (
                    <div className="space-y-3 h-[400px] overflow-y-auto pr-1">
                      {Object.entries(summaryStats.licenseDistribution)
                        .sort(([, a], [, b]) => b.count - a.count)
                        .map(([license, data], index, items) => (
                        <div key={license} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-sky-200 text-sm font-medium">{/^ns$/i.test(license) ? 'Not specified' : license}</span>
                            <span className="text-sky-300 text-sm">{data.count} ({data.percentage.toFixed(1)}%)</span>
                          </div>
                          <div className="h-2 w-full bg-gray-700 overflow-hidden">
                            <div
                              className="h-2 transition-all duration-1000 ease-out"
                              style={{
                                width: `${data.percentage}%`,
                                backgroundColor: getMonochromeShade(TAXONOMY_COLORS.license, index, items.length)
                              }}
                            ></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ),
                }}
                chart={{
                  title: 'License Distribution',
                  count: Object.keys(summaryStats.licenseDistribution).length,
                  filename: 'licenses-chart.svg',
                  content: (
                    <div className="flex-grow flex flex-col justify-end pt-2 h-[400px] w-full min-w-0 overflow-hidden">
                      <ConferenceJournalBarChart
                        data={Object.fromEntries(Object.entries(summaryStats.licenseDistribution).map(([name, item]) => [/^ns$/i.test(name) ? 'Not specified' : name, item.count]))}
                        total={summaryStats.totalEntries}
                        groupSingletons={false}
                        barColor={TAXONOMY_COLORS.license}
                        labelColor="#e0f2fe"
                      />
                    </div>
                  ),
                }}
              />

              <ChartFlipCard
                accent="cyan"
                chartLabel="Bar chart"
                className=""
                summary={{
                  title: 'Approaches per Conference/Journal',
                  count: Object.keys(summaryStats.conferenceJournalDistribution).length,
                  content: (
                    <div className="space-y-3 overflow-y-scroll h-[400px]">
                      {Object.entries(summaryStats.conferenceJournalDistribution)
                        .sort(([, a], [, b]) => b - a)
                        .map(([venue, count], index, items) => (
                          <div key={venue} className="animate-fade-in" style={{ animationDelay: `${index * 100}ms` }}>
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-cyan-200 text-sm font-medium truncate max-w-[180px]" title={venue}>{venue}</span>
                              <span className="text-cyan-300 text-sm">{count} ({(count / summaryStats.totalEntries * 100).toFixed(1)}%)</span>
                            </div>
                            <div className="h-2 w-full bg-neutral-700 overflow-hidden">
                              <div
                                className="h-2 transition-all duration-1000 ease-out"
                                style={{
                                  width: `${(count / summaryStats.totalEntries * 100)}%`,
                                  backgroundColor: getMonochromeShade(TAXONOMY_COLORS.resourcheImplementation, index, items.length)
                                }}
                              ></div>
                            </div>
                          </div>
                        ))}
                      {Object.keys(summaryStats.conferenceJournalDistribution).length === 0 && (
                        <div className="text-cyan-200 text-sm">No data available</div>
                      )}
                    </div>
                  ),
                }}
                chart={{
                  title: 'Approaches per Conference/Journal',
                  count: Object.keys(summaryStats.conferenceJournalDistribution).length,
                  filename: 'conference-journal-chart.svg',
                  content: (
                    <div className="flex-grow flex flex-col justify-end pt-2 h-[400px] w-full min-w-0 overflow-hidden">
                      <ConferenceJournalBarChart
                        data={summaryStats.conferenceJournalDistribution}
                        total={summaryStats.totalEntries}
                        barColor={TAXONOMY_COLORS.resourcheImplementation}
                        labelColor="#cffafe"
                      />
                    </div>
                  ),
                }}
              />

              {/* Row 6: Year-wise Core Tasks (Full Width) */}
              <div className="grid grid-cols-1 gap-6 mb-6 mt-6">
                <div className="bg-gradient-to-r from-red-500/10 to-red-600/10 p-4 overflow-hidden">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-red-300 font-semibold text-lg">Year-wise Trends of Core Tasks</h2>
                    <button
                      type="button"
                      onClick={() => downloadSvg(coreTasksChartRef.current?.querySelector('svg'), 'year-wise-core-tasks-chart.svg')}
                      className="flex items-center justify-center w-11 h-11 shrink-0 bg-red-600/30 hover:bg-red-600/50 transition-colors duration-200 text-red-300 hover:text-red-100"
                      title="Download SVG"
                    >
                      <Icon name="download" className="text-lg" />
                    </button>
                  </div>
                  <div ref={coreTasksChartRef} className="h-[400px] min-w-0 overflow-hidden">
                    <YearWiseCoreTasksChart entries={coreTaskTrends} tasks={CORE_TASK_TRENDS.categories} />
                  </div>
                </div>
                {coreTaskTrends.length > 0 && <AnnualDataTable entries={coreTaskTrends} config={CORE_TASK_TRENDS} label="Core task data table" percentages={false} />}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default Charts;
