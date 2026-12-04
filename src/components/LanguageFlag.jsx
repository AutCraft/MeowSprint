import React, { useId } from 'react';

/**
 * Crisp circular SVG country flags for the 5 supported MeowSprint languages.
 * Rendered as pure SVG (no emoji font dependency) so circles look identical
 * across macOS, Windows, Linux, and mobile browsers.
 */
export default function LanguageFlag({ code = 'en', size = 18, className = '' }) {
  const c = String(code || 'en').toLowerCase().slice(0, 2);
  const uid = useId();
  const clipId = `flag-clip-${c}-${uid}`;

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 ring-1 ring-black/15 dark:ring-white/20 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className="block w-full h-full"
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {c === 'th' && (
            <>
              <rect x="0" y="0" width="24" height="4" fill="#A51931" />
              <rect x="0" y="4" width="24" height="4" fill="#FFFFFF" />
              <rect x="0" y="8" width="24" height="8" fill="#2D2A4A" />
              <rect x="0" y="16" width="24" height="4" fill="#FFFFFF" />
              <rect x="0" y="20" width="24" height="4" fill="#A51931" />
            </>
          )}

          {c === 'zh' && (
            <>
              <rect x="0" y="0" width="24" height="24" fill="#DE2910" />
              <polygon
                points="7.2,4.4 8.05,7.0 10.8,7.0 8.58,8.62 9.42,11.2 7.2,9.6 4.98,11.2 5.82,8.62 3.6,7.0 6.35,7.0"
                fill="#FFDE00"
              />
              <circle cx="13.2" cy="4.8" r="1.05" fill="#FFDE00" />
              <circle cx="15.3" cy="7.0" r="1.05" fill="#FFDE00" />
              <circle cx="15.3" cy="10.0" r="1.05" fill="#FFDE00" />
              <circle cx="13.2" cy="12.2" r="1.05" fill="#FFDE00" />
            </>
          )}

          {c === 'ja' && (
            <>
              <rect x="0" y="0" width="24" height="24" fill="#FFFFFF" />
              <circle cx="12" cy="12" r="5.6" fill="#BC002D" />
            </>
          )}

          {c === 'fr' && (
            <>
              <rect x="0" y="0" width="8" height="24" fill="#002395" />
              <rect x="8" y="0" width="8" height="24" fill="#FFFFFF" />
              <rect x="16" y="0" width="8" height="24" fill="#ED2939" />
            </>
          )}

          {c !== 'th' && c !== 'zh' && c !== 'ja' && c !== 'fr' && (
            /* English (UK Union Jack) */
            <>
              <rect x="0" y="0" width="24" height="24" fill="#012169" />
              <path
                d="M0 0 L24 24 M24 0 L0 24"
                stroke="#FFFFFF"
                strokeWidth="4.4"
              />
              <path
                d="M0 0 L24 24 M24 0 L0 24"
                stroke="#C8102E"
                strokeWidth="2.1"
              />
              <path
                d="M12 0 V24 M0 12 H24"
                stroke="#FFFFFF"
                strokeWidth="6.4"
              />
              <path
                d="M12 0 V24 M0 12 H24"
                stroke="#C8102E"
                strokeWidth="3.6"
              />
            </>
          )}
        </g>
      </svg>
    </span>
  );
}
