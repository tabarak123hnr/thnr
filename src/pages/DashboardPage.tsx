import {
  Activity,
  ArrowRight,
  BarChart3,
  BedDouble,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Eye,
  LogOut,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AreaSpark,
  DashCard,
  DashEmpty,
  DashHead,
  GroupedBarChart,
  MetricCard,
  OccupancyDonut,
} from "../components/dashboard/DashboardWidgets";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { useApp } from "../context/app-context";
import { useAuth } from "../context/auth-context";
import { formatNotificationAge } from "../lib/buildNotifications";
import {
  dashDurations,
  dashKpiItem,
  dashKpiList,
  dashPage,
  dashSection,
  dashSectionList,
} from "../lib/dashboardMotion";
import { todayIsoDate } from "../lib/dutyPerformance";
import { cn, formatAge, formatRs } from "../lib/utils";
import { subscribeBookingRequests } from "../services/bookingRequests";
import { subscribeCheckIns, type CheckInRecord } from "../services/checkIns";
import { subscribeDuties, type DutyAssignment, type DutyStatus } from "../services/duties";
import { subscribeOrders, type FoodOrder } from "../services/orders";
import { subscribeRooms, type HotelRoom } from "../services/rooms";
import type { BookingRequest } from "../types/bookingRequest";

type RangeMode = "7" | "30" | "custom";

function tsMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === "string" || typeof value === "number") {
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof value === "object" && value !== null && "toDate" in value) {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof value === "object" && value !== null && "seconds" in value) {
    return Number((value as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

function startOfDayMs(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function isSameCalendarDay(isoOrMs: string | number, dayStart: number) {
  const t = typeof isoOrMs === "number" ? isoOrMs : new Date(isoOrMs).getTime();
  if (Number.isNaN(t) || !t) return false;
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() === dayStart;
}

function toIsoDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function eachDay(from: Date, to: Date) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  const days: Date[] = [];
  for (let d = start; d.getTime() <= end.getTime(); d = addDays(d, 1)) {
    days.push(d);
    if (days.length > 62) break;
  }
  return days;
}

function formatRangeLabel(from: Date, to: Date) {
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
  return `${from.toLocaleDateString(undefined, opts)} – ${to.toLocaleDateString(undefined, opts)}`;
}

function formatShortWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });
}

function pctChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 100);
}

function trendFrom(delta: number, suffix: string) {
  const tone = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
  return { text: `${Math.abs(delta)}% ${suffix}`, tone } as const;
}

const dutyStatusTone: Record<DutyStatus, "gold" | "info" | "success" | "danger" | "muted"> = {
  scheduled: "gold",
  in_progress: "info",
  completed: "success",
  missed: "danger",
  cancelled: "muted",
};

const dutyStatusLabel: Record<DutyStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  missed: "Missed",
  cancelled: "Cancelled",
};

const dutyStatusOrder: Record<DutyStatus, number> = {
  in_progress: 0,
  scheduled: 1,
  missed: 2,
  completed: 3,
  cancelled: 4,
};

function MonthCalendar({
  arrivalDays,
  departureDays,
  monthDate,
  onPrev,
  onNext,
}: {
  arrivalDays: Set<number>;
  departureDays: Set<number>;
  monthDate: Date;
  onPrev: () => void;
  onNext: () => void;
}) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const now = new Date();
  const today = now.getDate();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  return (
    <div className="w-full shrink-0 lg:w-[168px]">
      <div className="mb-1.5 flex items-center justify-between">
        <button
          type="button"
          onClick={onPrev}
          className="rounded-md p-0.5 text-muted hover:bg-accent-soft hover:text-app"
          aria-label="Previous month"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <p className="text-[11px] font-bold uppercase tracking-wide">
          {monthDate.toLocaleString(undefined, { month: "short", year: "numeric" })}
        </p>
        <button
          type="button"
          onClick={onNext}
          className="rounded-md p-0.5 text-muted hover:bg-accent-soft hover:text-app"
          aria-label="Next month"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-muted">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={`${d}-${i}`}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-0.5">
        {cells.map((day, idx) => {
          if (day == null) return <span key={`e-${idx}`} />;
          const isArrival = arrivalDays.has(day);
          const isDeparture = departureDays.has(day);
          const isToday = isCurrentMonth && day === today;
          return (
            <span
              key={day}
              className={cn(
                "flex h-6 items-center justify-center rounded-md text-[11px] font-semibold tabular-nums",
                isToday && "bg-[var(--accent)] text-[var(--accent-text)]",
                !isToday && isArrival && "bg-accent-soft text-[var(--accent)]",
                !isToday && !isArrival && isDeparture && "bg-[var(--text)] text-[var(--bg)]",
                !isToday && !isArrival && !isDeparture && "text-muted",
              )}
            >
              {day}
            </span>
          );
        })}
      </div>
      <div className="mt-2 flex gap-3 text-[10px] text-muted">
        <p className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-[var(--accent)]" /> Arrivals
        </p>
        <p className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-[var(--text)]" /> Departures
        </p>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { t, language } = useApp();
  const { profile, user } = useAuth();
  const reduceMotion = useReducedMotion();
  const [ordersIntro, setOrdersIntro] = useState(true);
  const [chartsReady, setChartsReady] = useState(false);
  const [rangeMode, setRangeMode] = useState<RangeMode>("7");
  const [customFrom, setCustomFrom] = useState(() => toIsoDate(addDays(new Date(), -6)));
  const [customTo, setCustomTo] = useState(() => toIsoDate(new Date()));
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());

  const [rooms, setRooms] = useState<HotelRoom[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInRecord[]>([]);
  const [orders, setOrders] = useState<FoodOrder[]>([]);
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [duties, setDuties] = useState<DutyAssignment[]>([]);
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    const a = subscribeRooms(setRooms);
    const b = subscribeCheckIns(setCheckIns);
    const c = subscribeOrders(setOrders);
    const d = subscribeBookingRequests(setBookings);
    const f = subscribeDuties(setDuties);
    return () => {
      a();
      b();
      c();
      d();
      f();
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const readyId = window.setTimeout(() => setChartsReady(true), 220);
    const introId = window.setTimeout(() => {
      setOrdersIntro(false);
    }, 900);
    return () => {
      window.clearTimeout(readyId);
      window.clearTimeout(introId);
    };
  }, []);

  const dayStart = startOfDayMs();
  const yesterdayStart = startOfDayMs(addDays(new Date(), -1));
  const nowMs = tick;
  const firstName =
    (profile?.name || user?.displayName || user?.email?.split("@")[0] || "there")
      .trim()
      .split(/\s+/)[0] || "there";

  const range = useMemo(() => {
    const today = new Date();
    if (rangeMode === "30") {
      return { from: addDays(today, -29), to: today };
    }
    if (rangeMode === "custom") {
      const from = parseIsoDate(customFrom);
      const to = parseIsoDate(customTo);
      return from.getTime() <= to.getTime() ? { from, to } : { from: to, to: from };
    }
    return { from: addDays(today, -6), to: today };
  }, [rangeMode, customFrom, customTo]);

  const inHouse = useMemo(
    () => checkIns.filter((c) => c.status === "checked_in"),
    [checkIns],
  );

  const kpis = useMemo(() => {
    const arrivingOn = (start: number) =>
      bookings.filter(
        (b) =>
          (b.status === "pending" ||
            b.status === "confirmed" ||
            b.status === "reserved") &&
          isSameCalendarDay(b.checkInAt, start),
      ).length;

    const departingOn = (start: number) =>
      inHouse.filter((c) => isSameCalendarDay(c.checkOutAt, start)).length +
      checkIns.filter(
        (c) =>
          c.status === "checked_out" &&
          isSameCalendarDay(tsMs(c.checkedOutAt) || c.checkOutAt, start),
      ).length;

    const occupied = rooms.filter(
      (r) => r.status === "occupied" || Boolean(r.guest),
    ).length;

    return {
      arriving: arrivingOn(dayStart),
      arrivingYesterday: arrivingOn(yesterdayStart),
      departing: inHouse.filter((c) => isSameCalendarDay(c.checkOutAt, dayStart)).length,
      departingYesterday: departingOn(yesterdayStart),
      departingOverdue: inHouse.filter((c) => {
        const due = new Date(c.checkOutAt).getTime();
        return !Number.isNaN(due) && due <= nowMs;
      }).length,
      occupied,
      totalRooms: rooms.length,
    };
  }, [bookings, inHouse, checkIns, rooms, dayStart, yesterdayStart, nowMs]);

  const liveOrders = useMemo(() => {
    void tick;
    return orders
      .filter((o) => o.status === "pending")
      .sort((a, b) => tsMs(a.createdAt) - tsMs(b.createdAt))
      .slice(0, 5)
      .map((o) => {
        const placed = tsMs(o.createdAt) || nowMs;
        const ageMinutes = Math.max(0, Math.floor((nowMs - placed) / 60000));
        return { ...o, ageMinutes };
      });
  }, [orders, tick, nowMs]);

  const dirtyRooms = useMemo(() => {
    void tick;
    return rooms
      .filter((r) => r.cleaningStatus === "dirty")
      .slice(0, 4)
      .map((r) => ({
        id: r.id,
        title: `Dirty room · ${r.number}`,
        detail: r.guest?.name
          ? `Still dirty · guest ${r.guest.name}`
          : "Needs housekeeping after checkout",
        age: formatNotificationAge(tsMs(r.updatedAt) || nowMs, nowMs),
      }));
  }, [rooms, tick, nowMs]);

  const arrivalsToday = useMemo(() => {
    return bookings
      .filter(
        (b) =>
          (b.status === "pending" ||
            b.status === "confirmed" ||
            b.status === "reserved") &&
          isSameCalendarDay(b.checkInAt, dayStart),
      )
      .sort(
        (a, b) =>
          new Date(a.checkInAt).getTime() - new Date(b.checkInAt).getTime(),
      );
  }, [bookings, dayStart]);

  const revenueForDay = (start: number) => {
    const food = orders
      .filter((o) => isSameCalendarDay(tsMs(o.createdAt), start))
      .reduce((s, o) => s + (o.amount || 0), 0);
    const room = checkIns
      .filter(
        (c) =>
          c.status === "checked_out" &&
          isSameCalendarDay(tsMs(c.checkedOutAt) || c.checkOutAt, start),
      )
      .reduce((s, c) => s + Math.max(0, Number(c.roomCharges) || 0), 0);
    return room + food;
  };

  const revenueToday = revenueForDay(dayStart);
  const revenueYesterday = revenueForDay(yesterdayStart);

  const rangeSeries = useMemo(() => {
    return eachDay(range.from, range.to).map((d) => {
      const start = startOfDayMs(d);
      const span = eachDay(range.from, range.to).length;
      const label =
        span > 10
          ? String(d.getDate())
          : d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 3);
      const room = checkIns
        .filter(
          (c) =>
            c.status === "checked_out" &&
            isSameCalendarDay(tsMs(c.checkedOutAt) || c.checkOutAt, start),
        )
        .reduce((s, c) => s + Math.max(0, Number(c.roomCharges) || 0), 0);
      const food = orders
        .filter((o) => isSameCalendarDay(tsMs(o.createdAt), start))
        .reduce((s, o) => s + Math.max(0, o.amount || 0), 0);
      const checkouts = checkIns.filter(
        (c) =>
          c.status === "checked_out" &&
          isSameCalendarDay(tsMs(c.checkedOutAt) || c.checkOutAt, start),
      ).length;
      const orderCount = orders.filter((o) =>
        isSameCalendarDay(tsMs(o.createdAt), start),
      ).length;
      return { label, room, food, checkouts, orderCount, iso: toIsoDate(d) };
    });
  }, [checkIns, orders, range.from, range.to]);

  const calendarMarks = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const arrivalDays = new Set<number>();
    const departureDays = new Set<number>();

    for (const b of bookings) {
      if (
        b.status !== "pending" &&
        b.status !== "confirmed" &&
        b.status !== "reserved"
      ) {
        continue;
      }
      const d = new Date(b.checkInAt);
      if (d.getFullYear() === year && d.getMonth() === month) {
        arrivalDays.add(d.getDate());
      }
    }
    for (const c of checkIns) {
      if (c.status !== "checked_in") continue;
      const d = new Date(c.checkOutAt);
      if (d.getFullYear() === year && d.getMonth() === month) {
        departureDays.add(d.getDate());
      }
    }
    return { arrivalDays, departureDays };
  }, [bookings, checkIns, calendarMonth]);

  const todaysDuties = useMemo(() => {
    const today = todayIsoDate();
    return duties
      .filter((d) => d.date === today && d.status !== "cancelled")
      .sort((a, b) => {
        const byStatus = dutyStatusOrder[a.status] - dutyStatusOrder[b.status];
        if (byStatus !== 0) return byStatus;
        const byName = (a.assigneeName || "zzz").localeCompare(b.assigneeName || "zzz");
        if (byName !== 0) return byName;
        return a.title.localeCompare(b.title);
      })
      .slice(0, 6);
  }, [duties]);

  const roomImage = useMemo(() => {
    const map = new Map<string, string>();
    for (const room of rooms) {
      if (room.images?.[0]) map.set(room.number, room.images[0]);
    }
    return map;
  }, [rooms]);

  const occPct =
    kpis.totalRooms > 0
      ? Math.round((kpis.occupied / kpis.totalRooms) * 100)
      : 0;

  const orderSlide = language === "ur" ? -24 : 24;
  const playCharts = chartsReady || Boolean(reduceMotion);

  return (
    <motion.div
      className="dash-root space-y-3"
      variants={dashPage}
      initial={reduceMotion ? false : "hidden"}
      animate="show"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
            {t.dashWelcome.replace("{name}", firstName)}
          </h1>
          <p className="mt-0.5 text-sm text-muted">{t.dashWelcomeSub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-app bg-elevated px-3 text-xs font-semibold">
            <CalendarDays className="h-3.5 w-3.5 text-muted" />
            <span className="whitespace-nowrap">{formatRangeLabel(range.from, range.to)}</span>
          </label>
          <Link to="/check-in">
            <Button variant="gold" className="dash-press">
              <BedDouble className="h-4 w-4" />
              {t.newCheckIn}
            </Button>
          </Link>
          <a
            href="https://hoteleye.punjab.gov.pk/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button variant="secondary" className="dash-press">
              <Eye className="h-4 w-4" />
              Hotel Eye
            </Button>
          </a>
        </div>
      </div>

      <motion.div
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        variants={dashKpiList}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
      >
        <motion.div variants={dashKpiItem}>
          <MetricCard
            featured
            label={t.revenueToday}
            value={revenueToday}
            formatValue={(n) => formatRs(n, t.common.rs)}
            trend={trendFrom(pctChange(revenueToday, revenueYesterday), t.vsYesterday)}
            icon={<Wallet className="h-4 w-4" />}
            menuLabel={t.revenueToday}
          />
        </motion.div>
        <motion.div variants={dashKpiItem}>
          <MetricCard
            label={t.arriving}
            value={kpis.arriving}
            trend={trendFrom(pctChange(kpis.arriving, kpis.arrivingYesterday), t.vsYesterday)}
            icon={<Users className="h-4 w-4" />}
            menuLabel={t.arriving}
          />
        </motion.div>
        <motion.div variants={dashKpiItem}>
          <MetricCard
            label={t.occupied}
            value={kpis.occupied}
            formatValue={(n) =>
              kpis.totalRooms ? `${n}/${kpis.totalRooms}` : String(n)
            }
            trend={{ text: `${occPct}% ${t.occupancyWord}`, tone: "flat" }}
            icon={<DoorOpen className="h-4 w-4" />}
            menuLabel={t.occupied}
          />
        </motion.div>
        <motion.div variants={dashKpiItem}>
          <MetricCard
            label={t.departing}
            value={kpis.departing}
            trend={trendFrom(
              pctChange(kpis.departing, kpis.departingYesterday),
              kpis.departingOverdue ? `${kpis.departingOverdue} ${t.overdue}` : t.vsYesterday,
            )}
            icon={<LogOut className="h-4 w-4" />}
            menuLabel={t.departing}
          />
        </motion.div>
      </motion.div>

      <motion.div
        className="grid gap-3 xl:grid-cols-[1.55fr_1fr]"
        variants={dashSectionList}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
      >
        <motion.div variants={dashSection} className="min-h-0">
          <DashCard>
            <DashHead
              title={t.results}
              icon={<BarChart3 className="h-4 w-4" />}
              action={
                <div className="flex rounded-full bg-app p-0.5 text-[11px] font-bold">
                  {(["7", "30", "custom"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setRangeMode(mode)}
                      className={cn(
                        "rounded-full px-2.5 py-1",
                        rangeMode === mode
                          ? "bg-[var(--accent)] text-[var(--accent-text)]"
                          : "text-muted hover:text-app",
                      )}
                    >
                      {mode === "7" ? t.days7 : mode === "30" ? t.days30 : t.customRange}
                    </button>
                  ))}
                </div>
              }
            />
            <p className="-mt-1 mb-2 text-xs text-muted">{t.resultsSub}</p>
            {rangeMode === "custom" ? (
              <div className="mb-2 flex flex-wrap gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-8 rounded-lg border border-app bg-elevated px-2 text-xs"
                />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-8 rounded-lg border border-app bg-elevated px-2 text-xs"
                />
              </div>
            ) : null}
            <GroupedBarChart points={rangeSeries} play={playCharts} />
          </DashCard>
        </motion.div>

        <motion.div variants={dashSection}>
          <DashCard>
            <DashHead
              title={t.occupied}
              icon={<Users className="h-4 w-4" />}
              badge={<Badge tone="success" className="dash-badge-pulse">{t.live}</Badge>}
              action={
                <Link
                  to="/rooms"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-app"
                >
                  {t.viewDetails}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="flex min-h-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <OccupancyDonut
                percent={occPct}
                occupied={kpis.occupied}
                total={kpis.totalRooms}
              />
              <ul className="min-w-0 flex-1 space-y-2">
                {dirtyRooms.length === 0 ? (
                  <li className="text-sm text-muted">{t.dashNothingUrgent}</li>
                ) : (
                  dirtyRooms.map((item) => (
                    <li key={item.id}>
                      <Link to="/housekeeping" className="flex items-start gap-2 hover:opacity-90">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-[var(--accent)]">
                          <Sparkles className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold">{item.title}</p>
                          <p className="truncate text-[11px] text-muted">{item.detail}</p>
                        </div>
                        <span className="shrink-0 text-[10px] text-muted">{item.age}</span>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </div>
            <Link to="/housekeeping" className="mt-3">
              <Button variant="gold" className="dash-gold-btn dash-press w-full">
                {t.checkNow}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </DashCard>
        </motion.div>
      </motion.div>

      <motion.div
        className="grid gap-3 xl:grid-cols-[1.55fr_1fr]"
        variants={dashSectionList}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
      >
        <motion.div variants={dashSection}>
          <DashCard>
            <DashHead
              title={t.activity}
              icon={<Activity className="h-4 w-4" />}
              action={
                <div className="flex flex-wrap gap-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--text)]" /> {t.checkouts}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" /> {t.ordersWord}
                  </span>
                </div>
              }
            />
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
              <div className="min-w-0 flex-1">
                <AreaSpark
                  seriesA={rangeSeries.map((d) => d.checkouts)}
                  seriesB={rangeSeries.map((d) => d.orderCount)}
                  play={playCharts}
                />
                <div className="mt-1 flex justify-between text-[10px] font-semibold uppercase tracking-wide text-muted">
                  {rangeSeries.map((d, i) =>
                    rangeSeries.length > 10 && i % 3 !== 0 && i !== rangeSeries.length - 1 ? (
                      <span key={d.iso} />
                    ) : (
                      <span key={d.iso}>{d.label}</span>
                    ),
                  )}
                </div>
              </div>
              <MonthCalendar
                arrivalDays={calendarMarks.arrivalDays}
                departureDays={calendarMarks.departureDays}
                monthDate={calendarMonth}
                onPrev={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                  )
                }
                onNext={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
                  )
                }
              />
            </div>
          </DashCard>
        </motion.div>

        <motion.div variants={dashSection}>
          <DashCard>
            <DashHead
              title={t.liveOrders}
              icon={<UtensilsCrossed className="h-4 w-4" />}
              action={
                <Link
                  to="/orders"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-app"
                >
                  {t.viewAll}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {liveOrders.length === 0 ? (
              <DashEmpty kind="orders" message={t.dashNoOrders} />
            ) : (
              <ul className="space-y-2">
                <AnimatePresence initial={!reduceMotion}>
                  {liveOrders.map((order, index) => {
                    const late = order.ageMinutes >= 12;
                    const image = roomImage.get(order.roomNumber);
                    return (
                      <motion.li
                        key={order.id}
                        layout={!reduceMotion}
                        initial={reduceMotion ? false : { opacity: 0, x: orderSlide }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={reduceMotion ? undefined : { opacity: 0, x: orderSlide }}
                        transition={{
                          duration: dashDurations.orders,
                          delay: !reduceMotion && ordersIntro ? index * 0.07 : 0,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="flex items-center gap-2.5 rounded-xl border border-app bg-app px-2 py-2"
                      >
                        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-accent-soft">
                          {image ? (
                            <img src={image} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[var(--accent)]">
                              <BedDouble className="h-4 w-4" />
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold">
                            {order.token}{" "}
                            <span className="font-medium text-muted">
                              · Room {order.roomNumber}
                            </span>
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {order.items
                              .map(
                                (i) =>
                                  `${i.qty}× ${
                                    language === "ur" && i.nameUr ? i.nameUr : i.name
                                  }`,
                              )
                              .join(", ")}
                          </p>
                        </div>
                        <div className="shrink-0 text-end">
                          <Badge
                            tone={
                              late
                                ? "danger"
                                : order.paymentStatus === "due"
                                  ? "warning"
                                  : "info"
                            }
                            className={late ? "dash-badge-pulse" : undefined}
                          >
                            {late ? t.late : t.pending}
                          </Badge>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {formatAge(order.ageMinutes)}
                          </p>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </DashCard>
        </motion.div>
      </motion.div>

      <motion.div
        className="grid gap-3 lg:grid-cols-2"
        variants={dashSectionList}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
      >
        <motion.div variants={dashSection}>
          <DashCard>
            <DashHead
              title={t.arrivingToday}
              icon={<CalendarDays className="h-4 w-4" />}
              action={
                <Link
                  to="/booking-requests"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-app"
                >
                  {t.viewAll}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {arrivalsToday.length === 0 ? (
              <DashEmpty kind="arrivals" message={t.noArrivals} />
            ) : (
              <ul className="space-y-2">
                {arrivalsToday.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-app bg-app px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{b.guestName}</p>
                      <p className="text-xs text-muted">
                        Room {b.roomNumber} · {formatShortWhen(b.checkInAt)}
                      </p>
                    </div>
                    <Badge
                      tone={
                        b.status === "pending"
                          ? "warning"
                          : b.status === "reserved" || b.status === "confirmed"
                            ? "info"
                            : "muted"
                      }
                    >
                      {b.status === "pending"
                        ? t.pending
                        : b.status === "reserved" || b.status === "confirmed"
                          ? "Reserved"
                          : b.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </DashCard>
        </motion.div>

        <motion.div variants={dashSection}>
          <DashCard>
            <DashHead
              title={t.liveDutyRoster}
              icon={<Star className="h-4 w-4" />}
              badge={
                todaysDuties.length ? (
                  <Badge tone="gold">{todaysDuties.length}</Badge>
                ) : undefined
              }
              action={
                <Link
                  to="/duties-roster"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-app"
                >
                  {t.viewAll}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {todaysDuties.length === 0 ? (
              <DashEmpty kind="duties" message={t.noDutiesToday} />
            ) : (
              <ul className="space-y-2">
                {todaysDuties.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-app bg-app px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{row.title}</p>
                      <p className="text-xs text-muted">
                        {row.assigneeName || t.unassigned} · {row.shift}
                      </p>
                    </div>
                    <Badge
                      tone={dutyStatusTone[row.status]}
                      className={row.status === "in_progress" ? "dash-badge-pulse" : undefined}
                    >
                      {dutyStatusLabel[row.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </DashCard>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
