// The hero: the 1,400 customers lined up by risk, and how many leavers a number of calls would reach.
import { $, choices, live, showHero, still, whole } from '../ui/index.js';
import { campaign } from '../churn.js';
import { held } from './data.js';

const risk = held.chance.logistic;
const { order, found } = campaign(held.left, risk, { cost: 1, value: 1, success: 1 });
live.crowd = { risk: order.map((i) => risk[i]), left: order.map((i) => held.left[i]) }; // riskiest first

let shown = -1;
live.at = (called) => {
  if (called === shown) return;
  shown = called;
  $('#hCalls').textContent = whole(called);
  $('#hFound').textContent = whole(found[called]);
  $('#hWaste').textContent = whole(called - found[called]);
};
$('#hAll').textContent = whole(found.at(-1));

const SWEEP = undefined; // the line moves by itself until a number is picked
live.hold = still() ? 400 : SWEEP;
live.at(live.hold ?? 0);
const acts = [
  [SWEEP, 'Sweep'],
  [100, 'Call 100'],
  [400, 'Call 400'],
  [order.length, 'Call everyone'],
];
const hold = (called) => {
  live.hold = called;
  if (still() && called !== SWEEP) live.at(called);
};
choices(
  '#hActs',
  () => acts,
  () => live.hold,
  hold,
  'fx-act',
);
showHero();
