import { motion, useReducedMotion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";
import { useCountUp } from "../../hooks/useCountUp";
import { dashDurations, DASH_EASE } from "../../lib/dashboardMotion";
import { cn, formatRs } from "../../lib/utils";

export function DashCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("dash-card surface rounded-2xl p-4 sm:p-5", className)}>{children}</div>;
}

export function MetricCard({
  label,
  value,
  formatValue,
  icon,
  featured = false,
  hint,
}: {
  label: string;
  value: number;
  formatValue?: (n: number) => string;
  icon: ReactNode;
  featured?: boolean;
  hint?: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const counted = useCountUp(value, {
    duration: dashDurations.count * 1000,
    enabled: !reduceMotion,
  });
  const display = formatValue
    ? formatValue(Math.round(counted))
    : String(Math.round(counted));

  return (
    <div
      className={cn(
        "dash-card relative overflow-hidden rounded-2xl p-4 sm:p-5",
        featured
          ? "bg-[var(--text)] text-[var(--bg)] shadow-[var(--shadow)]"
          : "surface",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p
          className={cn(
            "text-sm font-medium",
            featured ? "text-white/70 dark:text-black/60" : "text-muted",
          )}
        >
          {label}
        </p>
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full",
            featured
              ? "bg-white/15 text-white dark:bg-black/10 dark:text-black"
              : "bg-accent-soft text-[var(--accent)]",
          )}
        >
          {icon}
        </span>
      </div>
      <p className="mt-4 text-3xl font-extrabold tracking-tight tabular-nums">{display}</p>
      {hint ? (
        <div
          className={cn(
            "mt-1 text-xs",
            featured ? "text-white/55 dark:text-black/50" : "text-muted",
          )}
        >
          {hint}
        </div>
      ) : null}
    </div>
  );
}

export function OccupancyDonut({
  percent,
  occupied,
  total,
}: {
  percent: number;
  occupied: number;
  total: number;
}) {
  const reduceMotion = useReducedMotion();
  const size = 168;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(100, percent));
  const dash = (filled / 100) * circumference;
  const countedPercent = useCountUp(percent, {
    duration: dashDurations.occupancy * 1000,
    enabled: !reduceMotion,
  });
  const countedOccupied = useCountUp(occupied, {
    duration: dashDurations.occupancy * 1000,
    enabled: !reduceMotion,
  });

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--text)"
          strokeWidth={strokeWidth}
          opacity={0.12}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={reduceMotion ? false : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference - dash }}
          transition={{
            duration: reduceMotion ? 0 : dashDurations.occupancy,
            ease: DASH_EASE,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <p className="text-3xl font-extrabold tracking-tight tabular-nums">
          {Math.round(countedPercent)}%
        </p>
        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
          Occupied
        </p>
        <p className="mt-1 text-xs text-muted">
          {Math.round(countedOccupied)}/{total || 0}
        </p>
      </div>
    </div>
  );
}

export function GroupedBarChart({
  points,
  play = true,
}: {
  points: { label: string; room: number; food: number }[];
  play?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...points.flatMap((p) => [p.room, p.food]), 1);
  const active = hover != null ? points[hover] : null;
  const animateBars = play && !reduceMotion;

  return (
    <div className="relative pt-8">
      {active ? (
        <div
          className="pointer-events-none absolute top-0 z-10 rounded-lg bg-[var(--text)] px-2.5 py-1 text-[11px] font-bold text-[var(--bg)] shadow"
          style={{
            left: `${((hover ?? 0) + 0.5) * (100 / Math.max(points.length, 1))}%`,
            transform: "translateX(-50%)",
          }}
        >
          {formatRs(active.room + active.food)}
          <span className="absolute start-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-[var(--text)]" />
        </div>
      ) : null}

      <div className="flex h-48 items-end gap-2 sm:gap-3">
        {points.map((p, index) => {
          const roomH = Math.max(p.room > 0 ? 8 : 0, Math.round((p.room / max) * 100));
          const foodH = Math.max(p.food > 0 ? 8 : 0, Math.round((p.food / max) * 100));
          const hovered = hover === index;
          return (
            <div
              key={p.label}
              className="flex min-w-0 flex-1 flex-col items-center gap-2"
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(index)}
              onBlur={() => setHover(null)}
            >
              <div className="flex h-40 w-full items-end justify-center gap-1">
                <motion.div
                  className={cn(
                    "w-[42%] max-w-5 origin-bottom rounded-t-md bg-[var(--text)]",
                    hovered && "shadow-[0_0_16px_color-mix(in_oklab,var(--accent)_70%,transparent)]",
                  )}
                  style={{ height: `${roomH}%` }}
                  initial={animateBars ? { scaleY: 0 } : false}
                  animate={{ scaleY: play ? 1 : 0 }}
                  transition={{
                    duration: animateBars ? dashDurations.bars : 0,
                    delay: animateBars ? index * 0.05 : 0,
                    ease: DASH_EASE,
                  }}
                  title={`Rooms ${formatRs(p.room)}`}
                />
                <motion.div
                  className={cn(
                    "w-[42%] max-w-5 origin-bottom rounded-t-md bg-[var(--accent)]",
                    hovered && "shadow-[0_0_16px_color-mix(in_oklab,var(--accent)_80%,transparent)]",
                  )}
                  style={{ height: `${foodH}%` }}
                  initial={animateBars ? { scaleY: 0 } : false}
                  animate={{ scaleY: play ? 1 : 0 }}
                  transition={{
                    duration: animateBars ? dashDurations.bars : 0,
                    delay: animateBars ? index * 0.05 + 0.04 : 0,
                    ease: DASH_EASE,
                  }}
                  title={`Food ${formatRs(p.food)}`}
                />
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                {p.label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--text)]" /> Rooms
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" /> Food
        </span>
      </div>
    </div>
  );
}

export function AreaSpark({
  seriesA,
  seriesB,
  play = true,
}: {
  seriesA: number[];
  seriesB: number[];
  play?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const w = 320;
  const h = 120;
  const max = Math.max(...seriesA, ...seriesB, 1);
  const animateLines = play && !reduceMotion;

  const linePath = useMemo(() => {
    const toPath = (values: number[]) =>
      values
        .map((v, i) => {
          const x = values.length <= 1 ? 0 : (i / (values.length - 1)) * w;
          const y = h - (v / max) * (h - 12) - 6;
          return `${i === 0 ? "M" : "L"}${x} ${y}`;
        })
        .join(" ");
    return { a: toPath(seriesA), b: toPath(seriesB) };
  }, [seriesA, seriesB, max]);

  const areaPath = (values: number[]) => {
    if (!values.length) return "";
    const line = values
      .map((v, i) => {
        const x = values.length <= 1 ? 0 : (i / (values.length - 1)) * w;
        const y = h - (v / max) * (h - 12) - 6;
        return `${i === 0 ? "M" : "L"}${x} ${y}`;
      })
      .join(" ");
    return `${line} L ${w} ${h} L 0 ${h} Z`;
  };

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-32 w-full" preserveAspectRatio="none">
      <motion.path
        d={areaPath(seriesA)}
        fill="color-mix(in oklab, var(--text) 18%, transparent)"
        initial={animateLines ? { opacity: 0 } : false}
        animate={{ opacity: play ? 1 : 0 }}
        transition={{ duration: animateLines ? 0.8 : 0, delay: animateLines ? 0.35 : 0 }}
      />
      <motion.path
        d={areaPath(seriesB)}
        fill="color-mix(in oklab, var(--accent) 28%, transparent)"
        initial={animateLines ? { opacity: 0 } : false}
        animate={{ opacity: play ? 1 : 0 }}
        transition={{ duration: animateLines ? 0.8 : 0, delay: animateLines ? 0.45 : 0 }}
      />
      <motion.path
        d={linePath.a}
        fill="none"
        stroke="var(--text)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        initial={animateLines ? { pathLength: 0 } : false}
        animate={{ pathLength: play ? 1 : 0 }}
        transition={{ duration: animateLines ? dashDurations.lines : 0, ease: "easeInOut" }}
      />
      <motion.path
        d={linePath.b}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        initial={animateLines ? { pathLength: 0 } : false}
        animate={{ pathLength: play ? 1 : 0 }}
        transition={{
          duration: animateLines ? dashDurations.lines : 0,
          delay: animateLines ? 0.08 : 0,
          ease: "easeInOut",
        }}
      />
    </svg>
  );
}
