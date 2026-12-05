import { useRef, useState, useSyncExternalStore } from 'react';
import { getAchievements, resetAchievements, setPopups, subscribeAchievements } from '../achievements/achievements';
import { ACHIEVEMENTS, type AchievementGroup } from '../achievements/list';
import { Icon } from '../components/Icons';
import { dateText } from '../games/stats';

const GROUPS: { id: AchievementGroup; title: string }[] = [
  { id: 'explore', title: 'Exploring makOS' },
  { id: 'games', title: 'Games' },
  { id: 'secret', title: 'Secrets' },
];

/** The Achievements window: what's unlocked (and when), what's left, and secrets kept hidden until found. */
export function Achievements() {
  const saved = useSyncExternalStore(subscribeAchievements, getAchievements, getAchievements);
  const [confirming, setConfirming] = useState(false);
  const resetRef = useRef<HTMLButtonElement>(null);
  const total = ACHIEVEMENTS.length;
  const done = ACHIEVEMENTS.filter((a) => saved.unlocked[a.id]).length;
  const percent = Math.round((done / total) * 100);

  return (
    <div className="app ach">
      <div className="ach-summary">
        <Icon name="trophy" size={44} />
        <div>
          <p className="ach-count" id="ach-count">
            {done} of {total} unlocked
          </p>
          <div className="ach-progress" role="progressbar" aria-labelledby="ach-count" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>

      {GROUPS.map((group) => (
        <section key={group.id} aria-labelledby={`ach-group-${group.id}`}>
          <h3 id={`ach-group-${group.id}`}>{group.title}</h3>
          <ul className="ach-list">
            {ACHIEVEMENTS.filter((a) => a.group === group.id).map((a) => {
              const when = saved.unlocked[a.id];
              const hidden = group.id === 'secret' && !when;
              return (
                <li key={a.id} className={when ? 'is-on' : undefined}>
                  <span className="ach-trophy" aria-hidden="true">
                    <Icon name="trophy" size={30} />
                  </span>
                  <div>
                    <strong>{hidden ? '???' : a.name}</strong>
                    <span>{hidden ? 'A secret achievement. Keep exploring.' : a.desc}</span>
                  </div>
                  <small>{when ? `Unlocked ${dateText(when)}` : hidden ? 'Secret' : 'Locked'}</small>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="ach-foot">
        <label className="ach-popups">
          <input type="checkbox" checked={saved.popups} onChange={(e) => setPopups(e.target.checked)} />
          Show a pop-up when one is unlocked
        </label>
        {confirming ? (
          <span className="ach-confirm" role="group" aria-label="Reset achievements?">
            <span>Reset all achievements?</span>
            <button
              type="button"
              className="btn"
              onClick={() => {
                resetAchievements();
                setConfirming(false);
                requestAnimationFrame(() => resetRef.current?.focus());
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setConfirming(false);
                requestAnimationFrame(() => resetRef.current?.focus());
              }}
            >
              Cancel
            </button>
          </span>
        ) : (
          <button ref={resetRef} type="button" className="btn" onClick={() => setConfirming(true)}>
            Reset achievements
          </button>
        )}
      </div>
    </div>
  );
}
