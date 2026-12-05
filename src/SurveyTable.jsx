/**
 * Survey Table Component
 * 
 * This component handles the main survey data table with all its functionality:
 * - Interactive data table with sorting and filtering
 * - Field validation with missing data indicators
 * - Visual badges for method types, domains, and user revision types
 * - Statistics calculation and display
 * 
 * Features:
 * - Collapsible navigation
 * - Missing field validation and highlighting
 * - Interactive tooltips for missing fields
 * - Sortable columns
 * - Responsive design
 */

// Grouped imports
import { useState, useMemo, useCallback, useLayoutEffect, useRef } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import ViewSwitch from './components/ViewSwitch';
import Navigation from './Navigation';
import { CORE_TASKS, matchesPaper } from './lib/surveyTerms';
import { readSurveyUrl, SURVEY_SORT_COLUMNS, updateSurveyUrl } from './lib/surveyUrlState';
import { buildCitationGraph, getBibliographicReferences } from './lib/citationGraph';
import Icon from "./Icon";
import schema from '../public/data/sti-survey.schema.json';
import { REQUIRED_FIELD_PATHS, isRequiredFieldMissing } from "./lib/surveyValidation";
import { getApplicationPurposeText, getEntityLinkingDescription, getMainMethodTechniqueText, getTechniqueTags } from "./lib/surveyDataAccess";

// Column helper for type-safe column definitions
const columnHelper = createColumnHelper();

// Unified color scheme for consistent styling
const UNIFIED_COLORS = {
  // Primary text color for ID, dates, authors, journal/conf, domain details, method details
  primaryText: '#e5e7eb', // neutral-200
  secondaryText: '#9ca3af', // neutral-400
  accentText: '#6b7280', // neutral-500
  
  // Badge colors using schema colors with consistent opacity
  badgeOpacity: '20', // 12% opacity in hex
  
  // Status colors
  success: '#10b981', // emerald-500
  error: '#ef4444', // red-500
  warning: '#f59e0b', // amber-500
  info: '#3b82f6', // blue-500
};

// Utility functions (outside component)

const TAXONOMY_GROUP_LABELS = {
  systemLevel: 'System level',
  resourcheImplementation: 'Implementation',
  dataInterface: 'Data interface',
};

// Colors aligned with the rendered Taxonomy labels (src/Taxonomy.jsx radial palette)
const TAXONOMY_HEADER_COLORS = {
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
  output: '#8b5cf6',
};

const getAttributeColor = (sectionKey) => {
  return (
    TAXONOMY_HEADER_COLORS[sectionKey] ||
    schema._uiMeta?.[sectionKey]?.color ||
    UNIFIED_COLORS.primaryText
  );
};

const SCHEMA_PROPERTIES = schema.properties || {};

const getSchemaProperty = (path) => {
  if (!path) return null;

  const segments = path.split('.');
  let current = { properties: SCHEMA_PROPERTIES };

  for (const segment of segments) {
    current = current?.properties?.[segment];
    if (!current) return null;
  }

  return current;
};

const getSchemaLabel = (path, fallback) => getSchemaProperty(path)?.label || fallback;

const formatTaxonomyChildLabel = (value) => {
  if (typeof value !== 'string' || value.length === 0) return value;
  if (value.toLowerCase() === 'kg') return 'KG';
  return value.charAt(0).toUpperCase() + value.slice(1);
};

const getTaxonomyChildLabel = (sectionKey, childValue, fallback) => {
  const children = schema._uiTaxonomyChildren?.[sectionKey];
  if (!Array.isArray(children)) return fallback;

  const found = children.find(
    (candidate) => String(candidate).toLowerCase() === String(childValue).toLowerCase()
  );

  return found ? formatTaxonomyChildLabel(found) : fallback;
};

// Function to count approaches with data preparation
const countDataPreparationApproaches = (data) => {
  return data.filter(row => {
    const dataPrep = row.supportTasks?.dataPreparation?.description;
    return dataPrep && dataPrep.trim() !== "";
  }).length;
};

// Generic function to count approaches for any support task
const countSupportTaskApproaches = (data, taskPath) => {
  return data.filter(row => {
    let value;
    if (taskPath.includes('.')) {
      // For nested properties like entityLinking.description or coreTasks.cta
      const parts = taskPath.split('.');
      let current = row;
      for (const part of parts) {
        if (!current) break;
        current = current[part];
      }
      value = current;
    } else {
      // For direct properties
      value = row.supportTasks?.[taskPath];
    }
    
    // Handle boolean values (for core tasks) and string values (for support tasks)
    if (typeof value === 'boolean') {
      return value === true;
    } else if (typeof value === 'string') {
      return value && value.trim() !== "";
    }
    return false;
  }).length;
};
// Unified badge color function
const getUnifiedBadgeColor = (baseColor, isMuted = false) => {
  return {
    backgroundColor: `${baseColor}${isMuted ? '14' : UNIFIED_COLORS.badgeOpacity}`,
    color: baseColor
  };
};

// Legacy functions for backward compatibility


const getUserRevisionBadgeColor = (type) => {
  const lower = type?.toLowerCase();
  const baseColor = getAttributeColor('revision');
  return getUnifiedBadgeColor(baseColor, lower === 'none');
};

const normalizeClusterValues = (clusters) => {
  if (typeof clusters === 'string') {
    const value = clusters.trim();
    return value ? [value] : [];
  }

  if (Array.isArray(clusters)) {
    return clusters
      .filter((cluster) => typeof cluster === 'string')
      .map((cluster) => cluster.trim())
      .filter((cluster) => cluster.length > 0);
  }

  return [];
};

const formatClusterLabel = (cluster) => {
  if (typeof cluster !== 'string' || cluster.length === 0) return cluster;

  return cluster
    .split('_')
    .map((part) => {
      const upper = part.toUpperCase();
      if (['TF', 'IDF', 'LLM', 'NER', 'KG'].includes(upper)) {
        return upper;
      }
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
};

const formatDate = (dateString) => {
  if (!dateString || dateString.trim() === "") return null;
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
};

// Color utility functions (kept for potential future use)


// Unified cell rendering components
const UnifiedTextCell = ({
  value,
  isMissing,
  align = 'left',
  size = 'text-xs',
}) => {
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  const effectiveTextColor = isMissing ? UNIFIED_COLORS.error : UNIFIED_COLORS.primaryText;
  
  return (
    <div className={alignClass}>
      <span 
        className={`${size} ${isMissing ? 'bg-red-500/20 text-red-200 px-2 py-1' : ''}`}
        style={{ color: isMissing ? undefined : effectiveTextColor }}
      >
        {value || (isMissing ? "MISSING" : "")}
      </span>
    </div>
  );
};

const UnifiedDateCell = ({ value, isMissing, align = 'center' }) => {
  const formattedDate = formatDate(value);
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  if (isMissing) {
    return (
      <div className={alignClass}>
        <span className="bg-red-500/20 text-red-200 px-2 py-1">MISSING</span>
      </div>
    );
  }
  
  if (formattedDate) {
    return (
      <div className={alignClass}>
        <div className="flex flex-col items-center">
          <span className="text-xs font-medium" style={{ color: UNIFIED_COLORS.primaryText }}>
            {formattedDate}
          </span>
          {value !== formattedDate && (
            <span className="text-[10px]" style={{ color: UNIFIED_COLORS.secondaryText }} title={`Original: ${value}`}>
              {value}
            </span>
          )}
        </div>
      </div>
    );
  } else {
    return (
      <div className={alignClass}>
        <span className="text-xs italic" style={{ color: UNIFIED_COLORS.accentText }}>-</span>
      </div>
    );
  }
};

const UnifiedAuthorsCell = ({ authors, isMissing, align = 'left' }) => {
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  if (isMissing) {
    return (
      <div className={alignClass}>
        <span className="bg-red-500/20 text-red-200 px-2 py-1">MISSING</span>
      </div>
    );
  }
  
  if (!authors || authors.length === 0) {
    return (
      <div className={alignClass}>
        <span className="text-[10px]" style={{ color: UNIFIED_COLORS.accentText }}>No authors listed</span>
      </div>
    );
  }
  
  return (
    <div className={alignClass}>
      <span className="text-[10px]" style={{ color: UNIFIED_COLORS.secondaryText }}>
        {authors.join(", ")}
      </span>
    </div>
  );
};

const UnifiedVenueCell = ({ venue, isMissing, align = 'center' }) => {
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  if (isMissing || !venue) {
    return (
      <div className={alignClass}>
        <span className="bg-red-500/20 text-red-200 px-2 py-1">MISSING</span>
      </div>
    );
  }
  
  return (
    <div className={alignClass}>
      <div className="flex flex-col gap-1">
        <span 
          className={isMissing ? "bg-red-500/20 text-red-200 px-2 py-1 rounded" : ""}
          style={{ color: isMissing ? undefined : UNIFIED_COLORS.primaryText }}
        >
          {venue.acronym || "MISSING"}
        </span>
        {venue.type && (
          <span className="text-[10px] italic" style={{ color: UNIFIED_COLORS.secondaryText }}>
            {venue.type}
          </span>
        )}
      </div>
    </div>
  );
};

const normalizeApplicationPurpose = (value) => {
  if (typeof value === 'string') {
    const normalized = value.trim();
    return {
      category: '',
      objective: normalized,
      legacy: normalized,
    };
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {
      category: '',
      objective: '',
      legacy: '',
    };
  }

  return {
    category: typeof value.category === 'string' ? value.category.trim() : '',
    objective: typeof value.objective === 'string' ? value.objective.trim() : '',
    legacy: typeof value.legacy === 'string' ? value.legacy.trim() : '',
  };
};

const ApplicationPurposeCell = ({ value, isMissing, align = 'left' }) => {
  const alignClass = align === 'center' ? 'flex justify-center' : '';

  if (isMissing) {
    return (
      <div className={alignClass}>
        <span className="bg-red-500/20 text-red-200 px-2 py-1 rounded">MISSING</span>
      </div>
    );
  }

  const { category, objective, legacy } = normalizeApplicationPurpose(value);
  const primaryText = objective || legacy;
  const showLegacy = Boolean(legacy) && legacy !== primaryText;

  if (!category && !primaryText) {
    return (
      <div className={alignClass}>
        <span className="text-xs italic" style={{ color: UNIFIED_COLORS.accentText }}>-</span>
      </div>
    );
  }

  return (
    <div className={alignClass}>
      <div className="flex max-w-sm flex-col gap-1 break-words">
        {category && (
          <span
            className="inline-flex w-fit items-center justify-center rounded px-2 py-1 text-[10px] font-medium"
            style={getUnifiedBadgeColor(getAttributeColor('applicationPurpose'))}
          >
            {category}
          </span>
        )}
        {primaryText && (
          <span className="text-xs leading-snug" style={{ color: UNIFIED_COLORS.primaryText }}>
            {primaryText}
          </span>
        )}
        {showLegacy && (
          <span
            className="text-[10px] italic leading-snug"
            style={{ color: UNIFIED_COLORS.secondaryText }}
            title={`Legacy: ${legacy}`}
          >
            Legacy: {legacy}
          </span>
        )}
      </div>
    </div>
  );
};

// Legacy component for backward compatibility
const MissingFieldCell = ({ value, isMissing, align = 'left' }) => {
  return <UnifiedTextCell value={value} isMissing={isMissing} align={align} />;
};
const TaskCell = ({ value, isMissing, align = 'left' }) => {
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  if (isMissing) {
    return (
      <div className={alignClass}>
        <span className="bg-red-500/20 text-red-200 px-2 py-1 rounded">MISSING</span>
      </div>
    );
  }
  const iconClass = value ? "text-green-500 text-lg" : "text-red-500 text-lg";
  return (
    <div className={alignClass}>
      <Icon name={value ? 'done' : 'clear'} className={iconClass} />
      <span className="sr-only">{value ? 'Yes' : 'No'}</span>
    </div>
  );
};
const StepCell = ({ value, clusters, align = 'left', clusterColor = getAttributeColor('supportTasks') }) => {
  const hasContent = Boolean(value?.trim());
  const iconClass = hasContent ? "text-green-500 text-lg" : "text-red-500 text-lg";
  const clusterValues = normalizeClusterValues(clusters);
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  return (
    <div className={alignClass}>
      <div className="flex flex-col items-center gap-1">
        <Icon name={hasContent ? 'done' : 'clear'} className={iconClass} />
        <span className="sr-only">{hasContent ? 'Yes' : 'No'}</span>
        {clusterValues.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1 max-w-[180px]">
            {clusterValues.map((cluster, index) => (
              <span
                key={`${cluster}-${index}`}
                className="inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[9px] font-medium"
                style={{ backgroundColor: `${clusterColor}${UNIFIED_COLORS.badgeOpacity}`, color: clusterColor }}
                title={cluster}
              >
                {formatClusterLabel(cluster)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
const UnifiedMainMethodCell = ({ mainMethod, row, align = 'center' }) => {
  let { type, tech } = mainMethod || {};
  const baseColor = getAttributeColor('mainMethod');
  const badgeClass = 'inline-flex items-center justify-center px-2 py-1 text-[10px] font-medium';
  
  // Normalize type labels
  if (type?.toLowerCase() === 'unsup' || type?.toLowerCase() === 'unsupervised') {
    type = 'Unsupervised';
  } else if (type?.toLowerCase() === 'sup' || type?.toLowerCase() === 'supervised') {
    type = 'Supervised';
  }
  
  const isTypeMissing = isRequiredFieldMissing(row, "mainMethod.type");
  const isTechMissing = isRequiredFieldMissing(row, "mainMethod.technique");
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  if (!type && !tech) return "";
  
  const badgeStyle = {
    backgroundColor: baseColor + UNIFIED_COLORS.badgeOpacity,
    color: baseColor
  };
  
  return (
    <div className={alignClass}>
      <div className="flex flex-col items-center gap-1">
        {(type || isTypeMissing) && (
          <span className={badgeClass} style={badgeStyle}>
            {type || "MISSING"}
          </span>
        )}
        {(tech || isTechMissing) && (
          <span 
            className={tech ? "text-[10px] text-center" : "bg-red-500/20 text-red-200 px-2 py-1 text-[10px] text-center"}
            style={{ color: tech ? UNIFIED_COLORS.secondaryText : undefined }}
          >
            {tech || "MISSING"}
          </span>
        )}
      </div>
    </div>
  );
};

const UnifiedDomainCell = ({ domain, row, align = 'center' }) => {
  const domainValue = domain?.domain || "";
  const typeValue = domain?.type || "";
  const baseColor = getAttributeColor('domain');
  const badgeClass = 'inline-flex items-center justify-center rounded px-2 py-1 text-[10px] font-medium';
  
  if (!domainValue && !typeValue) return "";
  
  const isDomainMissing = isRequiredFieldMissing(row, "domain.domain");
  const alignClass = align === 'center' ? 'flex justify-center' : '';
  
  const badgeStyle = {
    backgroundColor: baseColor + UNIFIED_COLORS.badgeOpacity,
    color: baseColor
  };
  
  return (
    <div className={alignClass}>
      <div className="flex flex-col items-center gap-1">
        {(domainValue || isDomainMissing) && (
          <span className={badgeClass} style={badgeStyle}>
            {domainValue || "MISSING"}
          </span>
        )}
        {typeValue && (
          <span className="text-[10px] text-center" style={{ color: UNIFIED_COLORS.secondaryText }}>
            {typeValue}
          </span>
        )}
      </div>
    </div>
  );
};

const ValidationCell = ({ value, isMissing }) => {
  if (isMissing) {
    return <span className="bg-red-500/20 text-red-200 px-2 py-1 rounded">MISSING</span>;
  }
  
  if (!value || typeof value !== 'object') {
    return <span className="text-neutral-400">No validation data</span>;
  }
  
  const { goldStandard, metrics } = value;
  
  return (
    <div className="text-xs space-y-1">
      {goldStandard && (
        <div className="text-neutral-300">
          <span className="font-medium">GS:</span> {goldStandard}
        </div>
      )}
      {metrics && Array.isArray(metrics) && metrics.length > 0 && (
        <div className="text-neutral-400">
          <span className="font-medium">Metrics:</span> {metrics.join(', ')}
        </div>
      )}
    </div>
  );
};
const RowNumberCell = ({ index }) => {
  return (
    <span>{index + 1}</span>
  );
};

// Collapsible navigation component
const CollapsibleNavigation = () => {
  const [isOpen, setIsOpen] = useState(false);
  const menuButton = useRef(null);
  const close = () => {
    setIsOpen(false);
    menuButton.current?.focus();
  };

  return (
    <>
      <div className="fixed top-6 left-0 z-30">
        <button
          type="button"
          ref={menuButton}
          onClick={() => setIsOpen((current) => !current)}
          onKeyDown={(event) => { if (event.key === 'Escape' && isOpen) close(); }}
          className="relative bg-neutral-900 hover:bg-neutral-800 text-neutral-300 px-4 py-3 shadow-xl transition-all duration-300 hover:shadow-2xl hover:scale-105 group flex items-center justify-center"
          aria-expanded={isOpen}
          aria-controls="survey-navigation"
          title={isOpen ? "Hide navigation" : "Show navigation"}
        >
          {isOpen ? (
            <Icon name="close" className="text-xl transition-transform duration-300 group-hover:rotate-12 relative z-10" />
          ) : (
            <Icon name="menu" className="text-xl transition-transform duration-300 group-hover:rotate-12 relative z-10" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-transparent to-neutral-700/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
        </button>
      </div>
      {isOpen && (
        <div id="survey-navigation" className="fixed top-0 left-0 right-0 z-20 pl-12">
          <Navigation mobileOpen={isOpen} onClose={close} />
        </div>
      )}
    </>
  );
};

// Unified license badge color function
const getLicenseBadgeColor = (license) => {
  const baseColor = getAttributeColor('license');
  const normalized = license?.trim().toLowerCase();
  const isNone = !normalized || normalized === 'not specified' || normalized === 'ns';
  return getUnifiedBadgeColor(baseColor, isNone);
};

const collapsedOnPhone = new Set(['rowNumber', 'id', 'added', 'year', 'firstAuthor', 'authors']);
const surveyReturnStates = new Map();
const MAX_SAVED_SURVEY_ENTRIES = 16;


function getMissingFields(paper) {
  return REQUIRED_FIELD_PATHS.filter((field) => isRequiredFieldMissing(paper, field));
}

function PaperStatus({ paper }) {
  const missing = getMissingFields(paper).length;
  return missing > 0 && <span className="block text-xs text-warning">{missing} required {missing === 1 ? 'field' : 'fields'} missing</span>;
}

function SurveyTable({ data = [] }) {
  const [params, setParams] = useSearchParams();
  const { key: historyKey } = useLocation();
  const navigationType = useNavigationType();
  const searchRef = useRef(null);
  const surveyRef = useRef(null);
  const matrixRef = useRef(null);
  const [returnState] = useState(() => navigationType === 'POP' ? surveyReturnStates.get(historyKey) : undefined);
  const [limit, setLimit] = useState(returnState?.limit ?? 12);
  const { outgoing } = useMemo(() => buildCitationGraph(data), [data]);
  const years = useMemo(() => [...new Set(data.map((paper) => paper.year).filter(Number.isInteger))].sort((a, b) => b - a), [data]);
  const { paperId, query, year, task, view, sort } = readSurveyUrl(params, years, CORE_TASKS);
  const sorting = useMemo(() => {
    if (!sort) return [];
    const [id, order] = sort.split(':');
    return [{ id, desc: order === 'desc' }];
  }, [sort]);

  const filteredData = useMemo(() => data.filter((paper) =>
    (!paperId || paper.id === paperId)
    && (!year || String(paper.year) === year)
    && (!task || paper.coreTasks?.[task] === true)
    && matchesPaper(paper, query)
  ), [data, paperId, query, task, year]);

  const rememberCitationReturn = useCallback((event, id) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const openPapers = Array.from(surveyRef.current?.querySelectorAll('details[data-survey-paper][open]') ?? [],
      (item) => item.dataset.surveyPaper);
    surveyReturnStates.delete(historyKey);
    surveyReturnStates.set(historyKey, {
      id,
      limit,
      openPapers,
      top: window.scrollY,
      matrixLeft: matrixRef.current?.scrollLeft ?? 0,
      matrixTop: matrixRef.current?.scrollTop ?? 0,
    });
    if (surveyReturnStates.size > MAX_SAVED_SURVEY_ENTRIES) {
      surveyReturnStates.delete(surveyReturnStates.keys().next().value);
    }
  }, [historyKey, limit]);

  useLayoutEffect(() => {
    if (!returnState) return;
    const origin = Array.from(surveyRef.current?.querySelectorAll('[data-survey-citation-link]') ?? [])
      .find((link) => link.dataset.surveyCitationLink === returnState.id);
    if (matrixRef.current) {
      matrixRef.current.scrollLeft = returnState.matrixLeft;
      matrixRef.current.scrollTop = returnState.matrixTop;
    }
    window.scrollTo({ top: returnState.top, behavior: 'instant' });
    origin?.focus({ preventScroll: true });
  }, [returnState]);

  function writeViewState(values) {
    // The address bar already reflects updates that React has yet to render.
    const current = new URLSearchParams(window.location.search);
    setParams(updateSurveyUrl(current, values), { replace: true, preventScrollReset: true });
  }

  function changeFilter(key, value) {
    setLimit(12);
    writeViewState({ [key]: value });
  }

  function clearFilters() {
    searchRef.current?.focus();
    setLimit(12);
    writeViewState({ q: null, year: null, task: null, paper: null });
  }

  function changeSorting(update) {
    const next = typeof update === 'function' ? update(sorting) : update;
    const first = next[0];
    changeFilter('sort', first ? `${first.id}:${first.desc ? 'desc' : 'asc'}` : '');
  }

  // Extract color mapping and taxonomy from schema _uiMeta
  const headerColors = useMemo(() => {
    const meta = schema._uiMeta || {};
    const colors = {};
    for (const key in meta) {
      if (meta[key].color) colors[key] = meta[key].color;
    }
    return colors;
  }, []);
  const headerTaxonomy = useMemo(() => {
    const meta = schema._uiMeta || {};
    const taxonomy = {};
    for (const key in meta) {
      if (meta[key].taxonomy) taxonomy[key] = meta[key].taxonomy;
    }
    return taxonomy;
  }, []);

  const rootTaxonomyHeaders = useMemo(() => {
    const uiMeta = schema._uiMeta || {};
    const uiGroups = schema._uiGroups || {};
    const groupedKeys = new Set(Object.values(uiGroups).flat());

    const rootOrder = [
      ...Object.keys(uiMeta).filter((key) => !groupedKeys.has(key)),
      ...Object.keys(uiGroups),
    ];

    const headers = {};
    rootOrder.forEach((key, index) => {
      if (uiGroups[key]) {
        headers[key] = `${index + 1} ${TAXONOMY_GROUP_LABELS[key] || key}`;
        return;
      }
      headers[key] = `${index + 1} ${getSchemaLabel(key, key)}`;
    });

    return headers;
  }, []);

  const getSectionHeaderColor = useCallback((sectionKey) => {
    return TAXONOMY_HEADER_COLORS[sectionKey] || headerColors[sectionKey] || UNIFIED_COLORS.primaryText;
  }, [headerColors]);

  const getRootHeaderText = useCallback((rootKey, fallback) => {
    return rootTaxonomyHeaders[rootKey] || fallback;
  }, [rootTaxonomyHeaders]);

  const getGroupHeaderColor = useCallback((groupKey) => {
    return getSectionHeaderColor(groupKey);
  }, [getSectionHeaderColor]);

  const getTaxonomyHeaderText = useCallback((sectionKey, schemaPath, fallbackLabel) => {
    const label = getSchemaLabel(schemaPath, fallbackLabel);
    const taxonomyId = headerTaxonomy[sectionKey];
    return taxonomyId ? `${taxonomyId} - ${label}` : label;
  }, [headerTaxonomy]);

  const getCountBadgeStyle = useCallback((sectionKey) => {
    const color = getSectionHeaderColor(sectionKey);
    return {
      backgroundColor: `${color}${UNIFIED_COLORS.badgeOpacity}`,
      color,
    };
  }, [getSectionHeaderColor]);

  // Column definitions
  const columns = useMemo(() => [
    columnHelper.display({
      id: "rowNumber",
      header: "#",
      cell: (info) => <RowNumberCell index={info.row.index} />, // Always first
      enableSorting: false,
      meta: { align: 'center' }
    }),
    columnHelper.accessor("id", {
      header: () => <span>{getSchemaLabel('id', 'ID')}</span>,
      cell: (info) => (
        <span 
          className="text-[10px] font-mono" 
          style={{ color: UNIFIED_COLORS.primaryText }}
        >
          {info.getValue()}
        </span>
      ),
      enableSorting: false,
      meta: { align: 'center' }
    }),
    columnHelper.accessor("added", {
      header: () => <span>{getSchemaLabel('added', 'Added')}</span>,
      cell: (info) => <UnifiedDateCell value={info.getValue()} isMissing={false} align="center" />,
      enableSorting: true,
      meta: { align: 'center' }
    }),
    columnHelper.accessor("year", {
      header: () => <span>{getSchemaLabel('year', 'Year')}</span>,
      cell: (info) => info.getValue(),
      enableSorting: true,
      meta: { align: 'center' }
    }),
    columnHelper.accessor("firstAuthor", {
      header: () => <span>{getSchemaLabel('firstAuthor', 'First Author')}</span>,
      cell: (info) => <UnifiedTextCell value={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'firstAuthor')} align="center" />,
      enableSorting: false,
      meta: { align: 'center' }
    }),
    columnHelper.accessor("authors", {
      header: () => <span>{getSchemaLabel('authors', 'Authors')}</span>,
      cell: (info) => <UnifiedAuthorsCell authors={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'authors')} align="left" />,
      enableSorting: false,
    }),
    columnHelper.accessor("title", {
      header: () => <span>{getSchemaLabel('title', 'Title')}</span>,
      cell: (info) => {
        const titleText = info.getValue();
        const isMissing = isRequiredFieldMissing(info.row.original, 'title');
        return (
          <div className="flex items-center gap-2">
            <div className="space-y-1">
              <MissingFieldCell value={titleText} isMissing={isMissing} />
              <PaperStatus paper={info.row.original} />
              <Link
                className="link text-xs"
                data-survey-citation-link={info.row.original.id}
                to={`/citation-map?paper=${encodeURIComponent(info.row.original.id)}`}
                onClick={(event) => rememberCitationReturn(event, info.row.original.id)}
              >
                Citations
              </Link>
            </div>
          </div>
        );
      },
      enableSorting: false,
    }),
    columnHelper.accessor(row => row.venue, {
      id: "venue",
      header: () => <span>{getSchemaLabel('venue', 'Conference/Journal')}</span>,
      cell: (info) => <UnifiedVenueCell venue={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'venue.acronym')} align="center" />,
      enableSorting: false,
      meta: { align: 'center' }
    }),
    columnHelper.accessor("nameOfApproach", {
      header: () => <span>{getSchemaLabel('nameOfApproach', 'Name of Approach')}</span>,
      cell: (info) => info.getValue(),
      enableSorting: false,
    }),
    columnHelper.accessor(row => getTechniqueTags(row), {
      id: "techniqueTags",
      header: () => <span>{getSchemaLabel('mainMethod.technique', 'Technique Tags')}</span>,
      cell: (info) => {
        const tags = info.getValue();
        if (!tags || tags.length === 0) {
          const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
          return (
            <div className={alignClass}>
              <span className="text-neutral-500 text-[10px]">-</span>
            </div>
          );
        }
        const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
        
        return (
          <div className={alignClass}>
            <div className="flex flex-wrap justify-center gap-1">
              {tags.map((tag, index) => (
                <span key={index} className="inline-flex items-center justify-center px-2 py-1 text-[10px] font-medium text-center" style={{ backgroundColor: 'rgba(100, 116, 139, 0.12)', color: 'rgb(229, 231, 235)' }}>
                  {tag}
                </span>
              ))}
            </div>
          </div>
        );
      },
      enableSorting: false,
      meta: { align: 'center' }
    }),
    // Core Tasks group
    {
      id: "coreTasks",
      header: () => (
        <span style={{ color: getSectionHeaderColor('coreTasks') }}>
          {getRootHeaderText('coreTasks', getTaxonomyHeaderText('coreTasks', 'coreTasks', 'Core Tasks'))}
        </span>
      ),
      columns: [
        columnHelper.accessor(row => row.coreTasks?.cta, {
          id: "cta",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'coreTasks.cta');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('coreTasks') }}>
                  {getSchemaLabel('coreTasks.cta', 'CTA')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('coreTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => <TaskCell value={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'coreTasks.cta')} align={info.column.columnDef.meta?.align} />,
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.coreTasks?.cpa, {
          id: "cpa",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'coreTasks.cpa');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('coreTasks') }}>
                  {getSchemaLabel('coreTasks.cpa', 'CPA')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('coreTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => <TaskCell value={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'coreTasks.cpa')} align={info.column.columnDef.meta?.align} />,
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.coreTasks?.cea, {
          id: "cea",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'coreTasks.cea');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('coreTasks') }}>
                  {getSchemaLabel('coreTasks.cea', 'CEA')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('coreTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => <TaskCell value={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'coreTasks.cea')} align={info.column.columnDef.meta?.align} />,
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.coreTasks?.cnea, {
          id: "cnea",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'coreTasks.cnea');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('coreTasks') }}>
                  {getSchemaLabel('coreTasks.cnea', 'CNEA')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('coreTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => <TaskCell value={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'coreTasks.cnea')} align={info.column.columnDef.meta?.align} />,
          enableSorting: false,
          meta: { align: 'center' }
        }),
      ],
    },
    // Support Tasks group
    {
      id: "supportTasks",
      header: () => (
        <span style={{ color: getSectionHeaderColor('supportTasks') }}>
          {getRootHeaderText('supportTasks', getTaxonomyHeaderText('supportTasks', 'supportTasks', 'Support Tasks'))}
        </span>
      ),
      columns: [
        columnHelper.accessor(row => row.supportTasks?.dataPreparation?.description || "", {
          id: "dataPreparation",
          header: () => {
            const dataPrepCount = countDataPreparationApproaches(filteredData);
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.dataPreparation', 'Data Preparation')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {dataPrepCount}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.dataPreparation?.cluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.supportTasks?.columnClassification || "", {
          id: "columnClassification",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'columnClassification');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.columnClassification', 'Column Classification')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.columnClassificationCluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.supportTasks?.subjectDetection || "", {
          id: "subjectDetection",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'subjectDetection');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.subjectDetection', 'Subject Detection')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.subjectDetectionCluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.supportTasks?.datatypeAnnotation || "", {
          id: "datatypeAnnotation",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'datatypeAnnotation');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.datatypeAnnotation', 'Datatype Annotation')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.datatypeAnnotationCluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(getEntityLinkingDescription, {
          id: "entityLinking",
          header: () => {
            const count = filteredData.filter(getEntityLinkingDescription).length;
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.entityLinking', 'Entity Linking')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.entityLinkingClusters}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.supportTasks?.typeAnnotation || "", {
          id: "typeAnnotation",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'typeAnnotation');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.typeAnnotation', 'Type Annotation')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.typeAnnotationCluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.supportTasks?.predicateAnnotation || "", {
          id: "predicateAnnotation",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'predicateAnnotation');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.predicateAnnotation', 'Predicate Annotation')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.predicateAnnotationCluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.supportTasks?.nilAnnotation || "", {
          id: "nilAnnotation",
          header: () => {
            const count = countSupportTaskApproaches(filteredData, 'nilAnnotation');
            return (
              <div className="flex items-center gap-2">
                <span style={{ color: getSectionHeaderColor('supportTasks') }}>
                  {getSchemaLabel('supportTasks.nilAnnotation', 'Nil Annotation')}
                </span>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-medium" style={getCountBadgeStyle('supportTasks')}>
                  {count}
                </span>
              </div>
            );
          },
          cell: (info) => (
            <StepCell
              value={info.getValue()}
              clusters={info.row.original.supportTasks?.nilAnnotationCluster}
              align={info.column.columnDef.meta?.align}
              clusterColor={getSectionHeaderColor('supportTasks')}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
      ],
    },
    columnHelper.accessor(row => getApplicationPurposeText(row), {
      id: "applicationPurpose",
      header: () => (
        <span style={{ color: getSectionHeaderColor('applicationPurpose') }}>
          {getRootHeaderText('applicationPurpose', '3 Application/Purpose')}
        </span>
      ),
      cell: (info) => (
        <ApplicationPurposeCell
          value={info.getValue()}
          isMissing={isRequiredFieldMissing(info.row.original, 'applicationPurpose')}
        />
      ),
      enableSorting: false,
    }),
    {
      id: "systemLevel",
      header: () => (
        <span style={{ color: getGroupHeaderColor('systemLevel') }}>
          {getRootHeaderText('systemLevel', '4 System level')}
        </span>
      ),
      columns: [
        columnHelper.accessor(row => {
          const type = row.mainMethod?.type || "";
          const tech = getMainMethodTechniqueText(row);
          return { type, tech };
        }, {
          id: "mainMethod",
          header: () => (
            <span style={{ color: getSectionHeaderColor('mainMethod') }}>
              {getSchemaLabel('mainMethod', 'Methodological')}
            </span>
          ),
          cell: (info) => <UnifiedMainMethodCell mainMethod={info.getValue()} row={info.row.original} align="center" />,
          enableSorting: false,
          meta: { align: 'center' }
        }),
        // Type (Revision) column - before Domain
        columnHelper.accessor(row => row.revision?.type || "", {
          id: "revision",
          header: () => (
            <span style={{ color: getSectionHeaderColor('revision') }}>
              {getSchemaLabel('revision', 'Automation')}
            </span>
          ),
          cell: (info) => {
            const value = info.getValue();
            const isMissing = isRequiredFieldMissing(info.row.original, 'revision.type');
            const description = info.row.original.revision?.description;
            const badgeStyle = getUserRevisionBadgeColor(value);
            const badgeClass = 'inline-flex items-center justify-center rounded px-2 py-1 text-[10px] font-medium';
            const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
            
            if (isMissing) {
              return (
                <div className={alignClass}>
                  <span className="bg-red-500/20 text-red-200 px-2 py-1 rounded">MISSING</span>
                </div>
              );
            }
            if (description && description.trim() !== "") {
              return (
                <div className={alignClass}>
                  <div className="relative group inline-flex items-center">
                    <span className={badgeClass} style={badgeStyle}>
                      {value}
                      <Icon name="info_outline" className="ml-1 align-middle leading-none text-[16px]" />
                    </span>
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-neutral-800 shadow-lg text-xs text-neutral-300 whitespace-pre-line opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-50 pointer-events-none min-w-[120px] max-w-xs">
                      {description}
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-800"></div>
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <div className={alignClass}>
                <span className={badgeClass} style={badgeStyle}>{value}</span>
              </div>
            );
          },
          enableSorting: false,
          meta: { align: 'center' }
        }),
        // Domain column - after Type
        columnHelper.accessor(row => row.domain, {
          id: "domain",
          header: () => (
            <span style={{ color: getSectionHeaderColor('domain') }}>
              {getSchemaLabel('domain', 'Domain')}
            </span>
          ),
          cell: (info) => <UnifiedDomainCell domain={info.getValue()} row={info.row.original} align="center" />,
          enableSorting: false,
          meta: { align: 'center' }
        }),
      ],
    },
    {
      id: "implementation",
      header: () => (
        <span style={{ color: getGroupHeaderColor('resourcheImplementation') }}>
          {getRootHeaderText('resourcheImplementation', '5 Implementation')}
        </span>
      ),
      columns: [
        columnHelper.accessor(row => row.codeAvailability || "", {
          id: "codeAvailability",
          header: () => (
            <span style={{ color: getSectionHeaderColor('codeAvailability') }}>
              {getSchemaLabel('codeAvailability', 'Code Availability')}
            </span>
          ),
          cell: (info) => {
            const value = info.getValue();
            const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
            const headerColor = getSectionHeaderColor('codeAvailability');
            const emptyBadgeStyle = getUnifiedBadgeColor(headerColor, true);
            
            if (!value || value.trim() === "") {
              return (
                <div className={alignClass}>
                  <span
                    className="inline-flex items-center justify-center rounded px-2 py-1 text-[10px] font-medium"
                    style={emptyBadgeStyle}
                  >
                    No
                  </span>
                </div>
              );
            }
            return (
              <div className={alignClass}>
                <span className="inline-flex items-center justify-center px-2 py-1 text-[10px] font-medium" style={{ backgroundColor: headerColor + '20', color: headerColor }}>
                  <a href={value} target="_blank" rel="noopener noreferrer"
                     className="flex items-center justify-center h-full w-full"
                     title="Open code link">
                    <Icon name="launch" className="align-middle leading-none text-[16px]" style={{ color: headerColor }} />
                  </a>
                </span>
              </div>
            );
          },
          enableSorting: false,
          meta: { align: 'center' },
        }),
        columnHelper.accessor(row => row.license || "", {
          id: "license",
          header: () => (
            <span style={{ color: getSectionHeaderColor('license') }}>
              {getSchemaLabel('license', 'License')}
            </span>
          ),
          cell: (info) => {
            const value = info.getValue();
            const badgeStyle = getLicenseBadgeColor(value);
            const badgeClass = 'inline-flex items-center justify-center rounded px-2 py-1 text-[10px] font-medium';
            const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
            
            return (
              <div className={alignClass}>
                <span className={badgeClass} style={badgeStyle}>{value || 'Not specified'}</span>
              </div>
            );
          },
          enableSorting: false,
          meta: { align: 'center' }
        }),
        columnHelper.accessor(row => row.userInterfaceTool, {
          id: "userInterfaceTool",
          header: () => (
            <span style={{ color: getSectionHeaderColor('userInterfaceTool') }}>
              {getSchemaLabel('userInterfaceTool', 'User Interface/Tool')}
            </span>
          ),
          cell: (info) => (
            <MissingFieldCell
              value={info.getValue()}
              isMissing={isRequiredFieldMissing(info.row.original, 'userInterfaceTool')}
            />
          ),
          enableSorting: false,
        }),
      ],
    },
    {
      id: "dataInterface",
      header: () => (
        <span style={{ color: getGroupHeaderColor('dataInterface') }}>
          {getRootHeaderText('dataInterface', '6 Data interface')}
        </span>
      ),
      columns: [
        // Inputs group
        {
          id: "inputs",
          header: () => (
            <span style={{ color: getSectionHeaderColor('inputs') }}>
              {getSchemaLabel('inputs', 'Inputs')}
            </span>
          ),
          columns: [
            {
              id: "inputsTableGroup",
              header: () => (
                <span style={{ color: getSectionHeaderColor('inputs') }}>
                  {getTaxonomyChildLabel('inputs', 'table', 'Table')}
                </span>
              ),
              columns: [
                columnHelper.accessor(row => row.inputs?.typeOfTable || "", {
                  id: "typeOfTable",
                  header: () => (
                    <span style={{ color: getSectionHeaderColor('inputs') }}>
                      {getSchemaLabel('inputs.typeOfTable', 'Type of Table')}
                    </span>
                  ),
                  cell: (info) => (
                    <MissingFieldCell
                      value={info.getValue()}
                      isMissing={isRequiredFieldMissing(info.row.original, 'inputs.typeOfTable')}
                      align={info.column.columnDef.meta?.align}
                    />
                  ),
                  enableSorting: false,
                  meta: { align: 'center' }
                }),
                columnHelper.accessor(row => row.inputs?.tableSources || [], {
                  id: "tableSources",
                  header: () => (
                    <span style={{ color: getSectionHeaderColor('inputs') }}>
                      {getSchemaLabel('inputs.tableSources', 'Table Sources')}
                    </span>
                  ),
                  cell: (info) => {
                    const sources = info.getValue();
                    const headerColor = getSectionHeaderColor('inputs');
                    if (!sources || sources.length === 0) {
                      const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
                      return (
                        <div className={alignClass}>
                          <span className="text-neutral-500 text-[10px]">-</span>
                        </div>
                      );
                    }
                    const alignClass = info.column.columnDef.meta?.align === 'center' ? 'flex justify-center' : '';
                    
                    return (
                      <div className={alignClass}>
                        <div className="flex flex-wrap justify-center gap-1">
                          {sources.map((source, index) => (
                            <span key={index} className="inline-flex items-center justify-center rounded px-2 py-1 text-[10px] font-medium" style={{ backgroundColor: headerColor + '20', color: headerColor }}>
                              {source}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  },
                  enableSorting: false,
                  meta: { align: 'center' }
                }),
              ],
            },
            {
              id: "inputsKgGroup",
              header: () => (
                <span style={{ color: getSectionHeaderColor('inputs') }}>
                  {getTaxonomyChildLabel('inputs', 'kg', 'KG')}
                </span>
              ),
              columns: [
                columnHelper.accessor(row => row.kg?.tripleStore || "", {
                  id: "tripleStore",
                  header: () => (
                    <span style={{ color: getSectionHeaderColor('inputs') }}>
                      {getSchemaLabel('kg.tripleStore', 'Triple Store')}
                    </span>
                  ),
                  cell: (info) => (
                    <MissingFieldCell
                      value={info.getValue()}
                      isMissing={isRequiredFieldMissing(info.row.original, 'kg.tripleStore')}
                      align={info.column.columnDef.meta?.align}
                    />
                  ),
                  enableSorting: false,
                  meta: { align: 'center' }
                }),
                columnHelper.accessor(row => row.kg?.index || "", {
                  id: "kgIndex",
                  header: () => (
                    <span style={{ color: getSectionHeaderColor('inputs') }}>
                      {getSchemaLabel('kg.index', 'Index')}
                    </span>
                  ),
                  cell: (info) => info.getValue(),
                  enableSorting: false,
                }),
              ],
            },
          ],
        },
        columnHelper.accessor(row => row.output || "", {
          id: "output",
          header: () => (
            <span style={{ color: getSectionHeaderColor('output') }}>
              {getSchemaLabel('output', 'Output')}
            </span>
          ),
          cell: (info) => (
            <MissingFieldCell
              value={info.getValue()}
              isMissing={isRequiredFieldMissing(info.row.original, 'output')}
              align={info.column.columnDef.meta?.align}
            />
          ),
          enableSorting: false,
          meta: { align: 'center' }
        }),
      ],
    },
    columnHelper.accessor(row => row.validation || "", {
      id: "validation",
      header: () => <span>{getSchemaLabel('validation', 'Validation')}</span>,
      cell: (info) => <ValidationCell value={info.getValue()} isMissing={isRequiredFieldMissing(info.row.original, 'validation')} />,
      enableSorting: false,
    }),
    columnHelper.accessor(row => row.doi || row.publicationUrl, {
      id: "publication",
      header: () => <span>Publication</span>,
      cell: (info) => {
        const paper = info.row.original;
        const url = paper.doi && !paper.doi.startsWith('http')
          ? `https://doi.org/${paper.doi}` : info.getValue();
        if (!url) return <span aria-label="Unavailable">—</span>;
        const linkClass = "text-blue-400 hover:text-blue-300 underline text-[10px] break-all";
        return (
          <div className="flex flex-col gap-1">
            <a href={url} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {paper.doi ? paper.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '') : 'Publication record'}
            </a>
            {paper.relatedResource && (
              <a href={paper.relatedResource.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {paper.relatedResource.label}
              </a>
            )}
          </div>
        );
      },
      enableSorting: false,
    }),
    // Sort by bibliography size, and show the subset represented in Citation Map.
    columnHelper.accessor(row => getBibliographicReferences(row).length, {
      id: "referencesCount",
      header: () => <span>Bibliographic references</span>,
      cell: (info) => (
        <div className="text-center text-[10px] text-neutral-400 tabular-nums">
          <div>{info.getValue()} total</div>
          <div>{outgoing.get(info.row.original.id)?.length ?? 0} in catalogue</div>
        </div>
      ),
      enableSorting: true,
      meta: { align: 'center' }
    }),
  ], [filteredData, getCountBadgeStyle, getGroupHeaderColor, getRootHeaderText, getSectionHeaderColor, getTaxonomyHeaderText, outgoing, rememberCitationReturn]);

  const table = useReactTable({
    data: filteredData,
    columns,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    state: { sorting },
    onSortingChange: changeSorting,
    enableMultiSort: false,
  });
  const rows = table.getRowModel().rows;
  const activeFilters = Boolean(query || year || task || paperId);

  return (
    <main id="main-content" ref={surveyRef} className="relative w-full min-w-0 overflow-x-clip bg-neutral-900">
      <CollapsibleNavigation />
      <div className="px-4 pb-2 pt-6 md:px-6">
        <div className="pl-12">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Survey</h1>
          <p className="mt-2 text-base-content/75">Find a paper or compare approaches across the survey taxonomy.</p>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 border-b border-base-300 pb-4 lg:grid-cols-[2fr_1fr_1.5fr] lg:items-end" role="search" aria-label="Survey catalogue">
          <label className="col-span-2 grid min-w-0 gap-1 text-sm font-medium lg:col-span-1">
            Search papers
            <input ref={searchRef} className="input w-full" type="search" placeholder="Title, author, or approach" value={query} onChange={(event) => changeFilter('q', event.target.value)} />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Year
            <select className="select w-full" aria-label="Publication year" value={year} onChange={(event) => changeFilter('year', event.target.value)}>
              <option value="">All years</option>
              {years.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Core task
            <select className="select w-full" aria-label="Core task" value={task} onChange={(event) => changeFilter('task', event.target.value)}>
              <option value="">All tasks</option>
              {Object.entries(CORE_TASKS).map(([key, label]) => <option key={key} value={key}>{key.toUpperCase()} · {label}</option>)}
            </select>
          </label>
        </div>
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className="text-sm tabular-nums text-base-content/80">
              {rows.length} of {data.length} {data.length === 1 ? 'publication' : 'publications'}{paperId ? ' · linked paper' : ''}
            </p>
            {activeFilters && <button type="button" className="btn btn-ghost btn-sm min-h-10" onClick={clearFilters}>Clear filters</button>}
          </div>
          <ViewSwitch label="Survey view" value={view} onChange={(next) => writeViewState({ view: next })} mobileProminence="list" options={[[ 'list', 'Paper list' ], [ 'matrix', 'Comparison table' ]]} />
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="mx-4 border border-base-300 p-5">
          <h2 className="font-semibold">No matching papers</h2>
          <p className="mt-1 text-sm text-base-content/75">Try a different search or clear a filter.</p>
        </div>
      ) : view === 'list' ? (
        <section className="px-4 pb-6 md:px-6" aria-label="Paper list">
          <label className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            Sort papers
            <select
              className="select select-sm w-auto"
              aria-label="Sort papers"
              value={sort}
              onChange={(event) => changeFilter('sort', event.target.value)}
            >
              <option value="">Catalogue order</option>
              {Object.entries(SURVEY_SORT_COLUMNS).flatMap(([key, label]) => [
                <option key={`${key}:desc`} value={`${key}:desc`}>{label} · descending</option>,
                <option key={`${key}:asc`} value={`${key}:asc`}>{label} · ascending</option>,
              ])}
            </select>
          </label>
          <ul className="divide-y divide-base-300 border-y border-base-300">
            {rows.slice(0, limit).map((row) => {
              const paper = row.original;
              const cells = row.getVisibleCells().filter((cell) => !['title', 'rowNumber'].includes(cell.column.id));
              return (
                <li key={row.id}>
                  <details className="group" data-survey-paper={paper.id} open={paperId === paper.id || returnState?.openPapers.includes(paper.id) || undefined}>
                    <summary className="cursor-pointer py-4 pl-2 pr-2 leading-snug text-base-content">
                      <span className="font-semibold">{paper.title}</span>
                      <span className="mt-1 block pl-4 text-sm text-base-content/75">{paper.firstAuthor} · {paper.year}</span>
                      <span className="mt-1 block pl-4 text-xs text-base-content/75">
                        {Object.keys(CORE_TASKS).filter((key) => paper.coreTasks?.[key]).map((key) => key.toUpperCase()).join(' · ') || 'No core tasks listed'}
                      </span>
                      <span className="block pl-4"><PaperStatus paper={paper} /></span>
                    </summary>
                    <div className="pb-5 pl-6">
                      <Link
                        className="btn btn-sm"
                        data-survey-citation-link={paper.id}
                        to={`/citation-map?paper=${encodeURIComponent(paper.id)}`}
                        onClick={(event) => rememberCitationReturn(event, paper.id)}
                      >
                        View citation relationships
                      </Link>
                      <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                        {cells.map((cell) => {
                          const header = cell.column.columnDef.header;
                          return (
                            <div className="min-w-0 border-t border-base-300 pt-2" key={cell.id}>
                              <dt className="text-sm font-medium">{typeof header === 'function' ? header({ column: cell.column, table }) : header}</dt>
                              <dd className="mt-1 text-sm text-base-content/75 [overflow-wrap:anywhere]">
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          {rows.length > limit && <button type="button" className="btn mt-4" onClick={() => setLimit(limit + 12)}>Show more papers</button>}
        </section>
      ) : (
        <>
          <p id="matrix-help" className="mb-2 px-4 text-sm text-base-content/75">Counts reflect these results. Scroll to compare or open Paper list.</p>
          <div ref={matrixRef} className="relative max-h-[70vh] overflow-auto border-y border-base-300 focus-visible:outline-offset-0" role="region" aria-label="Scrollable comparison table" tabIndex={0} aria-describedby="matrix-help">
            <table className="w-full table-auto border-separate border-spacing-0 text-xs">
              <caption className="sr-only">Survey publications and their coded attributes</caption>
              <thead className="sticky top-0 z-20 bg-base-200">
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header) => {
                      const responsive = collapsedOnPhone.has(header.column.id) ? 'hidden md:table-cell' : '';
                      if (header.isPlaceholder) return <th aria-hidden="true" className={responsive} key={header.id} colSpan={header.colSpan} />;
                      const isLeaf = header.subHeaders.length === 0;
                      const isTitle = isLeaf && header.column.id === 'title';
                      const sortable = isLeaf && header.column.getCanSort();
                      const sort = header.column.getIsSorted();
                      return (
                        <th
                          key={header.id}
                          colSpan={header.colSpan}
                          scope={isLeaf ? 'col' : 'colgroup'}
                          aria-sort={sortable ? (sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none') : undefined}
                          className={`border-b border-base-300 px-3 py-2 text-center ${responsive} ${isTitle ? 'bg-base-200 sticky left-0 z-10' : ''}`}
                        >
                          {sortable ? (
                            <button type="button" className="btn btn-ghost btn-xs min-h-8" onClick={header.column.getToggleSortingHandler()}>
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <span aria-hidden="true">{sort === 'asc' ? '↑' : sort === 'desc' ? '↓' : '↕'}</span>
                            </button>
                          ) : flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-base-300">
                {rows.map((row, index) => (
                  <tr key={row.id} className={`relative group ${index % 2 ? 'bg-base-200' : 'bg-base-100'}`}>
                    {row.getVisibleCells().map((cell) => {
                      const content = flexRender(cell.column.columnDef.cell, cell.getContext());
                      if (cell.column.id === 'title') {
                        return (
                          <th scope="row" key={cell.id} className={`w-56 min-w-44 max-w-56 border-r border-b border-base-300/50 px-3 py-3 text-left font-normal sticky left-0 z-10 ${index % 2 ? 'bg-base-200' : 'bg-base-100'}`}>
                            {content}
                          </th>
                        );
                      }
                      return (
                        <td key={cell.id} className={`border-b border-base-300/35 px-4 py-2 ${collapsedOnPhone.has(cell.column.id) ? 'hidden md:table-cell' : ''} ${cell.column.columnDef.meta?.align === 'center' ? 'text-center' : 'text-left'}`}>
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}

export default SurveyTable;
