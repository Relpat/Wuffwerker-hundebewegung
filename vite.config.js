import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { execSync } from 'node:child_process';

// GitHub Pages serves project sites below /<repository>/.
// Local development keeps the root path.
// Build time and commit for the "Stand" line on the pose page (%VITE_STAND% in posen.html).
const zeit = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short',
}).format(new Date());
const commit = (process.env.GITHUB_SHA || '').slice(0, 7);
// Squash merges end their subject with "(#<n>)": that is the PR shown on the page.
let pr = '';
try {
  const betreff = execSync('git log -1 --format=%s', { encoding: 'utf8' });
  pr = betreff.match(/\(#(\d+)\)\s*$/)?.[1] ?? '';
} catch { /* no git: leave the PR out */ }
process.env.VITE_STAND = `Stand ${zeit} Uhr${pr ? ` · PR #${pr}` : ''}${commit ? ` · ${commit}` : ' · lokal'}`;

// Pages: the motion study (index), the pose generator (posen, stage G4) and
// the simulation (S1/S2: connected movement) and the interaction page
// (playing ball with Lenny).
export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true'
    ? '/Wuffwerker-hundebewegung/'
    : '/',
  build: {
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        posen: resolve(import.meta.dirname, 'posen.html'),
        simulation: resolve(import.meta.dirname, 'simulation.html'),
        interaktion: resolve(import.meta.dirname, 'interaktion.html'),
      },
    },
  },
});
