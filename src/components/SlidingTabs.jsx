import React, { useLayoutEffect, useRef, useState } from 'react';

// Tab strip with a pill indicator that slides to the active tab.
export default function SlidingTabs({ tabs, activeId, onChange, className = '', tabClassName = '' }) {
  const containerRef = useRef(null);
  const tabRefs = useRef({});
  const [pill, setPill] = useState(null);
  const labelsKey = tabs.map((t) => t.label).join('|');

  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[activeId];
      if (el) setPill({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    };
    measure();
    tabRefs.current[activeId]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [activeId, labelsKey]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {pill && (
        <span
          aria-hidden
          className="absolute rounded-pill-sm bg-primary shadow-level-1 transition-[left,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
          style={pill}
        />
      )}
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => (tabRefs.current[tab.id] = el)}
            onClick={() => onChange(tab.id)}
            className={`relative z-10 rounded-pill-sm whitespace-nowrap shrink-0 font-medium transition-colors duration-300 ${
              active ? 'text-on-primary' : 'text-body hover:text-ink'
            } ${tabClassName}`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
