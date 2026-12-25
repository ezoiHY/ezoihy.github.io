/* The research directions with something live in them. This file only connects each one to the code that runs it. */
import { prepare } from './stage.js';

const part = (stage, name) => stage.querySelector(name), more = document.querySelector('.insertion-more');
for (const stage of document.querySelectorAll('[data-insertion]')) prepare(stage, { what: 'the arm', play: part(stage, '.direction-play'), controls: part(stage, '.direction-controls'), more, bring: () => import('./insertion/live.js') });
for (const stage of document.querySelectorAll('[data-hands]')) prepare(stage, { what: stage.dataset.hands === 'follow' ? 'the hands' : 'the hand', play: part(stage, '.direction-play'), controls: part(stage, '.direction-controls'), bring: () => import('./hands/live.js') });
const footage = document.querySelector('[data-instruct]'); if (footage) import('./instruct.js').then(({ begin }) => begin(footage));
