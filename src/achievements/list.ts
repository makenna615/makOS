import type { AchievementId } from './achievements';

/** The achievements' names, descriptions and groups (loaded with the pop-up and the Achievements window). */
export type AchievementGroup = 'explore' | 'games' | 'secret';

export const ACHIEVEMENTS = [
  // Exploring makOS
  { id: 'hello-world', name: 'Hello, World', desc: 'Open the Contact window', group: 'explore' },
  { id: 'portfolio-review', name: 'Portfolio Review', desc: 'Open both projects', group: 'explore' },
  { id: 'full-stack', name: 'Full Stack', desc: "View every tab of a project's window", group: 'explore' },
  { id: 'background-check', name: 'Background Check', desc: 'Read the resume to the end', group: 'explore' },
  { id: 'theme-park', name: 'Theme Park', desc: 'Try all three themes', group: 'explore' },
  { id: 'sudo-whoami', name: 'sudo whoami', desc: 'Run a command in the Terminal', group: 'explore' },
  { id: 'guided', name: 'Guided', desc: 'Finish the guided tour', group: 'explore' },
  { id: 'power-user', name: 'Power User', desc: 'Open something with search (Ctrl+K)', group: 'explore' },
  { id: 'under-the-hood', name: 'Under the Hood', desc: 'Open About makOS', group: 'explore' },
  { id: 'interior-decorator', name: 'Interior Decorator', desc: 'Move a desktop icon', group: 'explore' },
  { id: 'dj', name: 'DJ', desc: 'Play a song in makTunes', group: 'explore' },
  // Games
  { id: 'card-shark', name: 'Card Shark', desc: 'Win a game of Solitaire', group: 'games' },
  { id: 'high-roller', name: 'High Roller', desc: 'Win Solitaire on Draw Three', group: 'games' },
  { id: 'arachnophile', name: 'Arachnophile', desc: 'Win a game of Spider', group: 'games' },
  { id: 'eight-legs', name: 'Eight Legs', desc: 'Win Spider on Four suits', group: 'games' },
  { id: 'zero-bugs', name: 'Zero Bugs', desc: 'Win a game of Bug Sweeper', group: 'games' },
  { id: 'senior-engineer', name: 'Senior Engineer', desc: 'Win Bug Sweeper on Senior', group: 'games' },
  { id: 'speedrun', name: 'Speedrun', desc: 'Win Bug Sweeper on Junior in under 30 seconds', group: 'games' },
  { id: 'word-nerd', name: 'Word Nerd', desc: 'Solve a Stackdle', group: 'games' },
  { id: 'genius', name: 'Genius', desc: 'Solve a Stackdle in 2 guesses or fewer', group: 'games' },
  { id: 'on-a-roll', name: 'On a Roll', desc: 'Win 3 card games in a row', group: 'games' },
  // Secrets (hidden until unlocked)
  { id: 'blue-screen', name: 'Blue Screen of Fun', desc: 'Find the blue screen', group: 'secret' },
  { id: 'old-trick', name: 'Old Trick', desc: "Use Solitaire's classic instant win", group: 'secret' },
  { id: 'still-there', name: 'Still There?', desc: 'Let the screensaver start', group: 'secret' },
  { id: 'turn-it-off', name: 'Have You Tried Turning It Off…', desc: 'Shut down makOS and start it back up', group: 'secret' },
  { id: 'collector', name: 'Collector', desc: 'Unlock every other achievement', group: 'secret' },
] as const satisfies readonly { id: AchievementId; name: string; desc: string; group: AchievementGroup }[];

export type Achievement = (typeof ACHIEVEMENTS)[number];
export const achievementById = (id: AchievementId) => ACHIEVEMENTS.find((a) => a.id === id)!;
