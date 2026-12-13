import React from 'react';

export function TitleLogoSVG({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 460 198"
      className={className}
      role="img"
      aria-label="Thief vs Police: The Midnight Heist"
    >
      <defs>
        <linearGradient id="goldWord" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff2a8" />
          <stop offset="45%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
        <linearGradient id="blueWord" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="45%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
        <filter id="logoShadow" x="-12%" y="-12%" width="124%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="4" floodColor="#070b18" floodOpacity="0.85" />
        </filter>
      </defs>

      <g filter="url(#logoShadow)">
        {/* Subtle burst rays behind emblem */}
        <path
          d="M230 92 L180 18 L224 44 L268 12 L254 58 L325 32 L276 80 L358 88 L280 112 L318 158 L244 128 L190 165 L198 118 L120 114 L182 86 L128 46 Z"
          fill="#fbbf24"
          opacity="0.18"
        />

        {/* Thief Beanie & Mask Emblem top-left */}
        <g transform="translate(22, 6) rotate(-10)">
          <ellipse cx="44" cy="36" rx="34" ry="26" fill="#18181b" stroke="#ffffff" strokeWidth="4" />
          <path d="M12 36 Q44 26 76 36" fill="none" stroke="#3f3f46" strokeWidth="4" />
          <rect x="17" y="34" width="54" height="17" rx="8" fill="#09090b" stroke="#ffffff" strokeWidth="2.5" />
          <ellipse cx="32" cy="42.5" rx="7" ry="4" fill="#ffffff" />
          <ellipse cx="56" cy="42.5" rx="7" ry="4" fill="#ffffff" />
        </g>

        {/* THIEF Display Wordmark */}
        <text
          x="228"
          y="80"
          textAnchor="middle"
          fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
          fontWeight="700"
          fontSize="74"
          fill="url(#goldWord)"
          stroke="#0f172a"
          strokeWidth="13"
          paintOrder="stroke fill"
          letterSpacing="1"
        >
          THIEF
        </text>
        <text
          x="228"
          y="80"
          textAnchor="middle"
          fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
          fontWeight="700"
          fontSize="74"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2"
          opacity="0.45"
          letterSpacing="1"
        >
          THIEF
        </text>

        {/* VS Shield Center */}
        <g transform="translate(188, 84)">
          <rect
            x="0"
            y="0"
            width="76"
            height="34"
            rx="10"
            fill="#1e293b"
            stroke="#fbbf24"
            strokeWidth="3.5"
          />
          <text
            x="38"
            y="24"
            textAnchor="middle"
            fontFamily="Fredoka, sans-serif"
            fontWeight="700"
            fontSize="22"
            fill="#ffffff"
          >
            VS
          </text>
        </g>

        {/* POLICE Display Wordmark */}
        <text
          x="212"
          y="168"
          textAnchor="middle"
          fontFamily="Fredoka, Plus Jakarta Sans, sans-serif"
          fontWeight="700"
          fontSize="72"
          fill="url(#blueWord)"
          stroke="#0f172a"
          strokeWidth="13"
          paintOrder="stroke fill"
          letterSpacing="1"
        >
          POLICE
        </text>

        {/* Police Shield Star Badge right */}
        <g transform="translate(362, 102) rotate(8)">
          <path
            d="M32 4 L60 14 L56 46 C54 62 32 72 32 72 C32 72 10 62 8 46 L4 14 Z"
            fill="#2563eb"
            stroke="#ffffff"
            strokeWidth="4.5"
          />
          <polygon
            points="32,17 36.5,28 48,29 39,36.5 42,48 32,42 22,48 25,36.5 16,29 27.5,28"
            fill="#fde047"
            stroke="#0f172a"
            strokeWidth="2"
          />
        </g>

        {/* Subtitle Ribbon */}
        <text
          x="224"
          y="192"
          textAnchor="middle"
          fontFamily="Plus Jakarta Sans, sans-serif"
          fontWeight="800"
          fontSize="15"
          fill="#fef3c7"
          stroke="#0b1020"
          strokeWidth="4.5"
          paintOrder="stroke fill"
          letterSpacing="3.5"
        >
          THE MIDNIGHT HEIST
        </text>
      </g>
    </svg>
  );
}

export function PoliceCapIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M5 13 L16 6 L27 13 L25 21 L7 21 Z"
        fill="#2563eb"
        stroke="#0f172a"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M6 20 Q16 25 26 20 L25 24 Q16 28 7 24 Z" fill="#0f172a" />
      <polygon points="16,10 17.8,13.5 21.5,14 18.8,16.5 19.5,20 16,18.2 12.5,20 13.2,16.5 10.5,14 14.2,13.5" fill="#fbbf24" />
    </svg>
  );
}

export function ThiefMaskIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="15" r="11" fill="#18181b" stroke="#0f172a" strokeWidth="2.2" />
      <path d="M6 15 Q16 11 26 15" fill="none" stroke="#52525b" strokeWidth="2" />
      <rect x="7" y="15" width="18" height="7" rx="3.5" fill="#09090b" stroke="#f8fafc" strokeWidth="1.4" />
      <ellipse cx="12.5" cy="18.5" rx="2.6" ry="1.6" fill="#ffffff" />
      <ellipse cx="19.5" cy="18.5" rx="2.6" ry="1.6" fill="#ffffff" />
    </svg>
  );
}

export function CashBundleIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <g transform="rotate(-14 16 16)">
        <rect x="4" y="11" width="24" height="13" rx="3" fill="#15803d" stroke="#0f172a" strokeWidth="2.2" />
        <rect x="4" y="8" width="24" height="12" rx="3" fill="#4ade80" stroke="#0f172a" strokeWidth="2.2" />
        <rect x="12.5" y="8" width="7" height="12" fill="#fef3c7" stroke="#0f172a" strokeWidth="1.8" />
        <circle cx="16" cy="14" r="2.2" fill="#166534" />
      </g>
    </svg>
  );
}

export function HandcuffsIcon({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="12" cy="24" r="8.5" fill="none" stroke="#0f172a" strokeWidth="6.5" />
      <circle cx="12" cy="24" r="8.5" fill="none" stroke="#f8fafc" strokeWidth="3.5" />
      <circle cx="28" cy="24" r="8.5" fill="none" stroke="#0f172a" strokeWidth="6.5" />
      <circle cx="28" cy="24" r="8.5" fill="none" stroke="#f8fafc" strokeWidth="3.5" />
      <path
        d="M15 16 L18 11 L22 11 L25 16"
        fill="none"
        stroke="#0f172a"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 16 L18 11 L22 11 L25 16"
        fill="none"
        stroke="#f8fafc"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SprintRunnerIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="20" cy="7.5" r="3" fill="currentColor" />
      <path
        d="M12 14 L17 12 L21 15 L25 14 M17 12 L15 19 L21 22 L19 27 M15 19 L10 23 L7 22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M5 13 H9 M4 17 H8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

export function FlashlightScanIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M16 14 L27 7 L27 25 L16 18 Z" fill="#fde047" opacity="0.55" />
      <rect x="4" y="12.5" width="12" height="7" rx="2" fill="currentColor" stroke="#0f172a" strokeWidth="1.8" />
      <path d="M15 11 L19 9.5 L19 22.5 L15 21 Z" fill="#fef08a" stroke="#0f172a" strokeWidth="1.6" />
    </svg>
  );
}

export function SneakIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M4 16 C8 10 24 10 28 16 C24 22 8 22 4 16 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="3.8" fill="currentColor" />
      <path d="M7 25 L25 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function DecoySoundIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="4" fill="currentColor" />
      <circle cx="16" cy="16" r="8.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="4 3" />
      <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.65" />
    </svg>
  );
}

export function CharacterAvatarSVG({
  role,
  primaryColor,
  secondaryColor,
  className = 'w-16 h-16',
}: {
  role: 'police' | 'thief';
  primaryColor: string;
  secondaryColor: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="34" r="24" fill="rgba(15,23,42,0.45)" />
      {role === 'police' ? (
        <g>
          <rect x="16" y="34" width="32" height="22" rx="10" fill={primaryColor} stroke="#0f172a" strokeWidth="3" />
          <rect x="27" y="38" width="10" height="16" rx="2" fill={secondaryColor} opacity="0.9" />
          <circle cx="32" cy="24" r="13" fill="#fcd5b5" stroke="#0f172a" strokeWidth="3" />
          <path d="M16 20 L32 10 L48 20 L45 26 L19 26 Z" fill={primaryColor} stroke="#0f172a" strokeWidth="3" />
          <rect x="18" y="23" width="28" height="4" rx="2" fill="#0f172a" />
          <circle cx="32" cy="18" r="3.5" fill={secondaryColor} />
          <circle cx="27" cy="29" r="2" fill="#0f172a" />
          <circle cx="37" cy="29" r="2" fill="#0f172a" />
        </g>
      ) : (
        <g>
          <rect x="16" y="34" width="32" height="22" rx="10" fill={primaryColor} stroke="#0f172a" strokeWidth="3" />
          <rect x="18" y="40" width="28" height="4" fill={secondaryColor} />
          <rect x="18" y="48" width="28" height="4" fill={secondaryColor} />
          <circle cx="32" cy="24" r="13" fill="#fcd5b5" stroke="#0f172a" strokeWidth="3" />
          <path d="M18 22 C18 11 46 11 46 22 Z" fill="#18181b" stroke="#0f172a" strokeWidth="3" />
          <rect x="20" y="21" width="24" height="8" rx="4" fill="#09090b" />
          <ellipse cx="26.5" cy="25" rx="3" ry="1.8" fill="#ffffff" />
          <ellipse cx="37.5" cy="25" rx="3" ry="1.8" fill="#ffffff" />
        </g>
      )}
    </svg>
  );
}
