/**
 * The mini-boss's health for the HUD bar: written by the boss each step while it's up and
 * near, read by <BossBar/> each frame (not React state).
 */
export const bossState = {
  /** True while the fight is on (risen, alive, near). */
  active: false,
  name: '',
  hp: 1,
  max: 1,
  /** Enraged (below half): the bar burns. */
  rage: false,
}
