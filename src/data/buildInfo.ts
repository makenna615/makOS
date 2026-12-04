/** Facts about this build (version, commit, date, test counts), filled in by vite.config.ts on every build. */
declare const __BUILD_INFO__: {
  version: string;
  commit: string;
  builtAt: string;
  unitTests: number;
  e2eTests: number;
};

export const BUILD_INFO = __BUILD_INFO__;

/** "130+": the counted tests rounded down (the count is a lower bound, since looped tests count once). */
export const atLeast = (n: number, step: number) => `${Math.max(step, Math.floor(n / step) * step)}+`;

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' });

/** "December 3, 2026" — when this version of the site was built (deployed). */
export const lastUpdated = () => dateFormat.format(new Date(BUILD_INFO.builtAt));

/**
 * Google Lighthouse scores for the live site. Lighthouse needs a real browser run, so these are measured by hand
 * (npx lighthouse) after notable releases rather than on every deploy; `measured` says when.
 */
export const LIGHTHOUSE = {
  measured: 'December 4, 2026',
  url: 'mak-os-portfolio.vercel.app',
  desktop: { performance: 96, accessibility: 100, bestPractices: 100, seo: 100 },
  mobile: { performance: 94, accessibility: 100, bestPractices: 100, seo: 100 },
};
