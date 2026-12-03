import { useState } from 'react';
import { ContentItem } from '../types/cineverse';

interface Props {
  item: ContentItem;
  variant?: 'poster' | 'backdrop';
  className?: string;
}

export function TitleArtwork({ item, variant = 'poster', className = '' }: Props) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const src = variant === 'backdrop' ? item.backdropUrl || item.posterUrl : item.posterUrl;

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={`${item.title} theatrical poster`}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onLoad={() => setImgLoaded(true)}
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover transition-opacity duration-500 ${
          imgLoaded ? 'opacity-100' : 'opacity-0'
        } ${className}`}
      />
    );
  }

  // Bespoke boutique theatrical SVG key-art for secondary catalog slots
  const { primary, secondary, accent, motif } = item.artPalette;

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex flex-col justify-between p-5 select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 22% 18%, ${secondary}70 0%, ${primary} 72%, #09090B 100%)`,
      }}
      role="img"
      aria-label={`${item.title} theatrical poster art`}
    >
      <svg
        viewBox="0 0 300 400"
        className="absolute inset-0 w-full h-full opacity-60 pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-${item.id}-${variant}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.75" />
            <stop offset="100%" stopColor={secondary} stopOpacity="0.15" />
          </linearGradient>
        </defs>
        {motif === 'orbit' && (
          <>
            <circle cx="150" cy="175" r="112" fill="none" stroke={accent} strokeWidth="1.4" strokeDasharray="4 6" />
            <circle cx="150" cy="175" r="74" fill="none" stroke={secondary} strokeWidth="2" />
            <ellipse cx="150" cy="175" rx="135" ry="38" transform="rotate(-18 150 175)" fill="none" stroke={accent} strokeWidth="1.5" opacity="0.6" />
            <circle cx="218" cy="130" r="14" fill={accent} opacity="0.9" />
          </>
        )}
        {motif === 'comedy' && (
          <>
            <circle cx="110" cy="140" r="64" fill={`url(#grad-${item.id}-${variant})`} opacity="0.5" />
            <circle cx="195" cy="195" r="52" fill="none" stroke={accent} strokeWidth="2" opacity="0.75" />
            <path d="M95,210 Q150,255 205,210" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
          </>
        )}
        {motif === 'savanna' && (
          <>
            <circle cx="150" cy="150" r="78" fill={`url(#grad-${item.id}-${variant})`} opacity="0.75" />
            <path d="M0,255 L110,235 L155,215 L210,245 L300,260 L300,400 L0,400 Z" fill="#09090B" opacity="0.55" />
          </>
        )}
        {motif === 'folklore' && (
          <>
            <circle cx="150" cy="170" r="95" fill="none" stroke={accent} strokeWidth="1.6" opacity="0.55" />
            <polygon points="150,65 185,165 250,185 175,235 150,310 125,235 50,185 115,165" fill={`url(#grad-${item.id}-${variant})`} opacity="0.65" />
          </>
        )}
        {motif === 'martial' && (
          <>
            <line x1="30" y1="310" x2="270" y2="70" stroke={accent} strokeWidth="3" opacity="0.65" />
            <line x1="65" y1="330" x2="275" y2="120" stroke={secondary} strokeWidth="2" opacity="0.7" />
            <circle cx="150" cy="175" r="80" fill="none" stroke={accent} strokeWidth="1.5" opacity="0.45" />
          </>
        )}
        {motif === 'bento' && (
          <>
            <circle cx="105" cy="135" r="36" fill={accent} opacity="0.55" />
            <circle cx="190" cy="155" r="44" fill={secondary} opacity="0.65" />
            <circle cx="145" cy="220" r="32" fill="#F472B6" opacity="0.45" />
            <circle cx="150" cy="175" r="105" fill="none" stroke="#FFFFFF" strokeWidth="1" opacity="0.25" />
          </>
        )}
        {(motif === 'noir' || motif === 'kestrel' || motif === 'dragon' || motif === 'monolith' || motif === 'lantern' || motif === 'express') && (
          <>
            <polygon points="150,60 225,245 150,210 75,245" fill={`url(#grad-${item.id}-${variant})`} opacity="0.7" />
            <circle cx="150" cy="235" r="92" fill="none" stroke={accent} strokeWidth="1.2" opacity="0.4" />
          </>
        )}
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[11px] font-mono tracking-wider text-zinc-200/85 uppercase">
        <span>{item.director}</span>
        <span>{item.ageRating}</span>
      </div>

      <div className="relative z-10 mb-8 space-y-1.5">
        <div className="text-[11px] text-amber-300 font-semibold tracking-wide">
          {item.genres.slice(0, 2).join(' · ')}
        </div>
        <div className="font-display text-2xl font-extrabold text-white leading-tight text-balance drop-shadow-sm">
          {item.title}
        </div>
      </div>
    </div>
  );
}
