import React, { useEffect, useMemo, useRef, useState } from 'react';
import Snowfall from 'react-snowfall';

/**
 * Returns the active seasonal effect based on the current month:
 * - May–Sep (4..8): 'rain' (ฤดูฝน)
 * - Oct–Nov (9..10): 'autumn' (ฤดูใบไม้ร่วง)
 * - Dec–Feb (11, 0, 1): 'winter' (ฤดูหนาว)
 * - Mar–Apr (2..3): null (ฤดูร้อน - ไม่แสดงเอฟเฟกต์)
 */
export function getCurrentSeason(date = new Date()) {
  const m = date.getMonth();
  if (m >= 4 && m <= 8) return 'rain';
  if (m === 9 || m === 10) return 'autumn';
  if (m === 11 || m === 0 || m === 1) return 'winter';
  return null;
}

function svgToImage(svg) {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.src = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  return img;
}

const ACTIVE_MS = 5500;
const FADE_MS = 1500;

export default function SeasonalEffect({ ready = false, triggerKey = 0 }) {
  const hasPlayedRef = useRef(false);
  const [activeSeason, setActiveSeason] = useState(null);
  const [fadingOut, setFadingOut] = useState(false);

  const playSeasonEffect = () => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const season = getCurrentSeason();
    if (!season) return;
    setFadingOut(false);
    setActiveSeason(season);
  };

  useEffect(() => {
    if (!ready || hasPlayedRef.current) return;
    hasPlayedRef.current = true;
    const startTimer = setTimeout(() => {
      playSeasonEffect();
    }, 350);

    return () => clearTimeout(startTimer);
  }, [ready]);

  useEffect(() => {
    if (triggerKey <= 0) return;
    hasPlayedRef.current = true;
    playSeasonEffect();
  }, [triggerKey]);

  useEffect(() => {
    if (!activeSeason) return;

    setFadingOut(false);
    const fadeTimer = setTimeout(() => {
      setFadingOut(true);
    }, ACTIVE_MS);

    const stopTimer = setTimeout(() => {
      setActiveSeason(null);
      setFadingOut(false);
    }, ACTIVE_MS + FADE_MS);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(stopTimer);
    };
  }, [activeSeason, triggerKey]);

  const seasonImages = useMemo(() => {
    if (activeSeason === 'autumn') {
      const colors = ['#F79657', '#EA580C', '#D97706', '#E07A5F', '#F2CC8F'];
      return colors
        .map((fill) =>
          svgToImage(
            `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="${fill}" d="M12 2C7 6 4 11 5 16c1 3 4 5 7 6 3-1 6-3 7-6 1-5-2-10-7-14z"/></svg>`
          )
        )
        .filter(Boolean);
    }
    if (activeSeason === 'rain') {
      return [
        svgToImage(
          `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="28" viewBox="0 0 12 28"><line x1="8" y1="2" x2="3" y2="26" stroke="#60A5FA" stroke-width="2" stroke-linecap="round" opacity="0.8"/></svg>`
        ),
        svgToImage(
          `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="28" viewBox="0 0 12 28"><line x1="8" y1="2" x2="3" y2="26" stroke="#3B82F6" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/></svg>`
        ),
      ].filter(Boolean);
    }
    return undefined;
  }, [activeSeason]);

  if (!activeSeason) return null;

  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');

  const snowfallProps =
    activeSeason === 'rain'
      ? {
          snowflakeCount: 90,
          images: seasonImages,
          radius: [12, 20],
          speed: [8, 13],
          wind: [-2.5, -1.5],
          rotationSpeed: [0, 0],
          opacity: [0.45, 0.85],
        }
      : activeSeason === 'autumn'
      ? {
          snowflakeCount: 36,
          images: seasonImages,
          radius: [10, 20],
          speed: [1.0, 2.4],
          wind: [-0.8, 1.4],
          rotationSpeed: [-1.5, 1.5],
          enable3DRotation: true,
          opacity: [0.7, 0.95],
        }
      : {
          snowflakeCount: 70,
          color: isDark ? '#F1F5F9' : '#CBD5E1',
          radius: [1.5, 4.5],
          speed: [0.8, 2.2],
          wind: [-0.4, 1.2],
        };

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-40 pointer-events-none print:hidden transition-opacity duration-[1500ms] ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <Snowfall
        {...snowfallProps}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          pointerEvents: 'none',
          zIndex: 40,
        }}
      />
    </div>
  );
}
