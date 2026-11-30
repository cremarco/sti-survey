import { useLayoutEffect, useRef, useState } from 'react';
import Icon from '../../Icon';
import downloadSvg from '../../lib/downloadSvg';

const themes = {
  yellow: {
    surface: 'from-yellow-500/10 to-yellow-600/10',
    title: 'text-yellow-300',
    badge: 'bg-yellow-700/40 text-yellow-200',
    toggle: 'bg-yellow-600/30! text-yellow-100!',
    download: 'bg-yellow-600/30 hover:bg-yellow-600/50 text-yellow-300 hover:text-yellow-100',
  },
  sky: {
    surface: 'from-sky-500/10 to-sky-600/10',
    title: 'text-sky-300',
    badge: 'bg-sky-700/40 text-sky-200',
    toggle: 'bg-sky-600/30! text-sky-100!',
    download: 'bg-sky-600/30 hover:bg-sky-600/50 text-sky-300 hover:text-sky-100',
  },
  cyan: {
    surface: 'from-cyan-500/10 to-cyan-600/10',
    title: 'text-cyan-300',
    badge: 'bg-cyan-700/40 text-cyan-200',
    toggle: 'bg-cyan-600/30! text-cyan-100!',
    download: 'bg-cyan-600/30 hover:bg-cyan-600/50 text-cyan-300 hover:text-cyan-100',
  },
};

function FaceHeader({ face, theme, children }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-4 w-full">
      <h2 className={`${theme.title} font-semibold text-lg flex items-center gap-2`}>
        {face.title}
        {face.count !== undefined && (
          <span className={`ml-2 px-2 py-0.5 text-xs font-mono align-middle ${theme.badge}`}>{face.count}</span>
        )}
      </h2>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export default function ChartFlipCard({ accent, chartLabel, summary, chart, footer, className = 'mb-6' }) {
  const [showChart, setShowChart] = useState(false);
  const summaryToggle = useRef(null);
  const chartToggle = useRef(null);
  const plot = useRef(null);
  const restoreFocus = useRef(false);
  const theme = themes[accent];
  const toggleClass = `btn btn-sm min-h-10 shrink-0 ${theme.toggle}`;
  const surfaceClass = `bg-gradient-to-r ${theme.surface} p-4 h-[500px]`;

  useLayoutEffect(() => {
    if (restoreFocus.current) {
      restoreFocus.current = false;
      (showChart ? chartToggle : summaryToggle).current?.focus({ preventScroll: true });
    }
  }, [showChart]);

  function flip() {
    restoreFocus.current = true;
    setShowChart((current) => !current);
  }

  return (
    <>
      <div className={`grid grid-cols-1 gap-6 ${className}`}>
        <div className="relative perspective-1000 h-[500px]">
          <div
            data-chart-card
            className={`${surfaceClass} transition-transform duration-700 ease-in-out transform-style-preserve-3d`}
            style={{ transformStyle: 'preserve-3d', transform: showChart ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
          >
            <div inert={showChart} className="backface-hidden h-[500px]">
              <FaceHeader face={summary} theme={theme}>
                <button type="button" className={toggleClass} ref={summaryToggle} onClick={flip}>{chartLabel}</button>
              </FaceHeader>
              {summary.content}
            </div>

            <div
              inert={!showChart}
              className={`absolute inset-0 backface-hidden ${surfaceClass}`}
              style={{ transform: 'rotateY(180deg)', backfaceVisibility: 'hidden' }}
            >
              <div className="flex flex-col h-full w-full">
                <FaceHeader face={chart} theme={theme}>
                  <button type="button" className={toggleClass} ref={chartToggle} onClick={flip}>Summary</button>
                  <button
                    type="button"
                    className={`flex items-center justify-center w-11 h-11 shrink-0 transition-colors duration-200 ${theme.download}`}
                    onClick={() => downloadSvg(plot.current?.querySelector('svg:not([aria-hidden="true"])'), chart.filename)}
                    title="Download SVG"
                    aria-label="Download SVG"
                  >
                    <Icon name="download" className="text-lg" />
                  </button>
                </FaceHeader>
                <div className="contents" ref={plot}>
                  {showChart && chart.content}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {showChart && footer}
    </>
  );
}
