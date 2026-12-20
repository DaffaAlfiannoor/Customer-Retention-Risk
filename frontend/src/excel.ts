import * as XLSX from 'xlsx';
import type { Customer } from './data';

const toPct = (value: number) => Number((value * 100).toFixed(1));

export function exportCustomersToExcel(customers: Customer[], filename?: string): void {
  const rows = customers.map((c) => ({
    'Customer ID': c.id,
    Name: c.name ?? '',
    'Coach ID': c.coachId,
    Package: c.packageType,
    'Personal Training': c.personalTraining ? 'Yes' : 'No',
    Risk: c.risk,
    'Model Score (%)': toPct(c.probability),
    'Rule Score': c.ruleScore,
    'Attendance Rate (%)': toPct(c.attendanceRate),
    'Recent 30d Attendance (%)': toPct(c.recentAttendanceRate),
    'Attendance Trend': Number(c.attendanceTrend.toFixed(3)),
    'Attended Sessions': c.attendedSessions,
    'Missed Sessions': c.missedSessions,
    'Preferred Visits/Week': c.preferredVisitsPerWeek,
    'Visit Frequency': Number(c.visitFrequency.toFixed(2)),
    'Max Consecutive Absences': c.maxConsecutiveAbsences,
    'Days Since Last Visit': c.daysSinceLastVisit,
    'Package Usage (%)': toPct(c.packageUsageRatio),
    'Days to Expiry': c.daysToPackageExpiry,
    Renewals: c.renewalCount,
    'Reschedule Count': c.rescheduleCount,
    'Reschedule Rate (%)': toPct(c.rescheduleRate),
    'Admin Contacts': c.adminContactCount,
    'No Response Count': c.noResponseCount,
    Signals: c.signals.map((s) => s.label).join('; '),
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 14 }, // Customer ID
    { wch: 24 }, // Name
    { wch: 12 }, // Coach ID
    { wch: 12 }, // Package
    { wch: 17 }, // Personal Training
    { wch: 15 }, // Risk
    { wch: 16 }, // Model Score (%)
    { wch: 11 }, // Rule Score
    { wch: 19 }, // Attendance Rate (%)
    { wch: 24 }, // Recent 30d Attendance (%)
    { wch: 17 }, // Attendance Trend
    { wch: 17 }, // Attended Sessions
    { wch: 16 }, // Missed Sessions
    { wch: 21 }, // Preferred Visits/Week
    { wch: 16 }, // Visit Frequency
    { wch: 23 }, // Max Consecutive Absences
    { wch: 21 }, // Days Since Last Visit
    { wch: 18 }, // Package Usage (%)
    { wch: 15 }, // Days to Expiry
    { wch: 10 }, // Renewals
    { wch: 17 }, // Reschedule Count
    { wch: 19 }, // Reschedule Rate (%)
    { wch: 15 }, // Admin Contacts
    { wch: 18 }, // No Response Count
    { wch: 48 }, // Signals
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Customers');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, filename ?? `gymnasyum-customers-${dateStamp}.xlsx`);
}
