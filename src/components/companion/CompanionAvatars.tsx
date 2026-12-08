import React from 'react';
import { CompanionType, MoodState } from '../../types/companion';

interface AvatarProps {
  type: CompanionType | null;
  mood?: MoodState;
  equippedHat?: string;
  equippedAccessory?: string;
  equippedEffect?: string;
  size?: number; // size in px
  className?: string;
  isEgg?: boolean;
}

export function CompanionAvatar({
  type,
  mood = 'happy',
  equippedHat,
  equippedAccessory,
  equippedEffect,
  size = 80,
  className = '',
  isEgg = false,
}: AvatarProps) {
  if (isEgg || !type) {
    return (
      <div className={`relative flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
        {/* Pulsing Glow behind egg */}
        <div className="absolute inset-0 bg-gradient-to-r from-amber-500/20 via-purple-500/20 to-red-500/20 rounded-full blur-md animate-pulse" />
        
        {/* Mystery Egg SVG */}
        <svg viewBox="0 0 100 120" className="w-full h-full drop-shadow-xl animate-bounce" style={{ animationDuration: '3s' }}>
          <defs>
            <linearGradient id="eggGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3f3f46" />
              <stop offset="50%" stopColor="#18181b" />
              <stop offset="100%" stopColor="#09090b" />
            </linearGradient>
            <linearGradient id="goldPattern" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#ef4444" />
            </linearGradient>
          </defs>
          
          {/* Egg Shell */}
          <path
            d="M 50,10 C 20,10 10,50 10,80 C 10,105 28,115 50,115 C 72,115 90,105 90,80 C 90,50 80,10 50,10 Z"
            fill="url(#eggGrad)"
            stroke="#ef4444"
            strokeWidth="3"
          />
          {/* Decorative Rune Curves */}
          <path d="M 25,60 Q 50,45 75,60" fill="none" stroke="url(#goldPattern)" strokeWidth="3" strokeLinecap="round" />
          <path d="M 20,80 Q 50,95 80,80" fill="none" stroke="url(#goldPattern)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="50" cy="40" r="5" fill="#f59e0b" className="animate-ping" />
        </svg>
      </div>
    );
  }

  // Expression SVGs based on Mood
  const renderEyes = () => {
    if (mood === 'sleeping') {
      return (
        <g stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" fill="none">
          <path d="M 36,45 Q 42,50 48,45" />
          <path d="M 52,45 Q 58,50 64,45" />
        </g>
      );
    }
    if (mood === 'sad') {
      return (
        <g fill="#ffffff">
          <circle cx="42" cy="45" r="4" fill="#a1a1aa" />
          <circle cx="58" cy="45" r="4" fill="#a1a1aa" />
          {/* Tear */}
          <ellipse cx="62" cy="52" rx="2" ry="3" fill="#38bdf8" className="animate-bounce" />
        </g>
      );
    }
    if (mood === 'excited') {
      return (
        <g fill="#f59e0b">
          <text x="36" y="49" fontSize="11" fontWeight="bold">★</text>
          <text x="52" y="49" fontSize="11" fontWeight="bold">★</text>
        </g>
      );
    }
    // Default Happy / Reading
    return (
      <g>
        <circle cx="42" cy="45" r="5" fill="#18181b" />
        <circle cx="58" cy="45" r="5" fill="#18181b" />
        <circle cx="44" cy="43" r="2" fill="#ffffff" />
        <circle cx="60" cy="43" r="2" fill="#ffffff" />
      </g>
    );
  };

  const renderMouth = () => {
    if (mood === 'sad') {
      return <path d="M 44,57 Q 50,52 56,57" fill="none" stroke="#18181b" strokeWidth="2.5" strokeLinecap="round" />;
    }
    if (mood === 'sleeping') {
      return <ellipse cx="50" cy="54" rx="2" ry="3" fill="#18181b" />;
    }
    return <path d="M 44,53 Q 50,60 56,53" fill="none" stroke="#18181b" strokeWidth="2.5" strokeLinecap="round" />;
  };

  // Base Body Color Schemes
  const colors = {
    wolf: { body: '#64748b', belly: '#e2e8f0', ears: '#475569', accent: '#ef4444' },
    dragon: { body: '#10b981', belly: '#a7f3d0', ears: '#047857', accent: '#f59e0b' },
    fox: { body: '#f97316', belly: '#ffedd5', ears: '#ea580c', accent: '#f59e0b' },
    spirit: { body: '#8b5cf6', belly: '#ddd6fe', ears: '#7c3aed', accent: '#38bdf8' },
  }[type];

  return (
    <div className={`relative flex items-center justify-center select-none ${className}`} style={{ width: size, height: size }}>
      
      {/* Background Aura Effects */}
      {equippedEffect === 'sparkles' && (
        <div className="absolute inset-0 flex items-center justify-center animate-spin" style={{ animationDuration: '10s' }}>
          <span className="absolute -top-2 left-2 text-xs">✨</span>
          <span className="absolute -bottom-2 right-2 text-xs">✨</span>
          <span className="absolute top-1/2 -right-3 text-xs">⭐</span>
        </div>
      )}
      {equippedEffect === 'dragon_flame' && (
        <div className="absolute inset-0 bg-gradient-to-t from-orange-500/30 to-red-500/10 rounded-full blur-md animate-pulse" />
      )}
      {equippedEffect === 'cherry_blossom' && (
        <div className="absolute -top-2 inset-x-0 flex justify-between text-xs animate-pulse">
          <span>🌸</span>
          <span>🌸</span>
        </div>
      )}
      {equippedEffect === 'runes' && (
        <div className="absolute inset-0 rounded-full border border-purple-500/40 animate-ping" style={{ animationDuration: '3s' }} />
      )}

      {/* Main SVG Companion Graphic */}
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
        
        {/* Companion Ears / Horns */}
        {type === 'wolf' && (
          <g>
            <polygon points="25,35 15,10 40,25" fill={colors.ears} stroke="#334155" strokeWidth="2" />
            <polygon points="75,35 85,10 60,25" fill={colors.ears} stroke="#334155" strokeWidth="2" />
            <polygon points="27,32 20,16 37,25" fill="#cbd5e1" />
            <polygon points="73,32 80,16 63,25" fill="#cbd5e1" />
          </g>
        )}

        {type === 'dragon' && (
          <g>
            <path d="M 30,30 Q 15,15 25,5 Q 35,15 35,28" fill="#f59e0b" />
            <path d="M 70,30 Q 85,15 75,5 Q 65,15 65,28" fill="#f59e0b" />
            {/* Tiny dragon wings */}
            <path d="M 15,50 Q 0,40 10,65 Z" fill={colors.ears} />
            <path d="M 85,50 Q 100,40 90,65 Z" fill={colors.ears} />
          </g>
        )}

        {type === 'fox' && (
          <g>
            <polygon points="20,38 10,5 42,22" fill={colors.ears} />
            <polygon points="80,38 90,5 58,22" fill={colors.ears} />
            <polygon points="22,35 15,12 38,23" fill="#ffedd5" />
            <polygon points="78,35 85,12 62,23" fill="#ffedd5" />
            {/* Fluffy tail on side */}
            <path d="M 75,65 Q 98,50 85,85 Q 70,85 75,65 Z" fill={colors.body} stroke="#ea580c" strokeWidth="2" />
            <path d="M 88,62 Q 98,50 90,75 Z" fill="#ffedd5" />
          </g>
        )}

        {type === 'spirit' && (
          <g>
            {/* Spirit Floating Halo */}
            <ellipse cx="50" cy="12" rx="20" ry="5" fill="none" stroke="#38bdf8" strokeWidth="3" className="animate-pulse" />
            {/* Tail wisps */}
            <path d="M 35,75 Q 20,95 30,98 Q 45,85 45,78" fill={colors.body} opacity="0.8" />
            <path d="M 65,75 Q 80,95 70,98 Q 55,85 55,78" fill={colors.body} opacity="0.8" />
          </g>
        )}

        {/* Main Head & Body */}
        <circle cx="50" cy="55" r="32" fill={colors.body} stroke="#18181b" strokeWidth="2" />
        <ellipse cx="50" cy="62" rx="22" ry="18" fill={colors.belly} />

        {/* Blushing cheeks */}
        <circle cx="33" cy="52" r="4" fill="#f43f5e" opacity="0.4" />
        <circle cx="67" cy="52" r="4" fill="#f43f5e" opacity="0.4" />

        {/* Eyes & Mouth */}
        {renderEyes()}
        {renderMouth()}

        {/* Cute nose */}
        <ellipse cx="50" cy="49" rx="3" ry="2" fill="#18181b" />

      </svg>

      {/* Floating Mood Accessories (Hats / Glasses / Scarf / Hand held) */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        {/* Glasses */}
        {equippedHat === 'glasses' && (
          <span className="absolute top-[38%] text-base select-none">👓</span>
        )}
        {/* Wizard Hat */}
        {equippedHat === 'wizard_hat' && (
          <span className="absolute -top-[15%] text-2xl select-none">🧙‍♂️</span>
        )}
        {/* Crown */}
        {equippedHat === 'crown' && (
          <span className="absolute -top-[12%] text-2xl select-none">👑</span>
        )}
        {/* Neko Ears */}
        {equippedHat === 'neko_ears' && (
          <span className="absolute -top-[8%] text-xl select-none">🐱</span>
        )}
        {/* Scarf */}
        {equippedHat === 'scarf' && (
          <span className="absolute top-[60%] text-xl select-none">🧣</span>
        )}

        {/* Handheld Accessories */}
        {equippedAccessory === 'coffee' && (
          <span className="absolute bottom-[2%] right-[2%] text-base select-none animate-bounce">☕</span>
        )}
        {equippedAccessory === 'book' && (
          <span className="absolute bottom-[2%] left-[2%] text-base select-none">📖</span>
        )}
        {equippedAccessory === 'magic_wand' && (
          <span className="absolute bottom-[5%] right-0 text-base select-none">🪄</span>
        )}
        {equippedAccessory === 'sacred_sword' && (
          <span className="absolute bottom-[5%] right-0 text-lg select-none">⚔️</span>
        )}
        {equippedAccessory === 'lantern' && (
          <span className="absolute bottom-[2%] left-0 text-base select-none">🏮</span>
        )}
      </div>

      {/* Zzz text if sleeping */}
      {mood === 'sleeping' && (
        <span className="absolute -top-1 -right-1 text-xs font-black text-amber-400 animate-pulse">Zzz...</span>
      )}
    </div>
  );
}
