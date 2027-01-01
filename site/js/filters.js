// Filters that hold more than one choice: ?y=1100|1200 is the 1100s or the 1200s. One choice is
// written as it always was (?y=1100), so older links still work.
const SEP = '|';
export const chosen = v => (v ? v.split(SEP) : []);
/** The only choice, or '' when there are none or several. */
export const only = v => (v && !v.includes(SEP) ? v : '');
export const toggle = (v, x) => { const has = chosen(v); return (has.includes(x) ? has.filter(y => y !== x) : [...has, x]).join(SEP); };
/** Does one of this thing's values match one of the choices? */
export function matches(v, values) { const want = chosen(v); return values.some(x => want.includes(x)); }
/** Does this thing have every choice? For tags, where a second one narrows. */
export function matchesAll(v, values) { return chosen(v).every(x => values.includes(x)); }
