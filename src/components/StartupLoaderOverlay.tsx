import { useEffect, useRef, useState, useCallback } from "react";
import { motion } from "motion/react";
import { preloadHomeExperience } from "../utils/homeLiveFeed";

interface StartupLoaderOverlayProps {
  onComplete: () => void;
}

export default function StartupLoaderOverlay({
  onComplete,
}: StartupLoaderOverlayProps) {
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [progress, setProgress] = useState(0.08);
  const [isExiting, setIsExiting] = useState(false);

  const finishLoading = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setProgress(1);
    setIsExiting(true);

    window.setTimeout(() => {
      onCompleteRef.current();
    }, 460);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const minTimer = new Promise<void>((resolve) =>
      window.setTimeout(resolve, 1450)
    );

    const preloadTask = preloadHomeExperience((fraction) => {
      if (!active) return;
      setProgress((prev) => Math.max(prev, Math.min(1, fraction)));
    }).catch(() => null);

    const safetyCeiling = window.setTimeout(() => {
      if (active) finishLoading();
    }, 3400);

    Promise.all([minTimer, preloadTask]).then(() => {
      if (active) finishLoading();
    });

    return () => {
      active = false;
      window.clearTimeout(safetyCeiling);
    };
  }, [finishLoading]);

  const letters = ["A", "N", "I", "M", "E", " ", "Z", "E", "R", "O"];

  return (
    <motion.div
      dir="ltr"
      initial={{ opacity: 1 }}
      animate={isExiting ? { opacity: 0, scale: 1.02 } : { opacity: 1, scale: 1 }}
      transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[100] w-screen h-[100dvh] bg-[#070507] overflow-hidden select-none flex flex-col items-center justify-center px-6"
      aria-label="Anime Zero"
    >
      {/* Dimensional Crimson & Royal Purple Halo */}
      <div
        aria-hidden="true"
        className="az-loader-aura pointer-events-none absolute w-[min(78vw,560px)] h-[min(78vw,560px)] rounded-full blur-[95px]"
        style={{
          background:
            "radial-gradient(circle at 46% 48%, rgba(220, 38, 38, 0.32) 0%, rgba(124, 58, 237, 0.24) 45%, rgba(7, 5, 7, 0) 74%)",
        }}
      />

      {/* Precision Orbital Fracture Hairline Rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative flex items-center justify-center"
      >
        <div className="az-loader-ring-outer absolute w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full border border-red-500/20" />
        <div className="az-loader-ring-inner absolute w-[210px] h-[210px] sm:w-[276px] sm:h-[276px] rounded-full border border-purple-400/20" />

        {/* Horizontal Dimensional Energy Slash */}
        <motion.div
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: [0, 1.05, 0.96], opacity: [0, 0.95, 0.55] }}
          transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
          className="absolute w-[min(86vw,440px)] h-[1.5px] bg-gradient-to-r from-transparent via-red-500/80 to-transparent shadow-[0_0_18px_rgba(239,68,68,0.7)]"
        />

        {/* Site Name: ANIME ZERO */}
        <div className="relative z-10 flex flex-col items-center gap-6">
          <div className="az-3d-stage flex items-center justify-center">
            <h1 className="flex items-center justify-center tracking-[0.14em] sm:tracking-[0.2em] text-3xl sm:text-5xl md:text-6xl font-black">
              {letters.map((char, idx) =>
                char === " " ? (
                  <span key={idx} className="w-3 sm:w-5" aria-hidden="true" />
                ) : (
                  <motion.span
                    key={idx}
                    initial={{
                      opacity: 0,
                      y: idx % 2 === 0 ? -18 : 18,
                      rotateX: 35,
                      filter: "blur(6px)",
                    }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      rotateX: 0,
                      filter: "blur(0px)",
                    }}
                    transition={{
                      duration: 0.65,
                      delay: 0.05 * idx,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="az-brand-letter az-brand-glow"
                  >
                    {char}
                  </motion.span>
                )
              )}
            </h1>
          </div>

          {/* Sleek Specular Progress Hairline */}
          <div className="w-44 sm:w-56 h-[2.5px] rounded-full bg-white/[0.08] overflow-hidden relative">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-red-600 via-red-400 to-purple-500 shadow-[0_0_12px_rgba(239,68,68,0.75)]"
              initial={{ width: "8%" }}
              animate={{ width: `${Math.round(progress * 100)}%` }}
              transition={{ duration: 0.32, ease: "easeOut" }}
            />
            <div className="az-loader-shimmer absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/55 to-transparent" />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
