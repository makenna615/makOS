import { useEffect } from 'react';
import { unlock } from '../achievements/achievements';
import { Icon } from '../components/Icons';
import { Tabs } from '../components/Tabs';
import { LINKS } from '../data/apps';
import { BUILD_INFO, LIGHTHOUSE, atLeast, lastUpdated } from '../data/buildInfo';
import { closeApp } from '../store/actions';

type Scores = (typeof LIGHTHOUSE)['desktop'];
const CATEGORIES: { key: keyof Scores; label: string }[] = [
  { key: 'performance', label: 'Performance' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'bestPractices', label: 'Best Practices' },
  { key: 'seo', label: 'SEO' },
];

/** Lighthouse's own colour bands: 90+ good, 50–89 needs work, below 50 poor. */
const band = (score: number) => (score >= 90 ? 'good' : score >= 50 ? 'ok' : 'poor');

function Gauge({ label, score }: { label: string; score: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <li className={`am-gauge is-${band(score)}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle className="am-gauge-track" cx="32" cy="32" r={r} />
        <circle className="am-gauge-fill" cx="32" cy="32" r={r} strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 32 32)" />
        <text x="32" y="32" dominantBaseline="central" textAnchor="middle">
          {score}
        </text>
      </svg>
      <span>
        {label}
        <span className="visually-hidden">: {score} out of 100</span>
      </span>
    </li>
  );
}

function General() {
  return (
    <div className="am-general">
      <div className="am-logo">
        <Icon name="logo" size={96} />
      </div>
      <div className="am-facts">
        <p className="am-name">
          mak<b>OS</b>
        </p>
        <dl>
          <div>
            <dt>Version</dt>
            <dd>
              {BUILD_INFO.version} (build {BUILD_INFO.commit})
            </dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>{lastUpdated()}</dd>
          </div>
          <div>
            <dt>Registered to</dt>
            <dd>Makenna Peters, Software Engineer</dd>
          </div>
          <div>
            <dt>Built with</dt>
            <dd>React 19, TypeScript, Vite, Zustand, Web Audio and WebGL, hosted on Vercel</dd>
          </div>
          <div>
            <dt>Quality</dt>
            <dd>
              {atLeast(BUILD_INFO.unitTests, 10)} unit tests and {atLeast(BUILD_INFO.e2eTests, 5)} end-to-end tests (run on desktop and
              phone), with automated accessibility checks
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function Lighthouse() {
  return (
    <div className="am-lighthouse">
      <p>Google Lighthouse scores for the live site, out of 100:</p>
      {(['desktop', 'mobile'] as const).map((form) => (
        <section key={form} aria-labelledby={`am-lh-${form}`}>
          <h3 id={`am-lh-${form}`}>{form === 'desktop' ? 'Desktop' : 'Phone'}</h3>
          <ul className="am-gauges">
            {CATEGORIES.map((c) => (
              <Gauge key={c.key} label={c.label} score={LIGHTHOUSE[form][c.key]} />
            ))}
          </ul>
        </section>
      ))}
      <p className="am-note">
        Measured {LIGHTHOUSE.measured} on {LIGHTHOUSE.url}, including the boot animation and the animated wallpaper
        (which draws in a background thread, so it never holds up the page).
      </p>
    </div>
  );
}

/**
 * About makOS: version and build facts (filled in on every deploy) plus measured Lighthouse scores. Styled like
 * XP's System Properties in Retro, "About This Mac" in Modern, and a diagnostics readout in Future.
 */
export function AboutMakOS() {
  useEffect(() => unlock('under-the-hood'), []);
  return (
    <div className="app about-makos">
      <Tabs
        label="About makOS"
        tabs={[
          { id: 'general', label: 'General', content: <General /> },
          { id: 'lighthouse', label: 'Lighthouse', content: <Lighthouse /> },
        ]}
      />
      <div className="am-actions">
        <a className="btn" href={LINKS.repo} target="_blank" rel="noreferrer">
          View source on GitHub
        </a>
        <button type="button" className="btn btn-primary" onClick={() => closeApp('system')}>
          OK
        </button>
      </div>
    </div>
  );
}
