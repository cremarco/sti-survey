/**
 * STI Survey Data Application
 * 
 * This application provides a comprehensive interface for viewing and analyzing
 * survey data related to semantic table interpretation approaches.
 * 
 * Features:
 * - Interactive data table with sorting and filtering
 * - Field validation with missing data indicators
 * - Visual badges for method types, domains, and user revision types
 * - Responsive design with collapsible navigation
 * - Integration with external chart components
 * 
 * Data Structure:
 * - Each row represents a research paper/approach
 * - Fields include authors, methods, domains, tasks, and validation info
 * - Required fields are validated and highlighted when missing
 * 
 * Components:
 * - Main data table with React Table
 * - Cell renderers for different data types
 * - Navigation and routing system
 * - Statistics calculation and display
 */

import { useState, useEffect, useMemo, useRef } from "react";
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import * as d3 from 'd3';
import CitationMap from "./CitationMap";
import Taxonomy from "./Taxonomy";
import Navigation from "./Navigation";
import Charts from "./Charts";
import SurveyTable from "./SurveyTable";
import Icon from "./Icon";
import useSurveyData from "./hooks/useSurveyData";
import { buildBaseSurveyStats, toHomeStats } from "./lib/surveyStats";
import { CORE_TASKS } from "./lib/surveyTerms";

/**
 * Main App component with routing
 */
function App() {
  const { data, loading, error, retry } = useSurveyData();
  const [animationStarted, setAnimationStarted] = useState(false);
  const location = useLocation();
  useEffect(() => {
    const names = { '/survey': 'Survey', '/citation-map': 'Citation Map', '/taxonomy': 'Taxonomy', '/charts': 'Charts' };
    const page = names[location.pathname];
    document.title = page ? `${page} | STI Survey Companion` : 'STI Survey Companion';
  }, [location.pathname]);

  
  // Refs for charts
  const chartRefs = useRef({
    total: null,
    yearRange: null,
    cta: null,
    cpa: null,
    cea: null,
    cnea: null
  });

  // Start animations when data is loaded and on home page
  useEffect(() => {
    if (data.length > 0 && location.pathname === '/') {
      if (!animationStarted) {
        const timer = setTimeout(() => setAnimationStarted(true), 500);
        return () => clearTimeout(timer);
      }
    } else if (location.pathname !== '/') {
      // Reset animation state when leaving home page
      setAnimationStarted(false);
    }
  }, [data, animationStarted, location.pathname]);

  // Function to render mini line chart with animation
  const renderMiniChart = (svgRef, chartData, color, width = 80, height = 30) => {
    if (!svgRef || !chartData || chartData.length === 0) return;

    // Clear previous chart
    d3.select(svgRef).selectAll("*").remove();

    // Create SVG
    const svg = d3.select(svgRef)
      .attr("width", width)
      .attr("height", height);

    // Prepare data - count approaches by year
    const yearCounts = {};
    chartData.forEach(item => {
      if (item.year && typeof item.year === 'number') {
        yearCounts[item.year] = (yearCounts[item.year] || 0) + 1;
      }
    });

    const processedData = Object.entries(yearCounts)
      .map(([year, count]) => ({ year: parseInt(year), count }))
      .sort((a, b) => a.year - b.year);

    if (processedData.length === 0) return;

    // Calculate cumulative counts for growth line
    let cumulative = 0;
    const growthData = processedData.map(item => {
      cumulative += item.count;
      return { year: item.year, cumulative };
    });

    // Scales
    const xScale = d3.scaleLinear()
      .domain(d3.extent(growthData, d => d.year))
      .range([0, width]);

    const yScale = d3.scaleLinear()
      .domain([0, d3.max(growthData, d => d.cumulative)])
      .range([height, 0]);

    // Line generator
    const line = d3.line()
      .x(d => xScale(d.year))
      .y(d => yScale(d.cumulative))
      .curve(d3.curveMonotoneX);

    // Create gradient
    const gradient = svg.append("defs")
      .append("linearGradient")
      .attr("id", `gradient-${color.replace('#', '')}`)
      .attr("gradientUnits", "userSpaceOnUse")
      .attr("x1", "0%")
      .attr("y1", "0%")
      .attr("x2", "0%")
      .attr("y2", "100%");

    gradient.append("stop")
      .attr("offset", "0%")
      .attr("stop-color", color)
      .attr("stop-opacity", 0.8);

    gradient.append("stop")
      .attr("offset", "100%")
      .attr("stop-color", color)
      .attr("stop-opacity", 0.1);

    // Add area with animation
    const area = d3.area()
      .x(d => xScale(d.year))
      .y0(height)
      .y1(d => yScale(d.cumulative))
      .curve(d3.curveMonotoneX);

    const areaPath = svg.append("path")
      .datum(growthData)
      .attr("fill", `url(#gradient-${color.replace('#', '')})`)
      .attr("d", area)
      .style("opacity", 0);

    // Add line with animation
    const linePath = svg.append("path")
      .datum(growthData)
      .attr("fill", "none")
      .attr("stroke", color)
      .attr("stroke-width", 1.5)
      .attr("d", line)
      .style("opacity", 0);

    // Animate both area and line
    areaPath.transition()
      .duration(1200)
      .style("opacity", 1);

    linePath.transition()
      .duration(1200)
      .style("opacity", 1);
  };

  // Effect to render charts when data changes and on home page
  useEffect(() => {
    if (data.length > 0 && animationStarted && location.pathname === '/') {
      // Render all charts simultaneously during number animation
      setTimeout(() => {
        renderMiniChart(chartRefs.current.total, data, "#64748b");
        renderMiniChart(chartRefs.current.yearRange, data, "#3b82f6");
        renderMiniChart(chartRefs.current.cta, data.filter(item => item.coreTasks?.cta), "#f43f5e");
        renderMiniChart(chartRefs.current.cpa, data.filter(item => item.coreTasks?.cpa), "#f97316");
        renderMiniChart(chartRefs.current.cea, data.filter(item => item.coreTasks?.cea), "#f59e0b");
        renderMiniChart(chartRefs.current.cnea, data.filter(item => item.coreTasks?.cnea), "#eab308");
      }, 300); // Start charts during counting animation
    }
  }, [data, animationStarted, location.pathname]);

  // Calculate summary statistics with shared logic
  const summaryStats = useMemo(() => {
    return toHomeStats(buildBaseSurveyStats(data));
  }, [data]);

  // Animated counters
  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-900 flex items-center justify-center">
        <div className="text-neutral-300 text-lg" role="status">Loading survey data…</div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen bg-neutral-900 flex items-center justify-center">
        <div className="text-red-400 bg-red-900/20 border border-red-800 p-6 text-lg">
          <div role="alert">Could not load survey data. Check your connection and try again.</div>
          <button type="button" className="btn btn-sm mt-3" onClick={retry}>Try again</button>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={
        <div className="min-h-screen bg-neutral-900 flex flex-col">
          <Navigation />
          <main id="home-main" className="flex-1 flex flex-col items-center justify-center py-12 px-4">
            <div className="w-full max-w-7xl flex flex-col items-center">
              {/* Main Title */}
              <div className="w-full pb-4 mb-8">
                <h1 className="text-3xl md:text-4xl font-bold text-neutral-100 mb-2">
                  STI Survey Companion
                </h1>
                <p className="text-neutral-400 text-lg mb-4">
                  Interactive resources for the <span className="italic">Survey on Semantic Interpretation of Tabular Data: Challenges and Directions</span>
                </p>
                
                <div className="mb-4 flex flex-wrap items-center gap-4">
                  <Link to="/survey" className="btn btn-sm bg-indigo-400! text-neutral-950!">Explore the survey</Link>
                  <a className="text-sm text-indigo-200 underline underline-offset-4" href="https://github.com/cremarco/sti-survey#citation">How to cite</a>
                  <a className="text-sm text-indigo-200 underline underline-offset-4" href="#survey-resources">More resources</a>
                </div>
                {/* Authors */}
                <div className="text-neutral-300 text-sm mb-2">
                  <p>Marco Cremaschi¹, Blerina Spahiu¹, Ernesto Jiménez-Ruiz², Matteo Palmonari¹</p>
                </div>
                
                {/* Affiliations */}
                <div className="text-neutral-400 text-xs mb-4">
                  <p>¹ Department of Informatics, Systems and Communication (DISCo), University of Milano-Bicocca, viale Sarca, 336 - Edificio U14, Milan, 20126, Italy</p>
                  <p>² City St George’s, University of London, Northampton Square, London, EC1V 0HB, United Kingdom</p>
                </div>
              </div>
              
              {/* Data Overview Section */}
              <div className="w-full mb-8">
                {/* Overall Data Snapshot */}
                <div className="bg-neutral-800 shadow-lg overflow-hidden">
                  <div className="p-6 pb-0">
                    <div className="flex items-center justify-between mb-6">
                      <h2 className="text-xl font-bold text-neutral-100 flex items-center">
                        <Icon name="analytics" className="mr-2 text-blue-400" />
                        Data Overview
                      </h2>
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
                      <div className="bg-slate-500/10 p-4 relative min-h-[80px]">
                        <div className="text-2xl font-bold text-slate-100">{summaryStats.totalEntries}</div>
                        <div className="text-xs text-slate-300">Reviewed publications</div>
                        <svg
                          ref={el => chartRefs.current.total = el}
                          className="absolute bottom-0 right-0 opacity-70"
                          style={{ pointerEvents: 'none' }}
                        />
                      </div>
                      <div className="bg-blue-500/10 p-4 relative min-h-[80px]">
                        <div className="text-2xl font-bold text-blue-100">{summaryStats.yearRange.min} - {summaryStats.yearRange.max}</div>
                        <div className="text-xs text-blue-300">Year Range</div>
                        <svg
                          ref={el => chartRefs.current.yearRange = el}
                          className="absolute bottom-0 right-0 opacity-70"
                          style={{ pointerEvents: 'none' }}
                        />
                      </div>
                      <div className="bg-rose-500/10 p-4 relative min-h-[80px]">
                        <div className="text-2xl font-bold text-rose-100">{summaryStats.taskCounts.cta}</div>
                        <div className="text-xs text-rose-300">CTA<span className="block text-neutral-300">{CORE_TASKS.cta}</span></div>
                        <svg
                          ref={el => chartRefs.current.cta = el}
                          className="absolute bottom-0 right-0 opacity-70"
                          style={{ pointerEvents: 'none' }}
                        />
                      </div>
                      <div className="bg-orange-500/10 p-4 relative min-h-[80px]">
                        <div className="text-2xl font-bold text-orange-100">{summaryStats.taskCounts.cpa}</div>
                        <div className="text-xs text-orange-300">CPA<span className="block text-neutral-300">{CORE_TASKS.cpa}</span></div>
                        <svg
                          ref={el => chartRefs.current.cpa = el}
                          className="absolute bottom-0 right-0 opacity-70"
                          style={{ pointerEvents: 'none' }}
                        />
                      </div>
                      <div className="bg-amber-500/10 p-4 relative min-h-[80px]">
                        <div className="text-2xl font-bold text-amber-100">{summaryStats.taskCounts.cea}</div>
                        <div className="text-xs text-amber-300">CEA<span className="block text-neutral-300">{CORE_TASKS.cea}</span></div>
                        <svg
                          ref={el => chartRefs.current.cea = el}
                          className="absolute bottom-0 right-0 opacity-70"
                          style={{ pointerEvents: 'none' }}
                        />
                      </div>
                      <div className="bg-yellow-500/10 p-4 relative min-h-[80px]">
                        <div className="text-2xl font-bold text-yellow-100">{summaryStats.taskCounts.cnea}</div>
                        <div className="text-xs text-yellow-300">CNEA<span className="block text-neutral-300">{CORE_TASKS.cnea}</span></div>
                        <svg
                          ref={el => chartRefs.current.cnea = el}
                          className="absolute bottom-0 right-0 opacity-70"
                          style={{ pointerEvents: 'none' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              
              {/* Navigation Boxes */}
              <div id="survey-resources" tabIndex={-1} className="w-full scroll-mt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <Link to="/survey" className="bg-neutral-800 shadow-lg overflow-hidden hover:bg-neutral-700 transition-all duration-300 group">
                    <div className="p-6">
                      <div className="flex items-center mb-4">
                        <div className="w-12 h-12 bg-blue-500/20 flex items-center justify-center mr-4">
                          <Icon name="table_chart" className="text-blue-400 text-xl" />
                        </div>
                        <h3 className="text-lg font-bold text-neutral-100">Survey</h3>
                      </div>
                      <p className="text-neutral-400 text-sm">
                        Explore the complete dataset with interactive filtering, sorting, and detailed information about each approach.
                      </p>
                    </div>
                  </Link>

                  <Link to="/citation-map" className="bg-neutral-800 shadow-lg overflow-hidden hover:bg-neutral-700 transition-all duration-300 group">
                    <div className="p-6">
                      <div className="flex items-center mb-4">
                        <div className="w-12 h-12 bg-green-500/20 flex items-center justify-center mr-4">
                          <Icon name="account_tree" className="text-green-400 text-xl" />
                        </div>
                        <h3 className="text-lg font-bold text-neutral-100">Citation Map</h3>
                      </div>
                      <p className="text-neutral-400 text-sm">
                        Visualize the relationships between research papers through their citation networks and connections.
                      </p>
                    </div>
                  </Link>

                  <Link to="/taxonomy" className="bg-neutral-800 shadow-lg overflow-hidden hover:bg-neutral-700 transition-all duration-300 group">
                    <div className="p-6">
                      <div className="flex items-center mb-4">
                        <div className="w-12 h-12 bg-purple-500/20 flex items-center justify-center mr-4">
                          <Icon name="category" className="text-purple-400 text-xl" />
                        </div>
                        <h3 className="text-lg font-bold text-neutral-100">Taxonomy</h3>
                      </div>
                      <p className="text-neutral-400 text-sm">
                        Discover the hierarchical classification of methods, techniques, and approaches in semantic table interpretation.
                      </p>
                    </div>
                  </Link>

                  <Link to="/charts" className="bg-neutral-800 shadow-lg overflow-hidden hover:bg-neutral-700 transition-all duration-300 group">
                    <div className="p-6">
                      <div className="flex items-center mb-4">
                        <div className="w-12 h-12 bg-orange-500/20 flex items-center justify-center mr-4">
                          <Icon name="bar_chart" className="text-orange-400 text-xl" />
                        </div>
                        <h3 className="text-lg font-bold text-neutral-100">Charts</h3>
                      </div>
                      <p className="text-neutral-400 text-sm">
                        View comprehensive charts and analytics showing trends, distributions, and insights from the survey data.
                      </p>
                    </div>
                  </Link>
                </div>
              </div>
              
              {/* Footer */}
              <footer className="w-full mt-8 p-6 bg-neutral-800">
                <div className="text-center text-neutral-400 text-sm">
                  <p>© 2025 DatAI lab. All rights reserved.</p>
                </div>
              </footer>
            </div>
          </main>
        </div>
      } />
      <Route path="/survey" element={<SurveyTable data={data} />} />
      <Route path="/citation-map" element={<CitationMap data={data} />} />
      <Route path="/taxonomy" element={<Taxonomy />} />
      <Route path="/charts" element={<Charts data={data} />} />
      <Route path="*" element={<><Navigation /><main className="mx-auto max-w-7xl px-4 py-12"><h1 className="text-3xl font-bold">Page not found</h1><Link className="btn mt-4" to="/">Back to home</Link></main></>} />
    </Routes>
  );
}

export default App;
