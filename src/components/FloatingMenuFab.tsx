import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { User, Settings, X, SlidersHorizontal, ShieldCheck, Code2 } from "lucide-react";

interface FloatingMenuFabProps {
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenAdmin?: () => void;
  onOpenApiPortal?: () => void;
  isAdmin?: boolean;
  currentView: string;
  performanceMode?: boolean;
}

export default function FloatingMenuFab({
  onOpenProfile,
  onOpenSettings,
  onOpenAdmin,
  onOpenApiPortal,
  isAdmin = false,
  currentView,
  performanceMode = false,
}: FloatingMenuFabProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsOpen(false);
  }, [currentView]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("keydown", handleEsc);
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("keydown", handleEsc);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isOpen]);

  const actions = [
    ...(isAdmin && onOpenAdmin
      ? [
          {
            id: "fab-open-admin-btn",
            label: "الإدارة",
            icon: ShieldCheck,
            isActive: currentView === "admin",
            circleClass:
              "bg-gradient-to-br from-amber-500 to-red-600 text-white shadow-[0_8px_22px_-4px_rgba(245,158,11,0.58)] border border-amber-300/45",
            onClick: () => {
              setIsOpen(false);
              onOpenAdmin();
            },
          },
        ]
      : []),
    {
      id: "fab-open-profile-btn",
      label: "البروفايل",
      icon: User,
      isActive: currentView === "profile",
      circleClass:
        "bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-[0_8px_22px_-4px_rgba(99,102,241,0.58)] border border-indigo-300/35",
      onClick: () => {
        setIsOpen(false);
        onOpenProfile();
      },
    },
    {
      id: "fab-open-settings-btn",
      label: "الإعدادات",
      icon: Settings,
      isActive: currentView === "settings",
      circleClass:
        "bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-[0_8px_22px_-4px_rgba(59,130,246,0.58)] border border-sky-300/35",
      onClick: () => {
        setIsOpen(false);
        onOpenSettings();
      },
    },
    ...(onOpenApiPortal
      ? [
          {
            id: "fab-open-api-portal-btn",
            label: "بوابة API",
            icon: Code2,
            isActive: currentView === "api-portal",
            circleClass:
              "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_8px_22px_-4px_rgba(16,185,129,0.55)] border border-emerald-300/35",
            onClick: () => {
              setIsOpen(false);
              onOpenApiPortal();
            },
          },
        ]
      : []),
  ];

  return (
    <>
      {/* Subtle scrim when speed-dial is expanded */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={performanceMode ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={performanceMode ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: performanceMode ? 0 : 0.16 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 bg-black/45"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Speed-Dial FAB Stack (Bottom-Right in RTL, label capsules to the left matching screenshot) */}
      <div
        ref={containerRef}
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex flex-col items-end gap-3"
        dir="rtl"
      >
        <AnimatePresence>
          {isOpen && (
            <div className="flex flex-col items-end gap-3 mb-1">
              {actions.map((action, index) => {
                const Icon = action.icon;
                return (
                  <motion.button
                    key={action.id}
                    type="button"
                    id={action.id}
                    onClick={action.onClick}
                    initial={
                      performanceMode
                        ? false
                        : { opacity: 0, y: 12, scale: 0.85 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={
                      performanceMode
                        ? { opacity: 0 }
                        : { opacity: 0, y: 10, scale: 0.85 }
                    }
                    transition={{
                      duration: performanceMode ? 0 : 0.18,
                      delay: performanceMode ? 0 : (actions.length - 1 - index) * 0.04,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="group flex items-center gap-0 cursor-pointer focus:outline-none"
                    aria-label={action.label}
                  >
                    {/* Label tag to the left of the circle with subtle connector line */}
                    <span
                      className={`px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold whitespace-nowrap shadow-xl border transition-colors ${
                        action.isActive
                          ? "bg-red-600 text-white border-red-400"
                          : "bg-[#191d28]/95 text-white border-white/15 group-hover:border-white/35"
                      }`}
                    >
                      {action.label}
                    </span>

                    <span
                      aria-hidden="true"
                      className="w-2.5 h-[1.5px] bg-white/35 shrink-0"
                    />

                    {/* Circular Speed-Dial Icon */}
                    <span
                      className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${action.circleClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                  </motion.button>
                );
              })}
            </div>
          )}
        </AnimatePresence>

        {/* Main Floating Trigger / Close (X) Button */}
        <button
          type="button"
          id="floating-quick-menu-fab"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label={isOpen ? "إغلاق القائمة السريعة" : "فتح القائمة السريعة"}
          className={`w-13 h-13 min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center cursor-pointer transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 shadow-[0_12px_28px_-6px_rgba(0,0,0,0.75)] active:scale-95 ${
            isOpen
              ? "bg-gradient-to-br from-sky-400 to-blue-500 text-slate-950 border border-sky-200/60 shadow-[0_10px_28px_-4px_rgba(96,165,250,0.6)]"
              : "bg-gradient-to-br from-red-600 via-red-700 to-purple-700 text-white border border-white/20 hover:brightness-110 shadow-[0_12px_28px_-4px_rgba(220,38,38,0.55)]"
          }`}
        >
          {isOpen ? (
            <X className="w-6 h-6 stroke-[2.5]" />
          ) : (
            <SlidersHorizontal className="w-5 h-5" />
          )}
        </button>
      </div>
    </>
  );
}
