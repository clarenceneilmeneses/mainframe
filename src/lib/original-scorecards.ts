/*
 * The scorecards exactly as the company sent them ("Clarence for dashboard.xlsx",
 * one tab per business; Trading and ALM tabs are pictures, copied here word for
 * word, spelling kept). Shown next to the board's own reading so people can
 * cross-check. The board's categories (03_scorecards.sql) were built from these;
 * this file is the reference, not the scoring.
 */

export interface OriginalScorecard {
  title: string;
  /** The tab's name in the workbook. */
  tab: string;
  rows: { area: string; weight: number; target: string }[];
  /** Anything else written on the tab, word for word. */
  notes?: string[];
}

export const ORIGINAL_SOURCE = "Clarence for dashboard.xlsx";

export const ORIGINAL_SCORECARDS: Record<string, OriginalScorecard> = {
  builders: {
    title: "NAM Builders & Supply Corp. — 2027 KPI Scorecard",
    tab: "NAM BUILDERS",
    rows: [
      { area: "Sales & Business Development", weight: 30, target: "Achieve 100% of monthly sales target; maintain approved gross margin; qualified pipeline ≥3× sales target" },
      { area: "Financial Performance & Cash Flow", weight: 20, target: "Achieve monthly break-even/profit target; collections ≥95% of amounts due" },
      { area: "Project & Site Operations", weight: 13, target: "≥95% on-time project milestones; cost variance within ±5%" },
      { area: "Procurement & Subcontractors", weight: 10, target: "≥95% competitive benchmarking compliance; 100% authorized purchases" },
      { area: "Supply & Delivery", weight: 8, target: "≥95% on-time, in-full delivery" },
      { area: "Quality & Safety", weight: 6, target: "≥95% first-time acceptance; 100% required safety checks" },
      { area: "HR & Workforce Productivity", weight: 4, target: "≥95% manpower availability; overtime within budget" },
      { area: "Governance & Internal Controls", weight: 4, target: "100% required approvals and statutory compliance" },
      { area: "Customer Satisfaction & Retention", weight: 5, target: "Customer satisfaction ≥4.5/5; ≥95% complaint resolution within Service Level Agreement" },
    ],
  },
  trading: {
    title: "Quarterly Sales KPI Scorecard",
    tab: "nam trading",
    rows: [
      { area: "Sales Target Vs. Actual", weight: 40, target: "Meet the approved Quarterly Sales Target" },
      { area: "Mark up Percentage", weight: 25, target: "At least 33% Mark up of Total Sales" },
      { area: "Collection", weight: 15, target: "Collected clients due on time" },
      {
        area: "New Client Acquisition",
        weight: 10,
        target: "Expand the company's customer base by identifying potential customers, establishing new business relationships, and converting prospects into active and transacting clients.",
      },
      {
        area: "Existing Client Retention",
        weight: 5,
        target: "Maintain existing customers and ensure continuous business transactions through effective customer relationship management and regular follow-ups.",
      },
      {
        area: "Sales Reporting & Compliance",
        weight: 5,
        target: "Ensure timely, accurate, and complete submission of sales reports and compliance with company policies, procedures, and documentation requirements.",
      },
    ],
    // As typed on the tab ("3,000.000.00"); the board reads it as ₱3,000,000 and ₱4,200,000 a month.
    notes: ["KPI Sales Target: 1st – 2nd quarter = 3,000.000.00/month · 3rd – 4th quarter = 4,200.000.00/month", "33% Mark up"],
  },
  alm: {
    title: "KPI Performance Scorecard",
    tab: "ALM MANAGEMENT",
    rows: [
      { area: "Headcount Achievement", weight: 20, target: "Meet the approved quarterly manpower target" },
      { area: "Attendance and Working Days", weight: 15, target: "At least 95% attendance and meet quarterly working-day targets" },
      { area: "Cost Control and Budget Management", weight: 20, target: "Control expenses within the approved budget" },
      { area: "Revenue and Profitability", weight: 20, target: "Meet approved revenue and profit margin targets" },
      { area: "Operational Efficiency and Reporting", weight: 10, target: "Submit accurate and timely reports" },
      { area: "Client Satisfaction and Business Growth", weight: 10, target: "Maintain existing accounts and support client expansion" },
      { area: "Compliance, Safety, and Documentation", weight: 5, target: "Maintain compliance and complete required records" },
    ],
    notes: [
      "ZERO ACCIDENTS, ZERO NLTI — EVERY LIFE MATTERS.",
      "“Safety is not just a rule to follow; it is a responsibility to protect ourselves, our coworkers, and the people waiting for us at home.”",
    ],
  },
};
