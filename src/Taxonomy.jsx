/**
 * Taxonomy Component
 *
 * Interactive radial tree visualization for STI approaches taxonomy.
 * Colors are preserved while layout and rendering logic are optimized.
 */

import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import Navigation from './Navigation';
import Icon from './Icon';
import { CORE_TASKS } from './lib/surveyTerms';
import downloadSvg from './lib/downloadSvg';
import schema from '../public/data/sti-survey.schema.json';

const GROUP_LABELS = {
  systemLevel: 'System level',
  resourcheImplementation: 'Implementation',
  dataInterface: 'Data interface'
};

const CORE_TASK_KEYS = ['coreTasks.cta', 'coreTasks.cpa', 'coreTasks.cea', 'coreTasks.cnea'];
const BASE_EDGE_COLOR = '#a3a3a3';
const MIN_CHART_SIZE = 760;
const MAX_CHART_SIZE = 1500;
const CHART_SCALE_FACTOR = 1.12;

const TAILWIND_LABEL_ORDER = [
  '#ef4444', // red-500
  '#f97316', // orange-500
  '#f59e0b', // amber-500
  '#eab308', // yellow-500
  '#84cc16', // lime-500
  '#22c55e', // green-500
  '#10b981', // emerald-500
  '#14b8a6', // teal-500
  '#06b6d4', // cyan-500
  '#0ea5e9', // sky-500
  '#3b82f6', // blue-500
  '#818cf8', // indigo-400
  '#a78bfa', // violet-400
  '#a855f7', // purple-500
  '#d946ef', // fuchsia-500
  '#ec4899', // pink-500
  '#f43f5e', // rose-500
  '#94a3b8', // slate-400
  '#9ca3af', // gray-400
  '#a1a1aa', // zinc-400
  '#a3a3a3', // neutral-400
  '#a8a29e', // stone-400
  '#b7a38b', // taupe
  '#9b7ba8', // mauve
  '#cbd5e1', // mist
  '#8aab46' // olive
];

function getTopLevelLabel(meta, prop, fallback) {
  void meta;
  return prop?.label || fallback;
}

function getChildLabel(subProp, key) {
  return subProp?.label || key;
}

function capitalizeFirstLetter(value) {
  if (typeof value !== 'string' || value.length === 0) return value;
  const firstLetterIndex = value.search(/[A-Za-zÀ-ÖØ-öø-ÿ]/);
  if (firstLetterIndex === -1) return value;
  return (
    value.slice(0, firstLetterIndex) +
    value.charAt(firstLetterIndex).toUpperCase() +
    value.slice(firstLetterIndex + 1)
  );
}

function getBranchColor(node, colorMap) {
  let current = node;
  while (current) {
    const nodeKey = current.data?.key;
    const nodeName = current.data?.name;
    if (nodeKey && colorMap[nodeKey]) return colorMap[nodeKey];
    if (nodeName && colorMap[nodeName]) return colorMap[nodeName];
    current = current.parent;
  }
  return BASE_EDGE_COLOR;
}

function buildOrderedLabelColorMap(root) {
  const labels = root
    .descendants()
    .filter((node) => node.depth > 0 && (node.depth === 1 || node.children))
    .sort((a, b) => a.x - b.x);
  const map = new Map();

  labels.forEach((node, index) => {
    map.set(node, TAILWIND_LABEL_ORDER[index % TAILWIND_LABEL_ORDER.length]);
  });

  return map;
}

function projectToCartesian(node) {
  return [
    Math.cos(node.x - Math.PI / 2) * node.y,
    Math.sin(node.x - Math.PI / 2) * node.y
  ];
}

function drawCurvedConnection(group, sourceNode, targetNode) {
  if (!sourceNode || !targetNode) return;
  const [sx, sy] = projectToCartesian(sourceNode);
  const [tx, ty] = projectToCartesian(targetNode);
  const cx = ((sx + tx) / 2) * 0.68;
  const cy = ((sy + ty) / 2) * 0.68;
  const pathData = `M${sx},${sy} Q${cx},${cy} ${tx},${ty}`;

  group.append('path').attr('d', pathData);
}

function buildTopLevelNode(name, meta, schemaProps, uiTaxonomyChildren) {
  const prop = schemaProps[name];
  let subChildren = [];

  if (Array.isArray(uiTaxonomyChildren[name])) {
    subChildren = uiTaxonomyChildren[name].map((value) => ({
      name: value,
      key: `${name}.${value}`
    }));
  } else if (prop?.properties?.type?.enum) {
    subChildren = prop.properties.type.enum.map((value) => ({
      name: value,
      key: `${name}.type.${value}`
    }));
  } else if (prop?.properties) {
    Object.entries(prop.properties).forEach(([subKey, subProp]) => {
      if (subProp?.enum) {
        subChildren = subProp.enum.map((value) => ({
          name: value,
          key: `${name}.${subKey}.${value}`
        }));
      }
    });
  }

  if (subChildren.length === 0 && prop?.properties) {
    subChildren = Object.entries(prop.properties).map(([subKey, subProp]) => ({
      name: getChildLabel(subProp, subKey),
      key: `${name}.${subKey}`
    }));
  }

  return {
    name: getTopLevelLabel(meta, prop, name),
    key: name,
    taxonomy: meta?.taxonomy,
    children: subChildren.length > 0 ? subChildren : undefined
  };
}

function buildTaxonomyFromSchema(json) {
  const uiMeta = json._uiMeta || {};
  const uiGroups = json._uiGroups || {};
  const uiTaxonomyChildren = json._uiTaxonomyChildren || {};
  const schemaProps = json.properties || {};

  const map = {};
  Object.entries(uiMeta).forEach(([name, meta]) => {
    const prop = schemaProps[name];
    const label = getTopLevelLabel(meta, prop, name);
    if (meta?.color) {
      map[name] = meta.color;
      if (label !== name) map[label] = meta.color;
    }
  });

  const topLevelNodes = Object.entries(uiMeta).map(([name, meta]) =>
    buildTopLevelNode(name, meta, schemaProps, uiTaxonomyChildren)
  );
  const groupedKeys = new Set(Object.values(uiGroups).flat());

  const groupedChildren = Object.entries(uiGroups)
    .map(([groupKey, keys]) => {
      const groupChildren = keys
        .map((key) => topLevelNodes.find((node) => node.key === key))
        .filter(Boolean);

      if (groupChildren.length === 0) return null;

      return {
        name: GROUP_LABELS[groupKey] || groupKey,
        key: groupKey,
        children: groupChildren
      };
    })
    .filter(Boolean);

  const ungroupedChildren = topLevelNodes.filter((node) => !groupedKeys.has(node.key));
  const rootChildren = [...ungroupedChildren, ...groupedChildren].map((node, index) => ({
    ...node,
    name: `${index + 1} ${node.name}`
  }));

  return {
    treeData: {
      name: 'Taxonomy',
      key: 'taxonomy-root',
      children: rootChildren
    },
    branchColorMap: map
  };
}

function getLayoutConfig(root, width) {
  const leafCount = root.leaves().length;
  const denseGraph = leafCount > 38;
  const outerPadding = Math.max(160, Math.min(230, Math.round(width * 0.15)));
  const radius = width / 2 - outerPadding;

  return {
    radius,
    siblingSeparation: denseGraph ? 3.25 : 2.9,
    branchSeparation: denseGraph ? 6.5 : 5.8,
    groupSeparation: denseGraph ? 10.8 : 9.6,
    leafFontSize: width < 1200 ? 11 : 12,
    midFontSize: width < 1200 ? 13 : 14,
    topFontSize: width < 1200 ? 14 : 15,
    labelOffset: width < 1200 ? 13 : 14
  };
}

const { treeData, branchColorMap } = buildTaxonomyFromSchema(schema);

const crossLinks = [
  ...CORE_TASK_KEYS.map((target) => ['supportTasks.dataPreparation', target]),
  ...CORE_TASK_KEYS.map((target) => ['supportTasks.columnClassification', target]),
  ['supportTasks.subjectDetection', 'coreTasks.cpa'],
  ['supportTasks.datatypeAnnotation', 'coreTasks.cpa'],
  ['supportTasks.entityLinking', 'coreTasks.cta'],
  ['supportTasks.entityLinking', 'coreTasks.cea'],
  ['supportTasks.typeAnnotation', 'coreTasks.cta'],
  ['supportTasks.predicateAnnotation', 'coreTasks.cpa'],
  ['supportTasks.nilAnnotation', 'coreTasks.cnea'],
];

function getCoreTaskName(key) {
  return CORE_TASKS[key.split('.').pop()];
}

function TaxonomyBranch({ node }) {
  const label = capitalizeFirstLetter(node.name);
  const fullTask = node.key.startsWith('coreTasks.') && getCoreTaskName(node.key);
  const related = crossLinks.filter(([from]) => from === node.key).map(([, to]) => to.split('.').pop().toUpperCase());

  return (
    <li className="py-1.5">
      <span>{label}{fullTask && <span className="text-base-content/75"> · {fullTask}</span>}</span>
      {related.length > 0 && (
        <p className="text-sm text-base-content/75">Supports {related.join(', ')}</p>
      )}
      {node.children?.length > 0 && (
        <ul className="mt-1 border-l border-base-300 pl-4">
          {node.children.map((child) => <TaxonomyBranch key={child.key} node={child} />)}
        </ul>
      )}
    </li>
  );
}

function drawRadialTidyTree(container, width) {
  const root = d3.hierarchy(treeData);
  const {
    radius,
    siblingSeparation,
    branchSeparation,
    groupSeparation,
    leafFontSize,
    midFontSize,
    topFontSize,
    labelOffset
  } = getLayoutConfig(root, width);

  const topKey = (node) => {
    let current = node;
    while (current.depth > 1) current = current.parent;
    return current.data.key;
  };

  d3
    .cluster()
    .size([2 * Math.PI, radius])
    .separation((a, b) => {
      if (a.parent === b.parent) return siblingSeparation;
      if (topKey(a) === topKey(b)) return branchSeparation;
      return groupSeparation;
    })(root);

  // Force concentric depth rings: same depth => same distance from center.
  const maxDepth = d3.max(root.descendants(), (node) => node.depth) || 1;
  root.each((node) => {
    node.y = (node.depth / maxDepth) * radius;
  });

  const linkGenerator = d3.linkRadial().angle((d) => d.x).radius((d) => d.y);
  const labelColorMap = buildOrderedLabelColorMap(root);
  const nodeTransform = (d) => `rotate(${(d.x * 180) / Math.PI - 90}) translate(${d.y},0)`;
  const textTransform = (d, radialDistance = d.y) =>
    `rotate(${(d.x * 180) / Math.PI - 90}) translate(${radialDistance},0) rotate(${d.x >= Math.PI ? 180 : 0})`;

  const svg = d3
    .create('svg')
    .attr('viewBox', [-width / 2, -width / 2, width, width])
    .attr('width', '100%')
    .attr('height', width)
    .attr('role', 'img')
    .attr('aria-label', 'Radial STI taxonomy. Switch to Outline for the hierarchy in text.')
    .attr('style', 'height: auto; font: 12px ui-sans-serif, system-ui, sans-serif; background: none;');

  svg
    .append('g')
    .attr('fill', 'none')
    .attr('stroke-width', 1.35)
    .selectAll('path')
    .data(root.links())
    .join('path')
    .attr('d', linkGenerator)
    .attr('stroke', BASE_EDGE_COLOR)
    .attr('stroke-opacity', 0.72);

  svg
    .append('g')
    .selectAll('circle')
    .data(root.descendants())
    .join('circle')
    .attr('transform', nodeTransform)
    .attr('r', 2.6)
    .attr('fill', BASE_EDGE_COLOR)
    .attr('opacity', 0.95);

  svg
    .append('g')
    .attr('stroke-linejoin', 'round')
    .attr('stroke-width', 2.8)
    .selectAll('text')
    .data(root.descendants())
    .join('text')
    .attr('transform', (d) => textTransform(d))
    .attr('dy', '0.31em')
    .attr('x', (d) => (d.x < Math.PI === !d.children ? labelOffset : -labelOffset))
    .attr('text-anchor', (d) => (d.x < Math.PI === !d.children ? 'start' : 'end'))
    .attr('paint-order', 'stroke')
    .attr('stroke', '#171717')
    .attr('fill', (d) => {
      if (d.depth === 0) return '#ffffff';
      if (!d.children && d.parent?.depth > 0) {
        return labelColorMap.get(d.parent) || getBranchColor(d.parent, branchColorMap);
      }
      return labelColorMap.get(d) || getBranchColor(d, branchColorMap);
    })
    .attr('font-size', (d) => {
      if (d.depth <= 1) return topFontSize;
      if (d.depth === 2) return midFontSize;
      return leafFontSize;
    })
    .attr('font-weight', (d) => (d.depth <= 2 ? '700' : '500'))
    .text((d) => capitalizeFirstLetter(d.data.name));

  container.replaceChildren(svg.node());
  const nodeByKey = new Map(root.descendants().map((node) => [node.data.key, node]));

  const customLinksGroup = d3
    .select(svg.node())
    .append('g')
    .attr('fill', 'none')
    .attr('stroke', BASE_EDGE_COLOR)
    .attr('stroke-width', 1)
    .attr('stroke-dasharray', '5,4')
    .attr('stroke-opacity', 0.42);

  crossLinks.forEach(([from, to]) => {
    drawCurvedConnection(customLinksGroup, nodeByKey.get(from), nodeByKey.get(to));
  });
}

export default function Taxonomy() {
  const chartRef = useRef(null);
  const [showOutline, setShowOutline] = useState(false);
  const view = showOutline ? 'outline' : 'diagram';

  useEffect(() => {
    const container = chartRef.current;
    if (view !== 'diagram' || !container) return;

    const draw = () => {
      const size = Math.max(MIN_CHART_SIZE, Math.min(MAX_CHART_SIZE, Math.round(container.clientWidth * CHART_SCALE_FACTOR)));
      drawRadialTidyTree(container, size);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [view]);

  return (
    <div className="min-h-screen bg-neutral-900 flex flex-col">
      <Navigation />
      <main className="flex-1 flex flex-col items-center justify-center py-10 md:py-12 px-1">
        <div className="w-full max-w-7xl pb-4 mb-6 md:mb-8 flex justify-between items-start gap-3 px-3 md:px-0">
          <div>
            <h1 className="text-3xl md:text-4xl text-neutral-100 font-bold tracking-tight mb-2">STI Approaches Taxonomy</h1>
            <p id="taxonomy-diagram-guide" className="text-neutral-400">
              <span className={showOutline ? '' : 'hidden md:inline'}>Hierarchical classification of STI approaches and methods</span>
              {!showOutline && <span className="md:hidden">Scroll the diagram sideways to see all branches, or read the outline.</span>}
            </p>
            <button className="btn btn-sm min-h-10 mt-3 max-md:bg-indigo-400! max-md:text-neutral-950!" type="button" aria-expanded={showOutline} aria-controls="taxonomy-outline taxonomy-diagram" onClick={() => setShowOutline(!showOutline)}>
              {showOutline ? 'Show diagram' : 'Read the outline'}
            </button>
          </div>
          {!showOutline && (
            <button
              className="shrink-0 flex items-center justify-center w-11 h-11 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-indigo-100 border border-indigo-500/30"
              type="button"
              aria-label="Download taxonomy SVG"
              title="Download SVG"
              onClick={() => downloadSvg(chartRef.current?.querySelector('svg'), 'taxonomy.svg', (svg) => {
                svg.querySelectorAll('text').forEach((label) => label.setAttribute('stroke', 'white'));
                svg.querySelector('text')?.setAttribute('fill', '#171717');
              })}
            >
              <Icon name="download" className="text-lg" />
            </button>
          )}
        </div>
        <section id="taxonomy-outline" hidden={!showOutline} aria-label="Taxonomy outline" className="w-full max-w-7xl divide-y divide-base-300 border-y border-base-300">
          {treeData.children.map((branch) => (
            <details className="collapse collapse-arrow" key={branch.key}>
              <summary className="collapse-title cursor-pointer text-lg font-semibold">{branch.name}</summary>
              <div className="collapse-content">
                <ul className="border-l border-base-300 pl-4">
                  {branch.children?.map((node) => <TaxonomyBranch node={node} key={node.key} />)}
                </ul>
              </div>
            </details>
          ))}
        </section>
        <section id="taxonomy-diagram" hidden={showOutline} aria-label="Taxonomy diagram" className="w-full">
          <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-base-content/80 mx-auto max-w-7xl px-3 md:px-0" aria-label="Diagram legend">
            <li className="flex items-center gap-2"><span aria-hidden="true" className="w-7 border-t border-base-content/60" /> Solid lines show categories and subcategories.</li>
            <li className="flex items-center gap-2"><span aria-hidden="true" className="w-7 border-t border-dashed border-base-content/60" /> Dashed lines connect supporting steps to core tasks.</li>
          </ul>
          <div className="overflow-x-auto border border-base-300" role="region" aria-label="Scrollable radial taxonomy" aria-describedby="taxonomy-diagram-guide" tabIndex={0}>
            <div ref={chartRef} className="min-w-[760px]" />
          </div>
        </section>
      </main>
    </div>
  );
}
