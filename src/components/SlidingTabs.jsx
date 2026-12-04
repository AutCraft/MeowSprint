import React, { useLayoutEffect, useRef, useState } from 'react';

// Tab strip with a pill indicator that slides smoothly to the active tab.
// Supports optional `isAi: true` tabs with subtle gradient text (idle) and animated AI pill (active).
export default function SlidingTabs({
  tabs,
  activeId,
  onChange,
  onAnimationComplete,
  className = '',
  tabClassName = '',
}) {
  const containerRef = useRef(null);
  const tabRefs = useRef({});
  const [pill, setPill] = useState(null);
  const labelsKey = tabs.map((t) => `${t.label}:${t.isAi ? 1 : 0}`).join('|');
  const activeTabObj = tabs.find((t) => t.id === activeId);
  const isActiveAi = Boolean(activeTabObj?.isAi);

  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[activeId];
      if (el) {
        setPill({
          left: el.offsetLeft,
          top: el.offsetTop,
          width: el.offsetWidth,
          height: el.offsetHeight,
        });
      }
    };
    measure();
    tabRefs.current[activeId]?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    });
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    const activeEl = tabRefs.current[activeId];
    if (activeEl) ro.observe(activeEl);
    return () => ro.disconnect();
  }, [activeId, labelsKey, className, tabClassName]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {pill && (
        <span
          aria-hidden
          onTransitionEnd={(e) => {
            // Trigger when horizontal slide finishes
            if (e.propertyName === 'left' || e.propertyName === 'width') {
              onAnimationComplete?.(activeId);
            }
          }}
          className={`absolute rounded-pill-sm transition-[left,width,background,box-shadow] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
            isActiveAi ? 'ai-tab-pill-active' : 'bg-primary shadow-level-1'
          }`}
          style={pill}
        />
      )}
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const isAi = Boolean(tab.isAi);

        if (isAi) {
          return (
            <button
              key={tab.id}
              ref={(el) => (tabRefs.current[tab.id] = el)}
              onClick={() => onChange(tab.id)}
              className={`relative z-10 rounded-pill-sm whitespace-nowrap shrink-0 font-medium transition-colors duration-250 ${
                active ? 'text-white' : ''
              } ${tabClassName}`}
            >
              <span className={active ? 'text-white' : 'ai-tab-label-gradient'}>
                {tab.label}
              </span>
            </button>
          );
        }

        return (
          <button
            key={tab.id}
            ref={(el) => (tabRefs.current[tab.id] = el)}
            onClick={() => onChange(tab.id)}
            className={`relative z-10 rounded-pill-sm whitespace-nowrap shrink-0 font-medium transition-colors duration-250 ${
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
