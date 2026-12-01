'use client';

import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Arknights-style Wireframe Home Block Emblem — fused with Magaambya's Sun-Mask
 * and Botanical Canopy geometry (echoing the top-left matte-black mesh block in reference Images 1–4).
 */
export function MagaambyaWireframeCrest({ className = 'w-12 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 40" className={cn('shrink-0', className)} fill="none" aria-hidden="true">
      {/* Fine geometric triangulation mesh */}
      <path
        d="M4 34 L18 8 L36 4 L54 8 L68 34 M18 8 L36 36 L54 8 M4 34 L36 20 L68 34 M18 8 L6 18 L14 34 M54 8 L66 18 L58 34"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="0.75"
      />
      {/* Magaambya Mask center silhouette */}
      <path
        d="M36 7 L45 12 V22 C45 27.2 41 31 36 33 C31 31 27 27.2 27 22 V12 L36 7Z"
        stroke="#ffffff"
        strokeWidth="1.5"
        fill="rgba(14, 138, 95, 0.25)"
      />
      <path
        d="M31.5 17.5 L34.5 18.8 M40.5 17.5 L37.5 18.8 M33 24 L36 26 L39 24"
        stroke="#ffffff"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="18" cy="8" r="1.4" fill="#0e8a5f" />
      <circle cx="54" cy="8" r="1.4" fill="#d9820b" />
      <circle cx="36" cy="4" r="1.4" fill="#ffffff" />
    </svg>
  );
}

/**
 * Magaambya Sun-Compass Reticle — crisp technical drafting motif (echoing Image 1's compass star)
 */
export function MagaambyaCompassReticle({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" className={cn('pointer-events-none select-none', className)} fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="24" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.45" />
      <circle cx="40" cy="40" r="34" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 4" strokeOpacity="0.35" />
      <path d="M40 4 L43.5 36.5 L76 40 L43.5 43.5 L40 76 L36.5 43.5 L4 40 L36.5 36.5 Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="0.9" />
      <circle cx="40" cy="40" r="3" fill="currentColor" />
      <rect x="38.5" y="12" width="3" height="3" fill="currentColor" />
      <rect x="38.5" y="65" width="3" height="3" fill="currentColor" />
      <rect x="12" y="38.5" width="3" height="3" fill="currentColor" />
      <rect x="65" y="38.5" width="3" height="3" fill="currentColor" />
    </svg>
  );
}

/**
 * Arknights Circular Portrait Medallion with Bold Quarter-Arc Stamp (directly echoing Image 3!)
 */
export function CharacterPortraitPlate({
  name,
  level,
  badgeLabel,
  avatarUrl,
  size = 'lg',
  accentColor = '#0e8a5f',
}: {
  name: string;
  level: number;
  badgeLabel?: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  accentColor?: string;
}) {
  const dim =
    size === 'lg' ? 'w-24 h-24' : size === 'md' ? 'w-16 h-16' : 'w-12 h-12';
  const initial = (name || '?').slice(0, 1);

  return (
    <div className={cn('relative shrink-0 flex items-center justify-center', dim)}>
      {/* Outer technical reticle ring + thick black quarter-arc */}
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none" fill="none">
        <circle cx="50" cy="50" r="46" stroke="#151817" strokeWidth="1" strokeOpacity="0.3" />
        <path
          d="M 50 4 A 46 46 0 0 1 96 50"
          stroke="#151817"
          strokeWidth="3.5"
          strokeLinecap="butt"
        />
        <path
          d="M 50 96 A 46 46 0 0 1 4 50"
          stroke={accentColor}
          strokeWidth="3"
          strokeLinecap="butt"
        />
        <line x1="12" y1="88" x2="26" y2="74" stroke="#151817" strokeWidth="1.5" />
      </svg>

      {/* Circular inner portrait */}
      <div className="w-[78%] h-[78%] rounded-full border border-[#151817]/30 bg-[#151817] overflow-hidden flex items-center justify-center relative">
        {avatarUrl ? (
          <img src={avatarUrl} alt={name} className="w-full h-full object-cover" />
        ) : (
          <span className={cn('font-display font-bold text-white', size === 'lg' ? 'text-3xl' : 'text-xl')}>
            {initial}
          </span>
        )}
      </div>

      {/* Sharp Arknights Level / Rank Plate */}
      {size !== 'sm' && (
        <div className="absolute -bottom-1 -right-1 bg-[#151817] text-white px-2 py-0.5 font-condensed text-xs font-bold tracking-wider border border-white shadow-xs">
          {badgeLabel ?? `LV.${String(level).padStart(2, '0')}`}
        </div>
      )}
    </div>
  );
}

/**
 * High-Contrast Neo-Swiss Growth Pentagram Radar (crisp black lines + emerald fill on white)
 */
export function GrowthProfileChart({
  axes,
}: {
  axes: Array<{ label: string; value: number; max: number }>;
}) {
  const cx = 128;
  const cy = 104;
  const radius = 64;
  const count = Math.max(axes.length, 3);

  const pointAt = (idx: number, ratio: number) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
    return {
      x: cx + Math.cos(angle) * radius * ratio,
      y: cy + Math.sin(angle) * radius * ratio,
    };
  };

  const rings = [0.33, 0.66, 1];
  const dataPoints = axes.map((a, i) => {
    const ratio = Math.min(1, Math.max(0.14, a.value / Math.max(a.max, 1)));
    return pointAt(i, ratio);
  });
  const polygonStr = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox="0 0 256 212" className="w-full max-w-[248px] mx-auto select-none">
      {rings.map((r) => {
        const pts = Array.from({ length: count })
          .map((_, i) => {
            const p = pointAt(i, r);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={r}
            points={pts}
            fill={r === 1 ? '#f5f6f3' : 'none'}
            stroke="#c5cbc4"
            strokeWidth={r === 1 ? 1.1 : 0.75}
            strokeDasharray={r === 0.66 ? '2 3' : undefined}
          />
        );
      })}

      {axes.map((_, i) => {
        const end = pointAt(i, 1);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={end.x}
            y2={end.y}
            stroke="#d4d9d2"
            strokeWidth="0.9"
          />
        );
      })}

      <polygon
        points={polygonStr}
        fill="rgba(14, 138, 95, 0.18)"
        stroke="#0e8a5f"
        strokeWidth="2"
      />

      {dataPoints.map((p, i) => (
        <rect
          key={i}
          x={p.x - 2.6}
          y={p.y - 2.6}
          width="5.2"
          height="5.2"
          fill="#151817"
          stroke="#ffffff"
          strokeWidth="1.2"
        />
      ))}

      {axes.map((a, i) => {
        const pos = pointAt(i, 1.27);
        const anchor =
          Math.abs(pos.x - cx) < 12 ? 'middle' : pos.x > cx ? 'start' : 'end';
        return (
          <g key={a.label}>
            <text
              x={pos.x}
              y={pos.y - 2}
              textAnchor={anchor}
              className="fill-[#4e5552] text-[10px] font-semibold"
            >
              {a.label}
            </text>
            <text
              x={pos.x}
              y={pos.y + 11}
              textAnchor={anchor}
              className="fill-[#141716] text-[11px] font-mono font-bold"
            >
              {a.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// Keep export alias if imported elsewhere
export const MagaambyaMaskMark = MagaambyaWireframeCrest;
