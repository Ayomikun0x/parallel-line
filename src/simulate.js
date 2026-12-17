'use strict';
/** CLI call simulator.
 *  node src/simulate.js                 interactive, in-memory caller
 *  CALLER=+15551234567 node src/simulate.js   persistent caller (data/callers.json)
 *  DAYS_LATER=7 node src/simulate.js    pretend a week passed since last call
 *  Pipe lines: printf 'Alex\nIn 2021 I almost moved to London\nfast forward\ngoodbye\n' | node src/simulate.js
 */
const readline = require('readline');
const { Session } = require('./brain');
const { Store, callerKey } = require('./store');

const store = new Store(process.env.CALLER ? undefined : null);
const key = callerKey(process.env.CALLER || 'simulator');
const offset = Number(process.env.DAYS_LATER || 0) * 86400000;
const s = new Session({ store, key, now: () => Date.now() + offset });
console.log('OTHER YOU:', s.greet().text);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'YOU:       ' });
rl.prompt();
rl.on('line', line => {
  const r = s.handle(line);
  console.log('OTHER YOU:', r.text);
  if (r.end) process.exit(0);
  rl.prompt();
});
