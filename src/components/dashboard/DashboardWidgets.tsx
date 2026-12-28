import { motion, useReducedMotion } from "motion/react";
import { BedDouble, CalendarDays, ClipboardList, MoreVertical } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useCountUp } from "../../hooks/useCountUp";
import { dashDurations, DASH_EASE } from "../../lib/dashboardMotion";
import { cn, formatRs } from "../../lib/utils";

function compactTick(value: number) {
  if (value >= 1000) {
    const k = value / 1000;
    return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
  }
  return String(Math.round(value));
}

function niceMax(value: number) {
  if (value <= 0) return 4;
  const padded = value * 1.15;
  const mag = 10 ** Math.floor(Math.log10(padded));
  return Math.ceil(padded / mag) * mag;
}

export function DashCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("dash-card surface flex h-full flex-col rounded-2xl p-3.5 sm:p-4", className)}>
      {children}
    </div>
  );
}

export function DashHead({
  title,
  icon,
  badge,
  action,
}: {
  title: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        {icon ? <span className="text-[var(--accent)]">{icon}</span> : null}
        <h2 className="truncate text-[15px] font-bold tracking-tight">{title}</h2>
        {badge}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  formatValue,
  icon,
  featured = false,
  trend,
  menuLabel,
}: {
  label: string;
  value: number;
  formatValue?: (n: number) => string;
  icon: ReactNode;
  featured?: boolean;
  trend: { text: string; tone: "up" | "down" | "flat" };
  menuLabel: string;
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
        "dash-card dash-kpi relative overflow-hidden rounded-2xl px-3.5 py-3",
        featured ? "dash-kpi-featured text-white" : "surface",
      )}
    >
      <div className="relative z-10 flex items-start gap-2.5">
        <span
          className={cn(
            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
            featured ? "bg-white/12 text-[var(--accent)]" : "bg-accent-soft text-[var(--accent)]",
          )}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className={cn("text-[12px] font-medium", featured ? "text-white/75" : "text-muted")}>
              {label}
            </p>
            <span
              className={cn(
                "rounded-md p-0.5",
                featured ? "text-white/45" : "text-muted/70",
              )}
              aria-hidden
              title={menuLabel}
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-0.5 text-[1.55rem] font-extrabold leading-none tracking-tight tabular-nums">
            {display}
          </p>
          <p
            className={cn(
              "mt-1.5 text-[11px] font-semibold",
              trend.tone === "up" && (featured ? "text-emerald-300" : "text-emerald-600"),
              trend.tone === "down" && (featured ? "text-rose-300" : "text-rose-600"),
              trend.tone === "flat" && (featured ? "text-white/55" : "text-muted"),
            )}
          >
            {trend.tone === "up" ? "↑ " : trend.tone === "down" ? "↓ " : "→ "}
            {trend.text}
          </p>
        </div>
      </div>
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
  const size = 132;
  const strokeWidth = 12;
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
    <div className="relative mx-auto shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="color-mix(in oklab, var(--accent) 22%, var(--border))"
          strokeWidth={strokeWidth}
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
        <p className="text-2xl font-extrabold tracking-tight tabular-nums">
          {Math.round(countedPercent)}%
        </p>
        <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">
          Occupied
        </p>
        <p className="text-[11px] text-muted">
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
  const rawMax = Math.max(...points.flatMap((p) => [p.room, p.food]), 0);
  const max = niceMax(rawMax);
  const peakIndex = points.reduce((best, point, index, list) => {
    const total = point.room + point.food;
    const bestTotal = list[best].room + list[best].food;
    return total >= bestTotal ? index : best;
  }, 0);
  const activeIndex = hover ?? (rawMax > 0 ? peakIndex : null);
  const active = activeIndex != null ? points[activeIndex] : null;
  const animateBars = play && !reduceMotion;
  const ticks = [max, max * 0.66, max * 0.33, 0];
  const dense = points.length > 10;

  return (
    <div className="relative flex min-h-[210px] flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 gap-2">
        <div className="flex w-8 shrink-0 flex-col justify-between pb-6 pt-1 text-[10px] font-semibold text-muted">
          {ticks.map((tick) => (
            <span key={tick}>{compactTick(tick)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <svg
            className="pointer-events-none absolute inset-x-0 bottom-6 top-1 h-[calc(100%-1.5rem)] w-full"
            viewBox="0 0 320 120"
            preserveAspectRatio="none"
            aria-hidden
          >
            <path
              d="M0 92 C 40 78, 70 86, 110 70 C 150 54, 180 76, 220 62 C 255 50, 285 68, 320 58 L 320 120 L 0 120 Z"
              fill="color-mix(in oklab, var(--accent) 14%, transparent)"
            />
          </svg>
          {active && activeIndex != null ? (
            <div
              className="pointer-events-none absolute top-0 z-10 rounded-md bg-[var(--text)] px-2 py-0.5 text-[10px] font-bold text-[var(--bg)] shadow"
              style={{
                left: `${((activeIndex + 0.5) / Math.max(points.length, 1)) * 100}%`,
                transform: "translateX(-50%)",
              }}
            >
              {formatRs(active.room + active.food)}
              <span className="absolute start-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-[var(--text)]" />
            </div>
          ) : null}
          <div className={cn("relative flex h-[168px] items-end", dense ? "gap-1" : "gap-2 sm:gap-3")}>
            {points.map((p, index) => {
              const roomH = Math.max(p.room > 0 ? 6 : 0, Math.round((p.room / max) * 100));
              const foodH = Math.max(p.food > 0 ? 6 : 0, Math.round((p.food / max) * 100));
              const hovered = hover === index;
              return (
                <div
                  key={`${p.label}-${index}`}
                  className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
                  onMouseEnter={() => setHover(index)}
                  onMouseLeave={() => setHover(null)}
                >
                  <div className="flex h-[148px] w-full items-end justify-center gap-0.5">
                    <motion.div
                      className={cn(
                        "origin-bottom rounded-t-[5px] bg-[var(--text)]",
                        dense ? "w-[38%] max-w-3" : "w-[42%] max-w-4",
                        hovered && "shadow-[0_0_16px_color-mix(in_oklab,var(--accent)_70%,transparent)]",
                      )}
                      style={{ height: `${roomH}%` }}
                      initial={animateBars ? { scaleY: 0 } : false}
                      animate={{ scaleY: play ? 1 : 0 }}
                      transition={{
                        duration: animateBars ? dashDurations.bars : 0,
                        delay: animateBars ? Math.min(index, 12) * 0.04 : 0,
                        ease: DASH_EASE,
                      }}
                      title={`Rooms ${formatRs(p.room)}`}
                    />
                    <motion.div
                      className={cn(
                        "origin-bottom rounded-t-[5px] bg-[var(--accent)]",
                        dense ? "w-[38%] max-w-3" : "w-[42%] max-w-4",
                        hovered && "shadow-[0_0_16px_color-mix(in_oklab,var(--accent)_80%,transparent)]",
                      )}
                      style={{ height: `${foodH}%` }}
                      initial={animateBars ? { scaleY: 0 } : false}
                      animate={{ scaleY: play ? 1 : 0 }}
                      transition={{
                        duration: animateBars ? dashDurations.bars : 0,
                        delay: animateBars ? Math.min(index, 12) * 0.04 + 0.03 : 0,
                        ease: DASH_EASE,
                      }}
                      title={`Food ${formatRs(p.food)}`}
                    />
                  </div>
                  {!dense || index % 3 === 0 || index === points.length - 1 ? (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                      {p.label}
                    </span>
                  ) : (
                    <span className="h-[14px]" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--text)]" /> Rooms
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--accent)]" /> Food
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
  const h = 128;
  const max = Math.max(...seriesA, ...seriesB, 1);
  const animateLines = play && !reduceMotion;

  const pointsA = useMemo(
    () =>
      seriesA.map((v, i) => {
        const x = seriesA.length <= 1 ? 0 : (i / (seriesA.length - 1)) * w;
        const y = h - (v / max) * (h - 18) - 8;
        return { x, y };
      }),
    [seriesA, max],
  );
  const pointsB = useMemo(
    () =>
      seriesB.map((v, i) => {
        const x = seriesB.length <= 1 ? 0 : (i / (seriesB.length - 1)) * w;
        const y = h - (v / max) * (h - 18) - 8;
        return { x, y };
      }),
    [seriesB, max],
  );
  const linePath = useMemo(() => {
    const toPath = (points: { x: number; y: number }[]) =>
      points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
    return { a: toPath(pointsA), b: toPath(pointsB) };
  }, [pointsA, pointsB]);

  const areaPath = (points: { x: number; y: number }[]) => {
    if (!points.length) return "";
    const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
    return `${line} L ${w} ${h} L 0 ${h} Z`;
  };

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[132px] w-full" preserveAspectRatio="none">
      <motion.path
        d={areaPath(pointsA)}
        fill="color-mix(in oklab, var(--text) 12%, transparent)"
        initial={animateLines ? { opacity: 0 } : false}
        animate={{ opacity: play ? 1 : 0 }}
        transition={{ duration: animateLines ? 0.8 : 0, delay: animateLines ? 0.35 : 0 }}
      />
      <motion.path
        d={areaPath(pointsB)}
        fill="color-mix(in oklab, var(--accent) 26%, transparent)"
        initial={animateLines ? { opacity: 0 } : false}
        animate={{ opacity: play ? 1 : 0 }}
        transition={{ duration: animateLines ? 0.8 : 0, delay: animateLines ? 0.45 : 0 }}
      />
      <motion.path
        d={linePath.a}
        fill="none"
        stroke="var(--text)"
        strokeWidth="2.4"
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
        strokeWidth="2.4"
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
      {pointsA.map((p, i) => (
        <circle key={`a-${i}`} cx={p.x} cy={p.y} r="3.2" fill="var(--text)" />
      ))}
      {pointsB.map((p, i) => (
        <circle key={`b-${i}`} cx={p.x} cy={p.y} r="3.2" fill="var(--accent)" />
      ))}
    </svg>
  );
}

export function DashEmpty({
  kind,
  message,
}: {
  kind: "arrivals" | "duties" | "orders";
  message: string;
}) {
  return (
    <div className="relative flex min-h-[118px] flex-1 items-center justify-center overflow-hidden rounded-xl bg-[color-mix(in_oklab,var(--accent-soft)_70%,transparent)] px-4 py-4">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 opacity-70">
        <svg viewBox="0 0 320 48" className="h-full w-full" preserveAspectRatio="none" aria-hidden>
          <path
            d="M0 30 C 50 18, 90 36, 140 24 C 190 12, 230 32, 320 20 L 320 48 L 0 48 Z"
            fill="color-mix(in oklab, var(--accent) 16%, transparent)"
          />
        </svg>
      </div>
      <div className="relative z-10 flex flex-col items-center gap-2 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--accent)] shadow-sm">
          {kind === "arrivals" ? (
            <CalendarDays className="h-5 w-5" />
          ) : kind === "duties" ? (
            <ClipboardList className="h-5 w-5" />
          ) : (
            <BedDouble className="h-5 w-5" />
          )}
        </span>
        <p className="text-sm text-muted">{message}</p>
      </div>
    </div>
  );
}
