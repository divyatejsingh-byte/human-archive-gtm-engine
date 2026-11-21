"use client";
import { createContext, useContext } from "react";
import { DEFAULT_CRITERIA, type IcpCriteria } from "../config/icp-rules";

/** The saved ICP as the pages see it. Loaded once by the page shell and refreshed after every save, so no screen holds its own copy of a number. */
export interface IcpView { criteria: IcpCriteria; industries: { key: string; label: string; blurb?: string }[]; scoringCriteria?: number; threshold?: number }

export const DEFAULT_VIEW: IcpView = {
  criteria: DEFAULT_CRITERIA,
  industries: [{ key: "accounting", label: "Accounting" }, { key: "taxation", label: "Taxation" }, { key: "legal", label: "Legal" }, { key: "compliance", label: "Compliance" }],
};

export const IcpContext = createContext<IcpView>(DEFAULT_VIEW);
export const useIcp = () => useContext(IcpContext);

export const money = (m: number) => (m >= 1000 ? `$${m / 1000}B` : `$${m}M`);
export const geoLabel = (g: string) => (g === "US" ? "the USA" : g);
export const headcountText = (c: IcpCriteria) => (c.max_employees > 0 ? `${c.min_employees.toLocaleString("en-US")} to ${c.max_employees.toLocaleString("en-US")} employees` : `${c.min_employees.toLocaleString("en-US")} or more employees`);
export const revenueText = (c: IcpCriteria) => (c.max_revenue_usd_m > 0 ? `${money(c.min_revenue_usd_m)} to ${money(c.max_revenue_usd_m)} revenue` : `Over ${money(c.min_revenue_usd_m)} revenue`);
export const inHeadcount = (n: number, c: IcpCriteria) => n >= c.min_employees && (c.max_employees <= 0 || n <= c.max_employees);
export const inRevenue = (r: number, c: IcpCriteria) => r > c.min_revenue_usd_m && (c.max_revenue_usd_m <= 0 || r <= c.max_revenue_usd_m);
export const inGeos = (hq: string, c: IcpCriteria) => c.target_geographies.some((g) => g.toLowerCase() === hq.toLowerCase());
