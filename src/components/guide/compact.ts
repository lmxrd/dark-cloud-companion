import { createContext, useContext } from "react";

/**
 * Steps shown as lines on the dashboard's timeline: what the line already says (when a step is
 * done) goes unsaid, a stage's stats fold away like a synth's, and a floor's medals are chips.
 */
export const CompactSteps = createContext(false);

export const useCompactSteps = () => useContext(CompactSteps);
