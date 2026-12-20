import axios from 'axios';

export type Risk = 'Active' | 'Need attention' | 'At risk';
export type Signal = { key: string; label: string; value: number };
export type Weekly = { attended: number[]; scheduled: number[] };

export type Customer = {
  id: string;
  name?: string;
  packageType: string;
  coachId: string;
  personalTraining: boolean;
  preferredVisitsPerWeek: number;
  attendanceRate: number;
  recentAttendanceRate: number;
  attendanceTrend: number;
  attendedSessions: number;
  missedSessions: number;
  visitFrequency: number;
  maxConsecutiveAbsences: number;
  daysSinceLastVisit: number;
  packageUsageRatio: number;
  daysToPackageExpiry: number;
  renewalCount: number;
  rescheduleCount: number;
  rescheduleRate: number;
  adminContactCount: number;
  noResponseCount: number;
  probability: number;
  ruleScore: number;
  risk: Risk;
  signals: Signal[];
  weekly: Weekly;
  updatedAt?: string;
};

export type Dataset = {
  meta: {
    cutoff: string;
    horizon: string;
    totalCustomers: number;
    scoring: string;
    modelName: string;
    modelMetrics: Record<string, number>;
    thresholds: { activeBelow: number; atRiskAbove: number };
    weekly: { labels: string[]; attendance: number[]; reschedules: number[] };
    updatedAt?: string;
  };
  customers: Customer[];
  drafts?: Record<string, string>;
  reviewed?: Record<string, boolean>;
  coaches?: string[];
  apiConnected?: boolean;
};

export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

export const apiClient = axios.create({
  baseURL: API_BASE_URL || undefined,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
  withCredentials: true,
});

export type SessionUser = { username: string };

export async function fetchMeApi(): Promise<SessionUser> {
  const response = await apiClient.get<{ user: SessionUser }>('/api/v1/auth/me');
  return response.data.user;
}

export async function loginApi(username: string, password: string): Promise<SessionUser> {
  const response = await apiClient.post<{ user: SessionUser }>('/api/v1/auth/login', { username, password });
  return response.data.user;
}

export async function logoutApi(): Promise<void> {
  await apiClient.post('/api/v1/auth/logout');
}

apiClient.interceptors.response.use(undefined, (error) => {
  const url = String(error?.config?.url ?? '');
  if (error?.response?.status === 401 && !url.endsWith('/auth/login') && !url.endsWith('/auth/me')) {
    window.dispatchEvent(new Event('auth-expired'));
  }
  return Promise.reject(error);
});

export function extractApiError(err: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    if (err.message) return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export const RISKS: Risk[] = ['At risk', 'Need attention', 'Active'];
export const PACKAGES = ['Monthly', 'Quarterly', 'Annual'];

export type Theme = 'system' | 'light' | 'dark';

/** Applies a theme override; `system` removes the stored value. */
export function applyTheme(theme: Theme) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  try {
    if (theme === 'system') localStorage.removeItem('color-scheme');
    else localStorage.setItem('color-scheme', theme);
  } catch {
    // Storage can be blocked; the theme still applies for this page load.
  }
  if (meta) meta.content = theme === 'system' ? 'light dark' : theme;
}

export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem('color-scheme');
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const pct = (value: number) => `${Math.round(value * 100)}%`;
export const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

/** Trend points for the sparkline: weekly attendance share, oldest first. */
export const weeklyRate = (customer: Customer) =>
  customer.weekly.scheduled.map((total, i) => ratio(customer.weekly.attended[i], total));

export async function loadDataset(): Promise<Dataset> {
  const response = await apiClient.get<Dataset>('/api/v1/dataset', API_BASE_URL ? undefined : { timeout: 3000 });
  if (!response.data || !Array.isArray(response.data.customers)) {
    throw new Error('API returned an unexpected dataset.');
  }
  return { ...response.data, apiConnected: true };
}

export function draftFor(customer: Customer): string {
  const first = customer.signals[0]?.label.toLowerCase() ?? 'a few attendance signals';
  return [
    `Hi,`,
    ``,
    `We noticed your attendance is at ${pct(customer.attendanceRate)} (${pct(customer.recentAttendanceRate)} over the last 30 days), and it has been ${customer.daysSinceLastVisit} days since your last visit. You have used ${pct(customer.packageUsageRatio)} of your ${customer.packageType.toLowerCase()} package, which ends in ${customer.daysToPackageExpiry} days.`,
    ``,
    `The main thing on our radar: ${first}. Would a different time slot or a shorter session help you get back into your routine? Your coach (${customer.coachId}) can adjust the plan with you.`,
  ].join('\n');
}

export type NewCustomerInput = {
  id: string;
  name: string;
  coachId: string;
  packageType: string;
  personalTraining: boolean;
  preferredVisitsPerWeek: number;
  attendedSessions: number;
  missedSessions: number;
  recentAttendancePct: number;
  daysSinceLastVisit: number;
  maxConsecutiveAbsences: number;
  packageUsagePct: number;
  daysToPackageExpiry: number;
  renewalCount: number;
  rescheduleCount: number;
  adminContactCount: number;
  noResponseCount: number;
};

const ADDED_CUSTOMERS_KEY = 'gymnasyum-added-customers';
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

export function buildCustomer(
  input: NewCustomerInput,
  thresholds = { activeBelow: 0.5, atRiskAbove: 0.75 },
): Customer {
  const attendedSessions = Math.max(0, Math.round(input.attendedSessions));
  const missedSessions = Math.max(0, Math.round(input.missedSessions));
  const totalSessions = attendedSessions + missedSessions;
  const preferredVisitsPerWeek = Math.max(1, Math.round(input.preferredVisitsPerWeek));
  const attendanceRate = totalSessions > 0 ? round3(attendedSessions / totalSessions) : 0;
  const recentAttendanceRate = round3(clamp(input.recentAttendancePct / 100, 0, 1));
  const attendanceTrend = round3(recentAttendanceRate - attendanceRate);
  const packageUsageRatio = round3(clamp(input.packageUsagePct / 100, 0, 1));
  const rescheduleCount = Math.max(0, Math.round(input.rescheduleCount));
  const rescheduleRate = totalSessions > 0 ? round3(rescheduleCount / totalSessions) : 0;
  const maxConsecutiveAbsences = Math.max(0, Math.round(input.maxConsecutiveAbsences));
  const daysSinceLastVisit = Math.max(0, Math.round(input.daysSinceLastVisit));
  const daysToPackageExpiry = Math.max(0, Math.round(input.daysToPackageExpiry));
  const renewalCount = Math.max(0, Math.round(input.renewalCount));
  const adminContactCount = Math.max(0, Math.round(input.adminContactCount));
  const noResponseCount = Math.max(0, Math.round(input.noResponseCount));
  const visitFrequency = round3(attendedSessions / 12);

  const signals: Signal[] = [];
  if (attendanceRate < 0.6) signals.push({ key: 'low_attendance', label: 'Attendance below 60%', value: attendanceRate });
  if (recentAttendanceRate < 0.6) signals.push({ key: 'low_recent_attendance', label: 'Recent attendance below 60%', value: recentAttendanceRate });
  if (attendanceTrend < 0) signals.push({ key: 'negative_trend', label: 'Attendance trend is negative', value: attendanceTrend });
  if (maxConsecutiveAbsences >= 3) signals.push({ key: 'absence_streak', label: '3+ consecutive absences', value: maxConsecutiveAbsences });
  if (daysSinceLastVisit >= 7) signals.push({ key: 'no_recent_visit', label: 'No visit for 7+ days', value: daysSinceLastVisit });
  if (packageUsageRatio < 0.45) signals.push({ key: 'low_package_usage', label: 'Package usage below 45%', value: packageUsageRatio });
  if (rescheduleRate > 0.08) signals.push({ key: 'high_reschedule', label: 'Reschedule rate above 8%', value: rescheduleRate });
  if (adminContactCount >= 3) signals.push({ key: 'many_admin_contacts', label: '3+ admin contacts', value: adminContactCount });

  const ruleScore = signals.length;
  const expiryBoost = daysToPackageExpiry <= 7 && packageUsageRatio < 0.45 ? 0.08 : 0;
  const noResponseBoost = noResponseCount >= 2 ? 0.05 : 0;
  const probability = round3(clamp(0.18 + ruleScore * 0.11 + expiryBoost + noResponseBoost, 0.05, 0.99));
  const risk: Risk =
    probability >= thresholds.atRiskAbove
      ? 'At risk'
      : probability >= thresholds.activeBelow
        ? 'Need attention'
        : 'Active';

  const scheduled = Array.from({ length: 6 }, () => preferredVisitsPerWeek);
  const attended = scheduled.map((sched, i) => {
    const t = i / 5;
    const rate = attendanceRate * (1 - t) + recentAttendanceRate * t;
    return clamp(Math.round(sched * rate), 0, sched);
  });

  return {
    id: input.id.trim().toUpperCase(),
    name: input.name.trim(),
    packageType: input.packageType,
    coachId: input.coachId.trim().toUpperCase(),
    personalTraining: input.personalTraining,
    preferredVisitsPerWeek,
    attendanceRate,
    recentAttendanceRate,
    attendanceTrend,
    attendedSessions,
    missedSessions,
    visitFrequency,
    maxConsecutiveAbsences,
    daysSinceLastVisit,
    packageUsageRatio,
    daysToPackageExpiry,
    renewalCount,
    rescheduleCount,
    rescheduleRate,
    adminContactCount,
    noResponseCount,
    probability,
    ruleScore,
    risk,
    signals,
    weekly: { attended, scheduled },
  };
}

export function nextCustomerId(customers: Customer[]): string {
  let max = 0;
  for (const c of customers) {
    const match = /^CUST-(\d+)$/i.exec(c.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `CUST-${String(max + 1).padStart(5, '0')}`;
}

export function loadAddedCustomers(): Customer[] {
  try {
    const raw = localStorage.getItem(ADDED_CUSTOMERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Customer[]) : [];
  } catch {
    return [];
  }
}

export function saveAddedCustomers(customers: Customer[]): void {
  try {
    localStorage.setItem(ADDED_CUSTOMERS_KEY, JSON.stringify(customers));
  } catch {
    // Storage can be blocked; added customers still persist for this session.
  }
}

const REVIEWED_KEY = 'gymnasyum-reviewed';

export function loadReviewedFallback(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(REVIEWED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function saveReviewedFallback(reviewed: Record<string, boolean>): void {
  try {
    localStorage.setItem(REVIEWED_KEY, JSON.stringify(reviewed));
  } catch {
    // Storage can be blocked.
  }
}

export function getLatestUpdateDate(dataset: Dataset, extraTimestamp?: string): string {
  const candidates: string[] = [];
  if (extraTimestamp) candidates.push(extraTimestamp);
  if (dataset.meta.updatedAt) candidates.push(dataset.meta.updatedAt);
  for (const c of dataset.customers) {
    if (c.updatedAt) candidates.push(c.updatedAt);
  }
  let best = '';
  let bestMs = -Infinity;
  for (const item of candidates) {
    const ms = Date.parse(item);
    if (!Number.isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      best = item;
    }
  }
  return best || dataset.meta.cutoff;
}

export type ScorePreview = {
  probability: number;
  risk: Risk;
  ruleScore: number;
  signals: Signal[];
  derived: { attendanceRate: number };
};

export function toApiCustomerPayload(input: NewCustomerInput) {
  return {
    id: input.id.trim().toUpperCase(),
    name: input.name.trim(),
    coachId: input.coachId.trim().toUpperCase(),
    packageType: input.packageType,
    personalTraining: input.personalTraining,
    preferredVisitsPerWeek: Math.max(1, Math.round(input.preferredVisitsPerWeek)),
    attendedSessions: Math.max(0, Math.round(input.attendedSessions)),
    missedSessions: Math.max(0, Math.round(input.missedSessions)),
    recentAttendanceRate: round3(clamp(input.recentAttendancePct / 100, 0, 1)),
    daysSinceLastVisit: Math.max(0, Math.round(input.daysSinceLastVisit)),
    maxConsecutiveAbsences: Math.max(0, Math.round(input.maxConsecutiveAbsences)),
    packageUsageRatio: round3(clamp(input.packageUsagePct / 100, 0, 1)),
    daysToPackageExpiry: Math.max(0, Math.round(input.daysToPackageExpiry)),
    renewalCount: Math.max(0, Math.round(input.renewalCount)),
    rescheduleCount: Math.max(0, Math.round(input.rescheduleCount)),
    adminContactCount: Math.max(0, Math.round(input.adminContactCount)),
    noResponseCount: Math.max(0, Math.round(input.noResponseCount)),
  };
}

export async function createCustomerApi(input: NewCustomerInput): Promise<Customer> {
  const response = await apiClient.post<{ customer: Customer }>('/api/v1/customers', toApiCustomerPayload(input));
  return response.data.customer;
}

export async function previewCustomerScoreApi(input: NewCustomerInput): Promise<ScorePreview> {
  const response = await apiClient.post<ScorePreview>('/api/v1/customers/preview-score', toApiCustomerPayload(input));
  return response.data;
}

export async function updateCustomerNameApi(customerId: string, name: string): Promise<Customer> {
  const response = await apiClient.put<{ customer: Customer }>(
    `/api/v1/customers/${encodeURIComponent(customerId)}`,
    { name },
  );
  return response.data.customer;
}

export async function saveFollowUpApi(
  customerId: string,
  payload: { draft?: string; reviewed?: boolean },
): Promise<void> {
  await apiClient.put(`/api/v1/follow-ups/${encodeURIComponent(customerId)}`, payload);
}

export async function generateFollowUpApi(
  customerId: string,
): Promise<{ customerId: string; draft: string; reviewed: boolean; source: string }> {
  const response = await apiClient.post<{ customerId: string; draft: string; reviewed: boolean; source: string }>(
    `/api/v1/follow-ups/${encodeURIComponent(customerId)}/generate`,
  );
  return response.data;
}