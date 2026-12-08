import React from "react";
import { SiteThemeMode } from "../utils/sitePreferences";

interface EmberSpec {
  left: string;
  size: string;
  duration: string;
  delay: string;
  drift: string;
  colorClass: string;
}

const EMBERS: EmberSpec[] = [
  { left: "6%", size: "w-1.5 h-1.5", duration: "13s", delay: "-2s", drift: "18px", colorClass: "bg-red-400/75 shadow-[0_0_10px_rgba(248,113,113,0.9)]" },
  { left: "13%", size: "w-1 h-1", duration: "17s", delay: "-9s", drift: "-22px", colorClass: "bg-purple-400/75 shadow-[0_0_8px_rgba(192,132,252,0.85)]" },
  { left: "21%", size: "w-2 h-2", duration: "15s", delay: "-5s", drift: "26px", colorClass: "bg-red-500/70 shadow-[0_0_12px_rgba(239,68,68,0.85)]" },
  { left: "28%", size: "w-1 h-1", duration: "19s", delay: "-12s", drift: "-14px", colorClass: "bg-amber-300/70 shadow-[0_0_8px_rgba(252,211,77,0.8)]" },
  { left: "36%", size: "w-1.5 h-1.5", duration: "14s", delay: "-3s", drift: "20px", colorClass: "bg-purple-300/75 shadow-[0_0_10px_rgba(216,180,254,0.85)]" },
  { left: "44%", size: "w-1 h-1", duration: "16s", delay: "-10s", drift: "-28px", colorClass: "bg-red-400/70 shadow-[0_0_8px_rgba(248,113,113,0.8)]" },
  { left: "52%", size: "w-2 h-2", duration: "18s", delay: "-7s", drift: "16px", colorClass: "bg-purple-400/70 shadow-[0_0_12px_rgba(168,85,247,0.85)]" },
  { left: "61%", size: "w-1.5 h-1.5", duration: "12s", delay: "-1s", drift: "-18px", colorClass: "bg-red-500/80 shadow-[0_0_11px_rgba(239,68,68,0.9)]" },
  { left: "69%", size: "w-1 h-1", duration: "20s", delay: "-14s", drift: "24px", colorClass: "bg-amber-200/65 shadow-[0_0_8px_rgba(253,230,138,0.8)]" },
  { left: "77%", size: "w-1.5 h-1.5", duration: "15s", delay: "-6s", drift: "-20px", colorClass: "bg-purple-300/75 shadow-[0_0_10px_rgba(196,181,253,0.85)]" },
  { left: "85%", size: "w-2 h-2", duration: "14s", delay: "-11s", drift: "22px", colorClass: "bg-red-400/75 shadow-[0_0_12px_rgba(248,113,113,0.9)]" },
  { left: "93%", size: "w-1 h-1", duration: "17s", delay: "-4s", drift: "-16px", colorClass: "bg-purple-400/70 shadow-[0_0_8px_rgba(192,132,252,0.85)]" },
];

interface FractureVoidProps {
  idSuffix: string;
  className: string;
  delay: string;
}

function LivingDimensionalFracture({ idSuffix, className, delay }: FractureVoidProps) {
  return (
    <div
      className={`az-rift-assembly pointer-events-none absolute ${className}`}
      style={{ "--rift-delay": delay } as React.CSSProperties}
    >
      {/* Soft Halo Behind the Void Tear */}
      <div
        className="az-rift-core absolute inset-[18%] rounded-full blur-[34px]"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(220, 38, 38, 0.34) 0%, rgba(124, 58, 237, 0.26) 48%, rgba(7, 5, 7, 0) 76%)",
        }}
      />

      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <radialGradient id={`voidFill-${idSuffix}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#020103" stopOpacity="1" />
            <stop offset="68%" stopColor="#08030b" stopOpacity="0.96" />
            <stop offset="92%" stopColor="#5b21b6" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#dc2626" stopOpacity="0.8" />
          </radialGradient>
          <linearGradient id={`crackCrimson-${idSuffix}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fca5a5" stopOpacity="0.95" />
            <stop offset="48%" stopColor="#dc2626" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id={`crackViolet-${idSuffix}`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ddd6fe" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#8b5cf6" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#dc2626" stopOpacity="0.12" />
          </linearGradient>
        </defs>

        {/* Precision Radiating Screen-Fracture Veins */}
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M180 180 L152 138 L128 112 L96 74 L74 44"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1.6"
            className="az-rift-crack"
          />
          <path
            d="M152 138 L158 104 L144 68"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1.15"
            className="az-rift-crack"
          />
          <path
            d="M128 112 L92 122 L56 116"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1.05"
            className="az-rift-crack"
          />

          <path
            d="M180 180 L216 146 L248 124 L290 92 L322 72"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1.7"
            className="az-rift-crack"
          />
          <path
            d="M216 146 L224 108 L244 74"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1.1"
            className="az-rift-crack"
          />
          <path
            d="M248 124 L286 138 L318 134"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1"
            className="az-rift-crack"
          />

          <path
            d="M180 180 L218 214 L244 248 L278 286 L306 318"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1.65"
            className="az-rift-crack"
          />
          <path
            d="M218 214 L256 212 L292 228"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1.15"
            className="az-rift-crack"
          />
          <path
            d="M244 248 L228 286 L236 322"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1"
            className="az-rift-crack"
          />

          <path
            d="M180 180 L142 212 L114 238 L78 272 L46 296"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1.6"
            className="az-rift-crack"
          />
          <path
            d="M142 212 L106 206 L70 218"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1.1"
            className="az-rift-crack"
          />
          <path
            d="M114 238 L124 278 L112 314"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1"
            className="az-rift-crack"
          />

          {/* Secondary Horizontal Stress Hairlines */}
          <path
            d="M180 180 L122 176 L80 184 L34 176"
            stroke={`url(#crackCrimson-${idSuffix})`}
            strokeWidth="1.2"
            className="az-rift-crack"
          />
          <path
            d="M180 180 L238 184 L282 176 L328 184"
            stroke={`url(#crackViolet-${idSuffix})`}
            strokeWidth="1.2"
            className="az-rift-crack"
          />
        </g>

        {/* Central Living Void Hole (Abyssal Tear) */}
        <g className="az-rift-core">
          <polygon
            points="180,148 202,162 214,182 198,204 178,214 156,198 148,176 162,156"
            fill={`url(#voidFill-${idSuffix})`}
            stroke="rgba(248, 113, 113, 0.72)"
            strokeWidth="1.3"
          />
          <polygon
            points="180,158 194,168 202,182 191,196 178,202 164,191 159,177 169,163"
            fill="#020103"
            stroke="rgba(167, 139, 250, 0.52)"
            strokeWidth="0.9"
          />
        </g>
      </svg>
    </div>
  );
}

interface AmbientBackdropProps {
  themeMode?: SiteThemeMode;
  performanceMode?: boolean;
}

export default function AmbientBackdrop({
  themeMode = "default",
  performanceMode = false,
}: AmbientBackdropProps) {
  if (performanceMode || themeMode === "light") {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none"
    >
      {/* Subtle architectural perspective grid */}
      <div className="absolute inset-0 az-bg-grid opacity-80" />

      {/* Drifting Crimson Aurora Nebula (Top-Right / Center) */}
      <div
        className="az-aurora-orb-1 absolute -top-28 -right-24 w-[62vw] max-w-[780px] h-[52vh] max-h-[560px] rounded-full blur-[90px] opacity-85"
        style={{
          background:
            "radial-gradient(circle at 45% 45%, rgba(220, 38, 38, 0.32) 0%, rgba(153, 27, 27, 0.16) 45%, rgba(7, 5, 7, 0) 75%)",
        }}
      />

      {/* Drifting Royal Purple Aurora Nebula (Bottom-Left / Mid) */}
      <div
        className="az-aurora-orb-2 absolute top-[32vh] -left-28 w-[58vw] max-w-[720px] h-[54vh] max-h-[580px] rounded-full blur-[96px] opacity-85"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(124, 58, 237, 0.28) 0%, rgba(91, 33, 182, 0.14) 48%, rgba(7, 5, 7, 0) 76%)",
        }}
      />

      {/* Secondary Warm Crimson/Amber Deep Glow (Bottom-Right) */}
      <div
        className="az-aurora-orb-1 absolute -bottom-32 right-[12%] w-[48vw] max-w-[620px] h-[44vh] max-h-[460px] rounded-full blur-[100px] opacity-75"
        style={{
          animationDelay: "-9s",
          background:
            "radial-gradient(circle at 50% 50%, rgba(185, 28, 28, 0.24) 0%, rgba(168, 108, 72, 0.14) 48%, rgba(7, 5, 7, 0) 74%)",
        }}
      />

      {/* Choreographed Living Dimensional Fractures (Open -> Hold -> Seal -> Return) */}
      <LivingDimensionalFracture
        idSuffix="top"
        delay="0s"
        className="top-[9%] right-[4%] sm:right-[7%] w-[240px] h-[240px] sm:w-[340px] sm:h-[340px] opacity-90"
      />
      <LivingDimensionalFracture
        idSuffix="bottom"
        delay="-9s"
        className="bottom-[11%] left-[3%] sm:left-[6%] w-[220px] h-[220px] sm:w-[320px] sm:h-[320px] opacity-85 rotate-[145deg]"
      />

      {/* Sweeping Volumetric Light Beam */}
      <div
        className="az-aurora-beam absolute -top-[18vh] left-[10%] w-[52vw] h-[135vh] blur-[55px]"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(220, 38, 38, 0.08) 38%, rgba(168, 85, 247, 0.1) 54%, transparent 100%)",
        }}
      />

      {/* Floating Atmospheric Embers */}
      <div className="absolute inset-0">
        {EMBERS.map((ember, idx) => (
          <span
            key={idx}
            className={`az-ember absolute bottom-0 rounded-full ${ember.size} ${ember.colorClass}`}
            style={
              {
                left: ember.left,
                "--ember-duration": ember.duration,
                "--ember-delay": ember.delay,
                "--ember-drift": ember.drift,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
