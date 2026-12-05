import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_IDS,
  dismissToast,
  forgetAchievements,
  getAchievements,
  getToastQueue,
  noteCardResult,
  noteProject,
  noteProjectTab,
  noteTheme,
  parseSaved,
  resetAchievements,
  setPopups,
  unlock,
} from './achievements';
import { ACHIEVEMENTS } from './list';

describe('achievements', () => {
  beforeEach(() => {
    localStorage.removeItem('makos:achievements');
    forgetAchievements();
  });

  it('has 26 achievements with unique ids, in three groups', () => {
    expect(ACHIEVEMENTS).toHaveLength(26);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(26);
    expect(ACHIEVEMENTS.filter((a) => a.group === 'secret')).toHaveLength(5);
    expect(ACHIEVEMENTS.map((a) => a.id)).toEqual([...ACHIEVEMENT_IDS]); // the list and the ids agree
  });

  it('unlocks once, with the date, and queues one pop-up', () => {
    unlock('hello-world');
    unlock('hello-world');
    expect(getAchievements().unlocked['hello-world']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(getToastQueue()).toEqual(['hello-world']);
    dismissToast();
    expect(getToastQueue()).toEqual([]);
    // Saved, so it survives a reload.
    forgetAchievements();
    expect(getAchievements().unlocked['hello-world']).toBeTruthy();
  });

  it('unlocks Collector once every other achievement is unlocked', () => {
    for (const a of ACHIEVEMENTS) if (a.id !== 'collector' && a.id !== 'dj') unlock(a.id);
    expect(getAchievements().unlocked.collector).toBeUndefined();
    unlock('dj');
    expect(getAchievements().unlocked.collector).toBeTruthy();
    expect(getToastQueue().slice(-2)).toEqual(['dj', 'collector']);
  });

  it('tracks progress for the multi-step ones', () => {
    noteTheme('retro');
    noteTheme('modern');
    expect(getAchievements().unlocked['theme-park']).toBeUndefined();
    noteTheme('future');
    expect(getAchievements().unlocked['theme-park']).toBeTruthy();

    noteProject('fourth-down');
    expect(getAchievements().unlocked['portfolio-review']).toBeUndefined();
    noteProject('perfumes');
    expect(getAchievements().unlocked['portfolio-review']).toBeTruthy();

    for (const tab of ['overview', 'features', 'screenshots', 'engineering']) noteProjectTab('perfumes', tab);
    noteProjectTab('fourth-down', 'links'); // a different project's tab doesn't count
    expect(getAchievements().unlocked['full-stack']).toBeUndefined();
    noteProjectTab('perfumes', 'links');
    expect(getAchievements().unlocked['full-stack']).toBeTruthy();

    noteCardResult(true);
    noteCardResult(true);
    noteCardResult(false); // a loss resets the run
    noteCardResult(true);
    noteCardResult(true);
    expect(getAchievements().unlocked['on-a-roll']).toBeUndefined();
    noteCardResult(true);
    expect(getAchievements().unlocked['on-a-roll']).toBeTruthy();
  });

  it('never overwrites progress made in another tab', () => {
    unlock('dj');
    // Another tab (with its own copy in memory) unlocks something and saves.
    const other = JSON.parse(localStorage.getItem('makos:achievements')!);
    other.unlocked.guided = '2026-12-01';
    localStorage.setItem('makos:achievements', JSON.stringify(other));
    unlock('card-shark');
    expect(Object.keys(getAchievements().unlocked).sort()).toEqual(['card-shark', 'dj', 'guided']);
  });

  it('can turn pop-ups off, and reset everything but that setting', () => {
    unlock('dj');
    setPopups(false);
    expect(getToastQueue()).toEqual([]);
    unlock('guided');
    resetAchievements();
    expect(getAchievements().unlocked).toEqual({});
    expect(getAchievements().popups).toBe(false);
  });

  it('ignores damaged or tampered saved data', () => {
    const parsed = parseSaved({
      unlocked: { 'hello-world': '2026-12-01', 'not-real': '2026-12-01', dj: '<script>' },
      themes: ['retro', 'evil', 42],
      projects: ['perfumes', 'perfumes'],
      tabs: ['perfumes:overview', 'perfumes:__proto__'],
      cardStreak: -4,
      popups: 'yes',
    });
    expect(parsed.unlocked).toEqual({ 'hello-world': '2026-12-01' });
    expect(parsed.themes).toEqual(['retro']);
    expect(parsed.projects).toEqual(['perfumes']);
    expect(parsed.tabs).toEqual(['perfumes:overview']);
    expect(parsed.cardStreak).toBe(0);
    expect(parsed.popups).toBe(true);
    localStorage.setItem('makos:achievements', 'not json');
    forgetAchievements();
    expect(getAchievements().unlocked).toEqual({});
  });
});
