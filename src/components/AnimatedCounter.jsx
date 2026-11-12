import React, { useState, useEffect, useRef } from 'react';

/**
 * Animated number counter that rolls smoothly from 0 (or previous value)
 * to target value using requestAnimationFrame and cubic ease-out.
 */
export default function AnimatedCounter({
  value = 0,
  duration = 600,
  decimals,
  prefix = '',
  suffix = '',
  className = '',
}) {
  const target = Number(value) || 0;
  const [current, setCurrent] = useState(0);
  const prevTargetRef = useRef(0);
  const frameRef = useRef(null);

  useEffect(() => {
    const startVal = prevTargetRef.current;
    const diff = target - startVal;
    if (diff === 0) {
      setCurrent(target);
      return;
    }

    const startTime =
      typeof performance !== 'undefined' && performance.now
        ? performance.now()
        : Date.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Ease out cubic: 1 - pow(1 - progress, 3)
      const easeProgress = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + diff * easeProgress;

      setCurrent(nextVal);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        setCurrent(target);
        prevTargetRef.current = target;
      }
    };

    frameRef.current = requestAnimationFrame(step);

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [target, duration]);

  const numDecimals =
    decimals !== undefined ? decimals : Number.isInteger(target) ? 0 : 1;
  const displayStr =
    numDecimals > 0
      ? current.toFixed(numDecimals)
      : Math.round(current).toLocaleString();

  return (
    <span className={`inline-block tabular-nums transition-transform ${className}`}>
      {prefix}
      {displayStr}
      {suffix}
    </span>
  );
}
