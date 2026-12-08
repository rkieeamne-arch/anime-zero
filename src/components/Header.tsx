import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "motion/react";
import { Bell } from "lucide-react";

import { SiteThemeMode } from "../utils/sitePreferences";

interface HeaderProps {
  onNavigate: (view: "home") => void;
  onOpenNotifications?: () => void;
  isNotificationsActive?: boolean;
  unreadCount?: number;
  startIntro?: boolean;
  themeMode?: SiteThemeMode;
  performanceMode?: boolean;
}

interface LetterVector {
  char: string;
  x: number;
  y: number;
  z: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  scale: number;
}

const TITLE_LETTERS: LetterVector[] = [
  { char: "A", x: -115, y: -38, z: 130, rotateX: 55, rotateY: -45, rotateZ: -38, scale: 1.25 },
  { char: "n", x: -75, y: 42, z: -90, rotateX: -65, rotateY: 35, rotateZ: 28, scale: 0.78 },
  { char: "i", x: -42, y: -48, z: 85, rotateX: 40, rotateY: 50, rotateZ: -52, scale: 1.18 },
  { char: "m", x: -16, y: 36, z: 145, rotateX: -48, rotateY: -32, rotateZ: 34, scale: 1.3 },
  { char: "e", x: 18, y: -34, z: -110, rotateX: 70, rotateY: 42, rotateZ: -26, scale: 0.82 },
  { char: " ", x: 0, y: 0, z: 0, rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1 },
  { char: "Z", x: 34, y: 44, z: 135, rotateX: -52, rotateY: -55, rotateZ: 45, scale: 1.26 },
  { char: "e", x: 64, y: -42, z: -80, rotateX: 60, rotateY: 30, rotateZ: -40, scale: 0.85 },
  { char: "r", x: 92, y: 34, z: 110, rotateX: -38, rotateY: 58, rotateZ: 36, scale: 1.2 },
  { char: "o", x: 125, y: -30, z: 95, rotateX: 48, rotateY: -40, rotateZ: 54, scale: 1.15 },
];

const SHARD_VECTORS = [
  { x: -135, y: -28, r: -140, color: "bg-red-500" },
  { x: -88, y: 32, r: 115, color: "bg-purple-400" },
  { x: -45, y: -36, r: 85, color: "bg-amber-200" },
  { x: -10, y: 38, r: -95, color: "bg-red-400" },
  { x: 24, y: -34, r: 160, color: "bg-purple-500" },
  { x: 68, y: 30, r: -120, color: "bg-red-500" },
  { x: 112, y: -26, r: 135, color: "bg-purple-300" },
  { x: 142, y: 24, r: -75, color: "bg-red-600" },
];

export default function Header({
  onNavigate,
  onOpenNotifications,
  isNotificationsActive = false,
  unreadCount = 0,
  startIntro = true,
  themeMode = "default",
  performanceMode = false,
}: HeaderProps) {
  const [phase, setPhase] = useState<"idle" | "shattered" | "impact">("idle");
  const timeoutsRef = useRef<number[]>([]);

  const clearTimers = () => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  };

  const triggerShatterCycle = useCallback(() => {
    if (
      performanceMode ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    ) {
      return;
    }

    clearTimers();
    setPhase("shattered");

    const reformTimer = window.setTimeout(() => {
      setPhase("impact");
    }, 680);

    const idleTimer = window.setTimeout(() => {
      setPhase("idle");
    }, 1350);

    timeoutsRef.current.push(reformTimer, idleTimer);
  }, [performanceMode]);

  // Run 3D shatter & reform after splash opens and periodically
  useEffect(() => {
    if (!startIntro || performanceMode) {
      setPhase("idle");
      clearTimers();
      return;
    }

    const initialTimer = window.setTimeout(() => {
      triggerShatterCycle();
    }, 300);

    const interval = window.setInterval(() => {
      triggerShatterCycle();
    }, 8500);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      clearTimers();
    };
  }, [triggerShatterCycle, startIntro, performanceMode]);

  const handleTitleClick = () => {
    onNavigate("home");
    if (!performanceMode) {
      triggerShatterCycle();
    }
  };

  const isLight = themeMode === "light";
  const isDarkNight = themeMode === "dark";

  return (
    <header
      className={`sticky top-0 z-40 border-b overflow-hidden ${
        isLight
          ? "bg-white/95 border-slate-200 shadow-sm"
          : isDarkNight
            ? "bg-[#040508]/95 border-slate-800/80 shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
            : "bg-[#070507]/96 border-[#a86c48]/25 shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
      }`}
      id="main-header"
      dir="rtl"
    >
      {/* Subtle centered red/purple aura behind 3D title */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 46% 90% at 50% 50%, rgba(220,38,38,0.14) 0%, rgba(124,58,237,0.08) 45%, transparent 78%)",
        }}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-3.5 grid grid-cols-[44px_1fr_44px] items-center gap-2 relative">
        {/* Right-side symmetry spacer in RTL */}
        <div className="w-11 h-11" aria-hidden="true" />

        <button
          type="button"
          onClick={handleTitleClick}
          className="az-3d-stage justify-self-center relative inline-flex items-center justify-center cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 rounded-xl px-2 sm:px-5 py-1 group"
          aria-label="Anime Zero — الرئيسية"
          id="header-brand-logo"
        >
          {/* 3D Shockwave Ring on Shatter & Reassemble */}
          <motion.span
            aria-hidden="true"
            animate={
              phase === "shattered"
                ? { scale: [0.6, 1.55], opacity: [0.75, 0] }
                : phase === "impact"
                ? { scale: [1.3, 0.85, 1], opacity: [0, 0.65, 0] }
                : { scale: 0.8, opacity: 0 }
            }
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="absolute inset-x-2 inset-y-0 rounded-full border border-red-500/50 pointer-events-none"
          />

          {/* Bursting 3D Shards */}
          {SHARD_VECTORS.map((shard, idx) => (
            <motion.span
              key={idx}
              aria-hidden="true"
              animate={
                phase === "shattered"
                  ? {
                      x: shard.x,
                      y: shard.y,
                      rotate: shard.r,
                      scale: 1,
                      opacity: 0.9,
                    }
                  : {
                      x: 0,
                      y: 0,
                      rotate: 0,
                      scale: 0,
                      opacity: 0,
                    }
              }
              transition={{
                type: "spring",
                stiffness: phase === "shattered" ? 190 : 280,
                damping: phase === "shattered" ? 15 : 22,
              }}
              className={`az-shard absolute w-2.5 h-2.5 ${shard.color} pointer-events-none`}
            />
          ))}

          {/* 3D Shattering & Reassembling Letters */}
          <span
            className="az-brand-glow relative inline-flex items-center tracking-wider"
            dir="ltr"
          >
            {TITLE_LETTERS.map((item, idx) => {
              if (item.char === " ") {
                return (
                  <span key={idx} className="w-2.5 sm:w-3.5 inline-block" />
                );
              }

              return (
                <motion.span
                  key={idx}
                  className="az-brand-letter text-3xl sm:text-4xl tracking-tight"
                  animate={
                    phase === "shattered"
                      ? {
                          x: item.x,
                          y: item.y,
                          z: item.z,
                          rotateX: item.rotateX,
                          rotateY: item.rotateY,
                          rotateZ: item.rotateZ,
                          scale: item.scale,
                          opacity: 0.45,
                        }
                      : phase === "impact"
                      ? {
                          x: 0,
                          y: 0,
                          z: 24,
                          rotateX: 0,
                          rotateY: 0,
                          rotateZ: 0,
                          scale: 1.07,
                          opacity: 1,
                        }
                      : {
                          x: 0,
                          y: 0,
                          z: 0,
                          rotateX: 0,
                          rotateY: 0,
                          rotateZ: 0,
                          scale: 1,
                          opacity: 1,
                        }
                  }
                  whileHover={{
                    y: -3,
                    rotateX: 12,
                    scale: 1.06,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: phase === "shattered" ? 160 : 280,
                    damping: phase === "shattered" ? 14 : 18,
                    delay: phase === "shattered" ? idx * 0.015 : idx * 0.022,
                  }}
                >
                  {item.char}
                </motion.span>
              );
            })}
          </span>
        </button>

        {/* Left-side Notifications Button next to title in RTL */}
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="الإشعارات"
          title="الإشعارات"
          id="header-notifications-btn"
          className={`justify-self-end relative w-11 h-11 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
            isNotificationsActive
              ? "bg-red-600/20 border-red-500/60 text-red-500"
              : isLight
                ? "bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 hover:text-slate-950"
                : "bg-[#150f10]/85 hover:bg-[#231715] border-[#a86c48]/25 hover:border-red-500/50 text-[#e2d4c8] hover:text-white"
          }`}
        >
          <Bell className={`w-5 h-5 ${isNotificationsActive ? "text-red-400" : ""}`} />
          {unreadCount > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black leading-[18px] text-center tabular-nums shadow-md"
              aria-label={`${unreadCount} إشعارات غير مقروءة`}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
