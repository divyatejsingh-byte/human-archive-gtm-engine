"use client";
import { createContext, useContext } from "react";

/**
 * Demo mode: ON by default. It shows a fixed, verified legal-sector dataset (lib/demo/*.json) and never calls a paid API,
 * writes to the database or sends an email. Live mode uses the real database and APIs.
 */
export interface DemoState { demo: boolean }
export const DemoContext = createContext<DemoState>({ demo: true });
export const useDemo = () => useContext(DemoContext);
