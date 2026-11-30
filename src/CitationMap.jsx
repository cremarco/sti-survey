import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as d3 from 'd3';
import Navigation from './Navigation';
import Icon from './Icon';
import { buildCitationGraph, getBibliographicReferences } from './lib/citationGraph';
import { matchesPaper } from './lib/surveyTerms';
import downloadSvg from './lib/downloadSvg';

function highlightCitationPaper(svg, paperId) {
  const nodes = [...svg.querySelectorAll('[data-paper-id]')];
  const edges = svg.querySelectorAll('[data-source][data-target]');
  const activeId = nodes.some((node) => node.dataset.paperId === paperId) ? paperId : undefined;
  const related = new Set([activeId]);

  for (const edge of edges) {
    const { source, target } = edge.dataset;
    const connected = source === activeId || target === activeId;
    if (connected) {
      related.add(source);
      related.add(target);
    }
    edge.setAttribute('fill-opacity', !activeId || connected ? '1' : '0.1');
  }

  for (const node of nodes) {
    const id = node.dataset.paperId;
    const active = id === activeId;
    node.setAttribute('opacity', !activeId || related.has(id) ? '1' : '0.35');
    node.toggleAttribute('data-highlighted', active);
    const arc = node.querySelector('[data-arc]');
    arc.setAttribute('stroke', active ? '#f5f5f5' : 'none');
    arc.setAttribute('stroke-width', active ? '2' : '0');
  }
}

function renderChordChart(graph, container) {
  const width = 1180;
  const height = width + 150;
  const innerRadius = Math.min(width, height) * 0.5 - 200;
  const outerRadius = innerRadius + 10;
  const chordPadAngle = 8 / innerRadius;

  const papers = graph.diagramPapers;
  const names = papers.map((paper) => graph.labels.get(paper.id));
  if (papers.length === 0) return;

  const index = new Map(papers.map((paper, i) => [paper.id, i]));
  const matrix = papers.map((paper) => {
    const row = papers.map(() => 0);
    for (const targetId of graph.outgoing.get(paper.id)) row[index.get(targetId)] = 1;
    return row;
  });

  const lastByAuthor = new Map();
  const evolveMap = new Map();
  papers.forEach((paper, i) => {
    const last = lastByAuthor.get(paper.firstAuthor);
    if (last && last.year < paper.year) evolveMap.set(i, graph.labels.get(last.id));
    if (!last || last.year < paper.year) lastByAuthor.set(paper.firstAuthor, paper);
  });

  // D3 generators for chord diagram
  const chord = d3.chordDirected()
    .padAngle(chordPadAngle)
    .sortSubgroups(d3.descending)
    .sortChords(d3.descending);
  const arc = d3.arc().innerRadius(innerRadius).outerRadius(outerRadius);
  const selectingArea = d3.arc()
    .startAngle((d) => d.startAngle - chordPadAngle / 2)
    .endAngle((d) => d.endAngle + chordPadAngle / 2)
    .innerRadius(innerRadius)
    .outerRadius(outerRadius + 200);
  const ribbon = d3.ribbonArrow().radius(innerRadius + 1).headRadius(7).padAngle(0);
  const colors = d3.quantize(d3.interpolateRainbow, names.length);

  // Create SVG container
  const svg = d3
    .create('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', [-width / 2, -height / 2, width, height])
    .attr('role', 'img')
    .attr('aria-label', 'Citation diagram. The named relationships are also available in Find a paper.')
    .attr('style', 'width: 100%; height: auto; font: 10px sans-serif;');

  const chords = chord(matrix);

  // Create groups for each node
  const group = svg
    .append('g')
    .selectAll('g')
    .data(chords.groups)
    .join('g')
    .attr('class', (d) => `group-${d.index}`)
    .attr('data-paper-id', (d) => papers[d.index].id);

  // Add arcs for each group
  group
    .append('path')
    .attr('data-arc', '')
    .attr('fill', (d) => colors[d.index])
    .attr('d', arc);

  // Add labels for each group
  const labels = group
    .append('text')
    .each((d) => (d.angle = (d.startAngle + d.endAngle) / 2))
    .attr('dy', '0.35em')
    .attr('transform', (d) => `
      rotate(${(d.angle * 180) / Math.PI - 90})
      translate(${outerRadius + 5})
      ${d.angle > Math.PI ? 'rotate(180)' : ''}
    `)
    .attr('text-anchor', (d) => (d.angle > Math.PI ? 'end' : null))
    .attr('fill', '#e5e7eb') // Tailwind text-gray-200
    .each(function(d) {
      const g = d3.select(this);
      g.append('tspan')
        .attr('font-weight', 'bold')
        .text(names[d.index]);
      if (evolveMap.get(d.index)) {
        g.append('tspan')
          .attr('dx', 4)
          .attr('font-weight', 'normal')
          .text(` ≪ ${evolveMap.get(d.index)}`);
      }
    });

  labels.filter((d) => papers[d.index].id === papers[0].id)
    .append('tspan')
    .attr('data-earliest-paper', papers[0].id)
    .attr('dx', 6)
    .attr('dy', '-0.2em')
    .attr('fill', '#f87171')
    .attr('font-size', 20)
    .attr('font-weight', 'bold')
    .text(' •');

  // Pointer preview is temporary. Leaving the node restores the Finder selection.
  group
    .append('path')
    .attr('fill', 'none')
    .attr('pointer-events', 'all')
    .attr('d', selectingArea)
    .on('pointerenter', (event, d) => {
      if (event.pointerType === 'mouse') highlightCitationPaper(svg.node(), papers[d.index].id);
    })
    .on('pointerleave', () => highlightCitationPaper(svg.node(), svg.node().dataset.selectedPaper));

  // Add tooltips for groups
  group
    .append('title')
    .text(
      (d) => `${papers[d.index].title} (${names[d.index]})
Outgoing citations (this paper cites): ${d3.sum(chords, (c) => (c.source.index === d.index ? c.source.value : 0))}
Incoming citations (cited by others): ${d3.sum(chords, (c) => (c.target.index === d.index ? c.source.value : 0))}`
    );

  // Add chord edges
  const edges = svg
    .append('g')
    .selectAll('path')
    .data(chords)
    .join('path')
    .attr('mix-blend-mode', 'darken')
    .attr('class', 'edges')
    .attr('data-source', (d) => papers[d.source.index].id)
    .attr('data-target', (d) => papers[d.target.index].id)
    .attr('d', ribbon)
    .attr('fill', (d) => colors[d.source.index]);

  // Add tooltips for edges
  edges
    .append('title')
    .text((d) => `${papers[d.source.index].title} cites ${papers[d.target.index].title}: ${d.source.value}`);

  // Append SVG to container
  container.replaceChildren(svg.node());

}


function RelatedPapers({ label, ids, graph, selectPaper }) {
  return (
    <section className="min-w-0" aria-label={label}>
      <h3 className="font-semibold">{label} <span className="text-base-content/75">({ids.length})</span></h3>
      {ids.length === 0 ? <p className="mt-2 text-sm text-base-content/75">No links within this catalogue.</p> : (
        <ul className="mt-2 divide-y divide-base-300">
          {ids.map((id) => (
            <li key={id}>
              <button type="button" className="min-h-11 w-full py-2 text-left text-sm underline underline-offset-4 hover:text-primary" onClick={() => selectPaper(id)}>
                {graph.byId.get(id).title} <span className="text-base-content/75">· {graph.labels.get(id)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function CitationMap({ data }) {
  const graph = useMemo(() => buildCitationGraph(data), [data]);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [panelChoice, setPanelChoice] = useState(null);
  const panelOpen = panelChoice ?? params.has('paper');
  const selected = graph.byId.get(params.get('paper'));
  const selectedId = selected?.id;
  const shownInDiagram = graph.diagramPapers.includes(selected);
  const chartRef = useRef(null);
  const diagramRegionRef = useRef(null);
  const searchRef = useRef(null);
  const detailRef = useRef(null);
  const pendingDetailFocus = useRef(null);
  const matched = graph.papers.filter((paper) => matchesPaper(paper, query));

  function selectPaper(id) {
    if (id === selectedId) {
      detailRef.current?.focus();
      return;
    }
    pendingDetailFocus.current = id;
    const next = new URLSearchParams(params);
    next.set('paper', id);
    setParams(next);
  }

  function clearSelection() {
    pendingDetailFocus.current = null;
    setPanelChoice(true);
    const next = new URLSearchParams(params);
    next.delete('paper');
    setParams(next);
    searchRef.current?.focus();
  }

  function showOnDiagram() {
    const region = diagramRegionRef.current;
    const node = Array.from(chartRef.current?.querySelectorAll('[data-paper-id]') ?? [])
      .find((item) => item.dataset.paperId === selectedId);
    const arc = node?.querySelector('[data-arc]');
    if (!region || !arc) return;

    const bounds = region.getBoundingClientRect();
    const marker = arc.getBoundingClientRect();
    region.scrollBy({ left: marker.left + marker.width / 2 - (bounds.left + bounds.width / 2) });
    window.scrollBy({ top: marker.top + marker.height / 2 - window.innerHeight / 2, behavior: 'instant' });
    region.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (selectedId && selectedId === pendingDetailFocus.current) {
      pendingDetailFocus.current = null;
      detailRef.current?.focus();
    }
  }, [selectedId]);

  useEffect(() => {
    if (chartRef.current) renderChordChart(graph, chartRef.current);
  }, [graph]);

  useEffect(() => {
    const svg = chartRef.current?.querySelector('svg');
    if (!svg) return;
    if (selectedId) svg.dataset.selectedPaper = selectedId;
    else delete svg.dataset.selectedPaper;
    highlightCitationPaper(svg, selectedId);
  }, [graph, selectedId]);

  return (
    <div className="min-h-screen bg-neutral-900 flex flex-col">
      <Navigation />
      <main className="flex-1 flex flex-col items-center justify-center py-12 px-4">
        <div className="w-full max-w-7xl flex flex-col items-center">
          <div className="w-full pb-4 mb-8 flex justify-between items-start">
            <div>
              <h1 className="text-3xl md:text-4xl text-neutral-100 font-bold tracking-tight mb-2">Citation Map</h1>
              <p id="citation-diagram-guide" className="text-neutral-400 text-base">
                <span className="md:hidden">Arrows point to cited papers. Scroll the diagram sideways or use Find a paper.</span>
                <span className="hidden md:inline">Arrows point to cited papers. Open the finder to inspect citations and highlight a paper.</span>
              </p>
              <p className="text-neutral-400 text-sm mt-1"><span className="font-mono">≪ Author Year</span> marks earlier work by the same first author. The red dot marks the earliest paper in the map.</p>
              <button type="button" className="btn btn-sm mt-3 min-h-10 max-md:bg-indigo-400! max-md:text-neutral-950!" aria-expanded={panelOpen} aria-controls="citation-lookup" onClick={() => setPanelChoice(!panelOpen)}>
                {panelOpen ? 'Hide paper finder' : 'Find a paper'}
              </button>
            </div>
            <button
              onClick={() => downloadSvg(chartRef.current?.querySelector('svg'), 'citation-map.svg', (svg) => {
                svg.querySelectorAll('text').forEach((label) => label.setAttribute('fill', '#171717'));
                highlightCitationPaper(svg);
              })}
              className="flex items-center justify-center w-11 h-11 shrink-0 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-indigo-100 border border-indigo-500/30 hover:border-indigo-500/50 transition-all duration-200 shadow-lg"
              disabled={graph.links === 0}
              title="Download SVG"
              aria-label="Download citation map SVG"
            >
              <Icon name="download" className="text-lg" />
            </button>
          </div>
        </div>
        <div className="w-full max-w-7xl mb-4" id="citation-lookup" hidden={!panelOpen}>
          <div className="grid gap-5 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,1.5fr)]">
            <section className="min-w-0" aria-labelledby="find-paper">
              <h2 id="find-paper" className="text-lg font-semibold">Find a paper</h2>
              <label className="mt-2 grid gap-1 text-sm">
                Search citations by paper
                <input ref={searchRef} className="input w-full" type="search" placeholder="Title, author, or year" value={query} onChange={(event) => setQuery(event.target.value)} />
              </label>
              <p role="status" className="my-2 text-sm text-base-content/75">{matched.length} of {graph.papers.length} papers</p>
              {matched.length > 0 ? (
                <ul className="max-h-56 overflow-auto divide-y divide-base-300 border border-base-300" aria-label="Matching papers">
                  {matched.map((paper) => (
                    <li key={paper.id}>
                      <button
                        type="button"
                        aria-pressed={selectedId === paper.id}
                        onClick={() => selectPaper(paper.id)}
                        className={`min-h-11 w-full p-3 text-left hover:bg-base-200 ${selectedId === paper.id ? 'bg-primary/15' : ''}`}
                      >
                        <span className="block text-sm font-semibold">{paper.title}</span>
                        <span className="block text-xs text-base-content/75">{graph.labels.get(paper.id)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="border border-base-300 p-4 text-sm">No matching papers. Try another title or author.</p>}
            </section>
            <section className="min-w-0 border border-base-300 p-4" ref={detailRef} tabIndex={-1} aria-labelledby="paper-citations">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 id="paper-citations" className="text-lg font-semibold">{selected?.title ?? 'Citation details'}</h2>
                  {selected && (
                    <p className="mt-1 text-sm text-base-content/75">
                      {graph.labels.get(selectedId)} · {shownInDiagram ? 'Highlighted in diagram' : 'No links in diagram'}
                    </p>
                  )}
                </div>
                {selected && <button className="btn btn-ghost btn-sm" type="button" onClick={clearSelection}>Clear</button>}
              </div>
              {selected ? (
                <>
                  <p className="mt-2 text-sm text-base-content/85">Bibliographic references: <strong>{getBibliographicReferences(selected).length}</strong></p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <Link className="link text-sm" to={`/survey?paper=${encodeURIComponent(selectedId)}`}>View survey record</Link>
                    {shownInDiagram && (
                      <button type="button" className="link text-sm" onClick={showOnDiagram}>Show on diagram</button>
                    )}
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <RelatedPapers label="Cites in catalogue" ids={graph.outgoing.get(selectedId) ?? []} graph={graph} selectPaper={selectPaper} />
                    <RelatedPapers label="Cited by catalogue papers" ids={graph.incoming.get(selectedId) ?? []} graph={graph} selectPaper={selectPaper} />
                  </div>
                </>
              ) : (
                <p className="mt-2 text-sm text-base-content/75">
                  {params.has('paper') ? 'This paper is no longer in the survey. Select another paper to explore its citations.' : 'Select a paper to see which papers it cites and which papers cite it.'}
                </p>
              )}
            </section>
          </div>
        </div>
        {graph.links > 0 ? (
          <div ref={diagramRegionRef} className="w-full overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable citation diagram" aria-describedby="citation-diagram-guide">
            <div ref={chartRef} className="w-full min-w-[760px] flex justify-center items-center" />
          </div>
        ) : <p>No citation relationships are recorded within this survey.</p>}
      </main>
    </div>
  );
}
