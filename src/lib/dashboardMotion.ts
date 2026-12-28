export const DASH_EASE = [0.22, 1, 0.36, 1] as const;

export const dashDurations = {
  page: 0.5,
  kpi: 0.4,
  count: 1.2,
  bars: 0.9,
  lines: 1.2,
  occupancy: 1,
  orders: 0.35,
  hover: 0.2,
  press: 0.15,
} as const;

export const dashPage = {
  hidden: { opacity: 0, y: 14 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: dashDurations.page, ease: DASH_EASE },
  },
};

export const dashKpiList = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.08, delayChildren: 0.04 },
  },
};

export const dashKpiItem = {
  hidden: { opacity: 0, y: 20, scale: 0.96 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: dashDurations.kpi, ease: DASH_EASE },
  },
};

export const dashSection = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: DASH_EASE },
  },
};

export const dashSectionList = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.08, delayChildren: 0.12 },
  },
};
