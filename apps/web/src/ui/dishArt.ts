/**
 * dishArt.ts
 * Small SVG illustrations of each dish, drawn from its name and ingredients:
 * the serving form (katori, rice on a plate, dosa, glass, wrap…), the colour of the
 * gravy or rice, and toppings (paneer cubes, eggs, chana, peas, greens…).
 * Pure: recipe in, SVG markup out. Positions come from a seeded random, so a dish
 * always looks the same. The same rules work for the user's own meals.
 */

import type { Recipe, Rng } from '@thali/engine';

type Pt = [number, number];
type ColorRule = readonly [RegExp, string];
interface Material { body: string; rim: string; hi: string }
export type DishLook = ReturnType<typeof dishLook>;
type ArtRecipe = Pick<Recipe, 'name' | 'ingredients' | 'zone'> & { id?: string };

const STEEL: Material = { body: '#c3c8cf', rim: '#e3e6ea', hi: '#ffffff' };
const CERAMIC: Material = { body: '#f4f5f7', rim: '#e6e8ec', hi: '#ffffff' };
const PLATE = '#fbfbfc';
const PLATE_RIM = '#dcdfe5';
const GARNISH = '#3f8f2e';

/* ---------- seeded random ---------- */

function seeded(seed: string): Rng {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Up to n points inside an ellipse, spread out so toppings don't overlap. */
function scatter(rand: Rng, n: number, cx: number, cy: number, rx: number, ry: number, gap = 2.8): Pt[] {
  const pts: Pt[] = [];
  for (let tries = 0; pts.length < n && tries < 300; tries++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 0.8;
    const x = cx + Math.cos(a) * rx * d;
    const y = cy + Math.sin(a) * ry * d;
    if (pts.every(([px, py]) => Math.hypot((px - x) / rx * 10, (py - y) / ry * 10) > gap)) pts.push([x, y]);
  }
  return pts;
}

const f = (n: number) => n.toFixed(1);

/* ---------- reading the dish ---------- */

const FORM_RULES: readonly (readonly [string, RegExp])[] = [
  ['porridge', /\b(porridge|oats|malt|fruit bowl)\b/],
  ['glass', /\b(smoothie|lassi|shake|sharbat|milk|chaas)\b/],
  ['salad', /\b(salad|chaat|sprouts|sundal|bowl)\b/],
  ['wrap', /\b(roll|wrap|frankie|burrito|kathi)\b/],
  ['sandwich', /\b(sandwich|toast|burger)\b/],
  ['idli', /\b(idli|paniyaram|dhokla|appe)\b/],
  ['dosa', /\b(dosa|pesarattu|neer)\b/],
  ['flat', /\b(uttapam|chilla|cheela|adai|omelette|omelet|paratha|thepla|thalipeeth|pancake|bhakri|mudde|roti)\b/],
  ['grill', /\b(tikka|tandoori|grilled|kebab|kabab|seekh|65|amritsari|cutlet|fry|fried fish)\b/],
  ['rice', /\b(pulao|biryani|rice|khichdi|pongal|bath|poha|upma|dalia|quinoa|bhaat|idiyappam|puttu|noodles|sevai|vermicelli)\b/]
];
const NOT_GRILL = /\b(masala|curry|gravy|makhani|butter|korma)\b/;
const CURRY_CHAWAL = /\b(rajma|dal|daal|kadhi|chole|chana|lobia)\s+(chawal|bhaat|rice)\b/;

function formOf(main: string): string {
  if (CURRY_CHAWAL.test(main)) return 'curry';
  for (const [form, re] of FORM_RULES) {
    if (!re.test(main)) continue;
    if ((form === 'grill' || form === 'salad') && NOT_GRILL.test(main)) continue;
    return form;
  }
  return 'curry';
}

function sideOf(name: string, main: string, form: string): string | null {
  const withPart = name.includes(' with ') ? name.split(' with ').slice(1).join(' ') : '';
  const text = withPart || (CURRY_CHAWAL.test(main) ? 'rice' : '') || (/\b(pav)\b/.test(name) ? 'pav' : '');
  if (!text || form === 'glass') return null;
  if (/\b(roti|chapati|phulka|paratha|naan|bhakri|makki|bajra|kulcha|puri|luchi|bhatura)\b/.test(text)) return 'roti';
  if (/\b(appam)\b/.test(text)) return 'appam';
  if (/\b(rice|chawal|pulao|bhaat)\b/.test(text)) return 'rice';
  if (/\b(pav|bun)\b/.test(text)) return 'pav';
  if (/\b(toast|bread)\b/.test(text)) return 'toast';
  if (/\b(dal|kadhi|sambar|bassaru|pithla|chokha)\b/.test(text)) return 'katori';
  if (/\b(salad|vegetables|poriyal|sabzi)\b/.test(text)) return 'salad';
  return null;
}

const SAUCES: readonly ColorRule[] = [
  [/\b(palak|saag|spinach|sarson|methi|hariyali|pudina|green)\b/, '#5f9b37'],
  [/\b(rajma|kala chana|chole|lobia|ghugni|usal|misal)\b/, '#8a3b20'],
  [/\b(makhani|butter|tikka masala|kadai|kadhai|shakshuka|tomato)\b/, '#d65128'],
  [/\b(korma|malai|kurma|navratan|white)\b/, '#e8d3a6'],
  [/\b(stew|moilee|avial|coconut|kootu)\b/, '#eee0bd'],
  [/\b(kadhi|pithla)\b/, '#efc544'],
  [/\b(rasam|bassaru)\b/, '#c8552b'],
  [/\b(dal|daal|sambar|moong|toor|masoor|dalma|lentil)\b/, '#e3a52e'],
  [/\b(curd|raita|dahi|yogurt|hung curd)\b/, '#f4f1ea'],
  [/\b(ragi)\b/, '#7b4b3a'],
  [/\b(bhurji|akuri|scrambled)\b/, '#f1c54a'],
  [/\b(keema|kheema)\b/, '#8f4425'],
  [/\b(curry|masala|rogan|bhuna|jhol|vindaloo|chettinad|roast|gosht|xacuti|do pyaza)\b/, '#ad4420']
];
const ZONE_SAUCE: Record<string, string> = { sabzi: '#82a83c', pulse: '#e3a52e', protein_main: '#b5452a', grain: '#e1b45c' };

const RICE_COLORS: readonly ColorRule[] = [
  [/\bbiryani\b/, '#f0c766'], [/\blemon\b/, '#f1cf45'], [/\b(bisi bele|sambar rice|rasam rice)\b/, '#d77437'],
  [/\b(khichdi|pongal)\b/, '#e6c15d'], [/\bcurd rice\b/, '#f8f6f0'], [/\bpoha\b/, '#f3d25f'],
  [/\b(upma|sevai|vermicelli)\b/, '#eee0b4'], [/\bfried rice\b/, '#e5c487'], [/\bbrown\b/, '#cfa473'],
  [/\bquinoa\b/, '#e6d4a4'], [/\bdalia\b/, '#d8b57c'], [/\bputtu\b/, '#f3ecdc'], [/\bnoodles\b/, '#ecc977']
];

const FLAT_COLORS: readonly ColorRule[] = [
  [/\bomelet/, '#f4cc45'], [/\bmoong\b/, '#c6c056'], [/\b(pesarattu|adai)\b/, '#bdb04b'],
  [/\b(besan|chilla|cheela)\b/, '#e4b23d'], [/\buttapam\b/, '#efd7a0'], [/\bthepla\b/, '#c9b46b'],
  [/\bragi\b/, '#8a5b45'], [/\b(bhakri|jowar|bajra|mudde)\b/, '#c9a978'], [/\bparatha\b/, '#e2b067']
];
const DRINK_COLORS: readonly ColorRule[] = [
  [/\bbanana\b/, '#efd89c'], [/\b(mango)\b/, '#f2b33b'], [/\b(berry|beet)\b/, '#b23a5a'],
  [/\b(sattu)\b/, '#ccb184'], [/\b(chaas)\b/, '#e9eee0'], [/\b(lassi|milk)\b/, '#f7f4ec']
];
const pick = <F extends string | null>(rules: readonly ColorRule[], text: string, fallback: F): string | F =>
  rules.find(([re]) => re.test(text))?.[1] ?? fallback;

function toppingsOf(text: string, ingredients: readonly string[]): string[] {
  const all = `${text} ${ingredients.join(' ')}`;
  const list: string[] = [];
  const add = (k: string, re: RegExp) => { if (list.length < 2 && re.test(all) && !list.includes(k)) list.push(k); };
  add('egg', /\b(egg|eggs|anda)\b/);
  add('paneer', /\b(paneer|tofu)\b/);
  add('prawn', /\b(prawns?|shrimp|jhinga)\b/);
  add('meat', /\b(chicken|mutton|lamb|fish|soya chaap|chaap|soya chunks?)\b/);
  add('keema', /\b(keema|kheema|minced|soya granules)\b/);
  add('beans', /\b(rajma|kidney beans|chickpeas?|chana|chole|lobia|black chana)\b/);
  add('sprouts', /\b(sprouts?|sprouted)\b/);
  add('peas', /\b(peas|matar)\b/);
  add('potato', /\b(potato|aloo)\b/);
  add('gobi', /\b(cauliflower|gobi)\b/);
  add('mushroom', /\bmushrooms?\b/);
  add('fruit', /\b(banana|apple|berries|pomegranate|fruit|mango)\b/);
  add('veg', /\b(tomato|cucumber|carrot|capsicum|beans|onion)\b/);
  return list;
}

/** What the dish looks like, as plain data. Exported for tests. */
export function dishLook(recipe: ArtRecipe) {
  const name = recipe.name.toLowerCase();
  const main = name.split(' with ')[0] ?? name;
  const ingredients = recipe.ingredients || [];
  const form = formOf(main);
  return {
    form,
    side: sideOf(name, main, form),
    sauce: pick(SAUCES, main, null) || pick(SAUCES, ingredients.join(' '), ZONE_SAUCE[recipe.zone] || '#e1b45c'),
    rice: pick(RICE_COLORS, main, '#f6efdc'),
    flat: pick(FLAT_COLORS, main, '#e2b067'),
    drink: pick(DRINK_COLORS, `${main} ${ingredients.join(' ')}`, '#f1e7cf'),
    toppings: toppingsOf(main, ingredients),
    creamy: /\b(makhani|butter|korma|malai|dal makhani)\b/.test(main),
    savoury: !/\b(porridge|oats|malt|fruit|smoothie|lassi|milk|kheer|halwa|shake)\b/.test(name)
  };
}

/* ---------- toppings ---------- */

function topping(kind: string, x: number, y: number, rand: Rng, s = 1): string {
  const r = (a: number, b: number) => a + rand() * (b - a);
  switch (kind) {
    case 'paneer': return `<rect x="${f(x - 2.3 * s)}" y="${f(y - 1.9 * s)}" width="${f(4.6 * s)}" height="${f(3.8 * s)}" rx="${f(0.9 * s)}" fill="#fbf5e6" stroke="#e0cfa8" stroke-width=".6" transform="rotate(${f(r(-25, 25))} ${f(x)} ${f(y)})"/>`;
    case 'egg': return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(3.6 * s)}" ry="${f(2.6 * s)}" fill="#fffdf6" stroke="#e7e2d3" stroke-width=".5"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(1.5 * s)}" fill="#f4b41a"/>`;
    case 'meat': return `<rect x="${f(x - 2.6 * s)}" y="${f(y - 2 * s)}" width="${f(5.2 * s)}" height="${f(4 * s)}" rx="${f(1.8 * s)}" fill="#8d3d1d" transform="rotate(${f(r(-30, 30))} ${f(x)} ${f(y)})"/><path d="M${f(x - 1.4 * s)} ${f(y - .6 * s)}h${f(2.6 * s)}" stroke="#5c2410" stroke-width=".7" stroke-linecap="round"/>`;
    case 'prawn': return `<path d="M${f(x - 2.6 * s)} ${f(y)}a${f(2.6 * s)} ${f(2.2 * s)} 0 1 1 ${f(4.4 * s)} ${f(1.4 * s)}" fill="none" stroke="#f08a4b" stroke-width="${f(1.8 * s)}" stroke-linecap="round"/>`;
    case 'keema': return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.1 * s)}" fill="#6b2a12"/>`;
    case 'beans': return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(1.7 * s)}" ry="${f(1.2 * s)}" fill="#c99a57" transform="rotate(${f(r(0, 180))} ${f(x)} ${f(y)})"/>`;
    case 'sprouts': return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(1.4 * s)}" ry="${f(1 * s)}" fill="#8fbf4a"/><path d="M${f(x + 1 * s)} ${f(y)}q${f(1.5 * s)} ${f(-1 * s)} ${f(2.4 * s)} ${f(.4 * s)}" stroke="#f3ecd2" stroke-width=".8" fill="none" stroke-linecap="round"/>`;
    case 'peas': return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.2 * s)}" fill="#6fb33e"/>`;
    case 'potato': return `<rect x="${f(x - 1.8 * s)}" y="${f(y - 1.5 * s)}" width="${f(3.6 * s)}" height="${f(3 * s)}" rx="${f(1 * s)}" fill="#f2cf63" transform="rotate(${f(r(-30, 30))} ${f(x)} ${f(y)})"/>`;
    case 'gobi': return `<g fill="#f6efd8" stroke="#ddd2b0" stroke-width=".4"><circle cx="${f(x - 1 * s)}" cy="${f(y)}" r="${f(1.4 * s)}"/><circle cx="${f(x + 1 * s)}" cy="${f(y - .3 * s)}" r="${f(1.4 * s)}"/><circle cx="${f(x)}" cy="${f(y - 1.3 * s)}" r="${f(1.3 * s)}"/></g>`;
    case 'mushroom': return `<path d="M${f(x - 2.4 * s)} ${f(y)}a${f(2.4 * s)} ${f(2 * s)} 0 0 1 ${f(4.8 * s)} 0z" fill="#9b7356"/><rect x="${f(x - .7 * s)}" y="${f(y)}" width="${f(1.4 * s)}" height="${f(1.6 * s)}" fill="#e9dcc8"/>`;
    case 'fruit': return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.6 * s)}" fill="${['#d9344f', '#f2c53d', '#7c4dbd', '#ef7f2e'][Math.floor(rand() * 4)]}"/>`;
    case 'veg': return `<rect x="${f(x - 1.6 * s)}" y="${f(y - 1.2 * s)}" width="${f(3.2 * s)}" height="${f(2.4 * s)}" rx=".8" fill="${['#e2483a', '#7cb342', '#9b59b6', '#f39c34'][Math.floor(rand() * 4)]}" transform="rotate(${f(r(-40, 40))} ${f(x)} ${f(y)})"/>`;
    default: return '';
  }
}

function leaves(rand: Rng, n: number, cx: number, cy: number, rx: number, ry: number): string {
  return scatter(rand, n, cx, cy, rx, ry, 2).map(([x, y]) =>
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="1.5" ry=".9" fill="${GARNISH}" transform="rotate(${f(rand() * 180)} ${f(x)} ${f(y)})"/>`
  ).join('');
}

/** Toppings spread over an elliptical surface, plus a coriander garnish on savoury food. */
function surface(look: DishLook, rand: Rng, cx: number, cy: number, rx: number, ry: number, { count = 6, s = 1 } = {}): string {
  let out = '';
  const kinds = look.toppings.length ? look.toppings : [];
  if (kinds.length) {
    const pts = scatter(rand, count, cx, cy, rx, ry);
    out += pts.map(([x, y], i) => topping(kinds[i % kinds.length] ?? 'veg', x, y, rand, s)).join('');
  }
  if (look.creamy) out += `<path d="M${f(cx - rx * .45)} ${f(cy + ry * .1)}q${f(rx * .25)} ${f(-ry * .5)} ${f(rx * .5)} 0t${f(rx * .45)} 0" fill="none" stroke="#fff7e6" stroke-width="1.4" stroke-linecap="round" opacity=".9"/>`;
  if (look.savoury) out += leaves(rand, 3, cx, cy, rx, ry);
  return out;
}

/* ---------- pieces ---------- */

const shadow = (cx: number, cy: number, rx: number) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="3.2" fill="#000" opacity=".1"/>`;

/** A katori seen from slightly above, filled with gravy. Spans x 6–58, y 19–56. */
function bowl(fill: string, inner: string, material: Material = STEEL): string {
  return `${shadow(32, 55, 21)}
    <path d="M6 28C7.5 47 18 54 32 54S56.5 47 58 28Z" fill="${material.body}"/>
    <path d="M11.5 34c2.5 9 9 14 18 15" fill="none" stroke="${material.hi}" stroke-opacity=".55" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="32" cy="28" rx="26" ry="9" fill="${material.rim}"/>
    <ellipse cx="32" cy="28.6" rx="22.4" ry="7.3" fill="${fill}"/>
    <ellipse cx="25" cy="26.4" rx="9" ry="2" fill="#fff" opacity=".16"/>
    ${inner}`;
}
const bowlSurface = (look: DishLook, rand: Rng, opts: { count?: number; s?: number }) => surface(look, rand, 32, 28.8, 19.5, 5.6, opts);

function plate(cx = 32, cy = 44, rx = 29, ry = 11.5) {
  return `${shadow(cx, cy + ry - 1, rx - 4)}
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${PLATE_RIM}"/>
    <ellipse cx="${cx}" cy="${cy - .8}" rx="${rx - 3.4}" ry="${ry - 2.6}" fill="${PLATE}"/>`;
}

function riceMound(color: string, cx: number, base: number, w: number, h: number, rand: Rng): string {
  const grains = scatter(rand, 9, cx, base - h * .5, w * .7, h * .35, 2).map(([x, y]) =>
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="1.3" ry=".55" fill="#fff" opacity=".7" transform="rotate(${f(rand() * 180)} ${f(x)} ${f(y)})"/>`).join('');
  return `<path d="M${cx - w} ${base}C${cx - w} ${base - h * .9} ${cx - w * .45} ${base - h} ${cx} ${base - h}S${cx + w} ${base - h * .9} ${cx + w} ${base}Z" fill="${color}"/>
    <path d="M${cx - w * .55} ${base - h * .55}q${w * .2} ${-h * .35} ${w * .5} ${-h * .4}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/>${grains}`;
}

function rotiStack(cx: number, cy: number): string {
  return [0, 1].map((k) => `<ellipse cx="${cx - k * 2}" cy="${cy - k * 3}" rx="15" ry="7" fill="${k ? '#ecc683' : '#e1b56d'}" stroke="#c99550" stroke-width=".6"/>`).join('') +
    `<g fill="#a86b2c" opacity=".55"><circle cx="${cx - 6}" cy="${cy - 4}" r="1.2"/><circle cx="${cx + 2}" cy="${cy - 5}" r="1"/><circle cx="${cx - 1}" cy="${cy - 1.5}" r="1.4"/><circle cx="${cx + 6}" cy="${cy - 2.5}" r=".9"/></g>`;
}

function pavBuns(cx: number, cy: number): string {
  return [-6, 6].map((dx) => `<path d="M${cx + dx - 8} ${cy}c0-7 4-10 8-10s8 3 8 10z" fill="#d9963f"/><path d="M${cx + dx - 5} ${cy - 6}q3-3 6-1" stroke="#f3c47a" stroke-width="1.2" fill="none" stroke-linecap="round"/>`).join('');
}

function toastSlice(cx: number, cy: number, topColor: string | null): string {
  return `<rect x="${cx - 11}" y="${cy - 9}" width="22" height="15" rx="4" fill="#c98f43"/><rect x="${cx - 9.5}" y="${cy - 7.5}" width="19" height="12" rx="3" fill="#ecc27a"/>` +
    (topColor ? `<ellipse cx="${cx}" cy="${cy - 1.5}" rx="7" ry="4" fill="${topColor}"/>` : '');
}

const small = (inner: string, tx: number, ty: number, s: number) => `<g transform="translate(${tx} ${ty}) scale(${s})">${inner}</g>`;

/* ---------- whole compositions ---------- */

function compose(look: DishLook, rand: Rng, recipe: ArtRecipe): string {
  switch (look.form) {
    case 'rice': {
      const top = surface(look, rand, 32, 35, 11, 5, { count: 4, s: .9 });
      const streaks = /biryani/i.test(recipe.name) ? '<path d="M24 36q4-3 8-1M33 31q3-2 6 0" stroke="#e07a1f" stroke-width="1.4" fill="none" stroke-linecap="round"/>' : '';
      return plate() + riceMound(look.rice, 32, 45, 18, 19, rand) + streaks + top;
    }
    case 'dosa':
      return plate() +
        small(bowl('#d9772b', ''), 36, 17, .42) +
        `<g transform="rotate(-14 30 42)"><rect x="5" y="36" width="44" height="12" rx="6" fill="#d8953a"/><rect x="7" y="38" width="40" height="4" rx="2" fill="#efc276" opacity=".7"/><ellipse cx="47" cy="42" rx="3.4" ry="6" fill="#b8742a"/></g>` +
        '<ellipse cx="14" cy="35" rx="4.5" ry="2.4" fill="#f4f1e6"/>';
    case 'flat': {
      const top = surface({ ...look, toppings: look.toppings.length ? look.toppings : ['veg'], savoury: look.savoury }, rand, 32, 41.5, 15, 5, { count: 6, s: .9 });
      const spots = scatter(rand, 6, 32, 41.5, 17, 6).map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="1.3" fill="#a5692b" opacity=".35"/>`).join('');
      return plate() + `<ellipse cx="32" cy="41.5" rx="21" ry="8.5" fill="${look.flat}"/><ellipse cx="29" cy="39.5" rx="12" ry="3.4" fill="#fff" opacity=".12"/>` + spots + top +
        (look.side === 'katori' ? small(bowl(look.sauce, ''), 38, 12, .4) : '');
    }
    case 'idli':
      return plate() + small(bowl('#d9772b', ''), 34, 14, .44) +
        [[16, 45], [28, 47], [22, 39]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="8" ry="4.2" fill="#f7f6f1" stroke="#e4e2da" stroke-width=".6"/><ellipse cx="${x}" cy="${y - 1.8}" rx="7" ry="3" fill="#fff"/>`).join('');
    case 'glass':
      return `${shadow(32, 56, 13)}
        <path d="M19 13h26l-3.5 40a3 3 0 0 1-3 2.7H25.5a3 3 0 0 1-3-2.7z" fill="#eef3f7" stroke="#d5dde4" stroke-width=".8"/>
        <path d="M20.3 22h23.4l-2.8 30.6a2.6 2.6 0 0 1-2.6 2.3H25.7a2.6 2.6 0 0 1-2.6-2.3z" fill="${look.drink}"/>
        <ellipse cx="32" cy="22" rx="11.7" ry="2.2" fill="#fff" opacity=".35"/>
        <path d="M25 26l1.6 24" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>
        <path d="M36 6l-3 30" stroke="#f2552c" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'wrap':
      return plate() + `<g transform="rotate(-18 32 40)">
        <rect x="9" y="34" width="38" height="13" rx="6.5" fill="#e8c483"/><path d="M14 36.5h26" stroke="#f6dba8" stroke-width="1.4" stroke-linecap="round"/>
        <ellipse cx="47" cy="40.5" rx="4.4" ry="6.5" fill="#f3e7cb"/><ellipse cx="47" cy="40.5" rx="3.2" ry="5.2" fill="${look.sauce}"/>
        <circle cx="46.2" cy="38.5" r="1.1" fill="#7cb342"/><circle cx="47.8" cy="42.4" r="1" fill="#fbf5e6"/></g>`;
    case 'sandwich':
      if (/\btoast\b/i.test(recipe.name) && !/sandwich/i.test(recipe.name)) {
        return plate() + toastSlice(25, 44, look.toppings.includes('egg') ? '#f2c54a' : look.sauce) + `<g transform="translate(13 -4)">${toastSlice(25, 44, null)}</g>`;
      }
      return plate() + [[-1, 0], [1, 1]].map(([k, o]) => {
        const x = 32 + k * 9;
        return `<path d="M${x - 10} ${47 - o}L${x + 10} ${47 - o}L${x} ${31 - o}Z" fill="#c98f43" stroke-linejoin="round"/>
          <path d="M${x - 8} ${45.5 - o}L${x + 8} ${45.5 - o}L${x} ${33.5 - o}Z" fill="#efcb86"/>
          <path d="M${x - 6} ${43 - o}h12" stroke="#6fae3e" stroke-width="2" stroke-linecap="round"/>
          <path d="M${x - 4.6} ${40.4 - o}h9.2" stroke="${look.toppings.includes('egg') ? '#f2c54a' : '#fbf5e6'}" stroke-width="2" stroke-linecap="round"/>`;
      }).join('');
    case 'salad': {
      const toppings = look.toppings.length ? [...new Set([...look.toppings, 'veg'])] : ['veg', 'beans'];
      const inner = surface({ ...look, toppings, creamy: false }, rand, 32, 28.8, 19.5, 5.6, { count: 11, s: 1 });
      return bowl('#a8cf6a', inner, CERAMIC);
    }
    case 'porridge': {
      const inner = surface({ ...look, toppings: look.toppings.length ? look.toppings : ['fruit'], savoury: false }, rand, 32, 28.8, 19, 5.4, { count: 7 });
      return bowl(/ragi/i.test(recipe.name) ? '#8a5b45' : /curd|yogurt/i.test(recipe.name) ? '#f6f3ec' : '#e6d2a6', inner, CERAMIC);
    }
    case 'grill': {
      const pieces = [[18, 43], [27, 46], [36, 42], [26, 38]].map(([x, y], i) =>
        `<rect x="${x - 5}" y="${y - 3.6}" width="10" height="7.2" rx="2.6" fill="${look.toppings.includes('paneer') ? '#f0d7a1' : '#c4552a'}" transform="rotate(${[-12, 8, -4, 14][i]} ${x} ${y})"/><path d="M${x - 3} ${y - 1}l2.4 2.6M${x} ${y - 2}l2.4 2.6" stroke="#5c2410" stroke-width=".9" stroke-linecap="round" opacity=".7"/>`).join('');
      return plate() + pieces +
        '<path d="M44 46a6 6 0 0 0 11-3.6z" fill="#f4d44d"/><path d="M45.6 45.4l7.6-2.6" stroke="#fff6c2" stroke-width=".8"/>' +
        '<ellipse cx="47" cy="36.5" rx="5" ry="2.2" fill="none" stroke="#b56fb0" stroke-width="1.2"/>' +
        leaves(rand, 3, 30, 42, 12, 4);
    }
    default: {
      const inner = bowlSurface(look, rand, { count: look.toppings.length ? 6 : 0 });
      if (look.side === 'roti') return rotiStack(20, 45) + small(bowl(look.sauce, inner), 20, 8, .7);
      if (look.side === 'rice') return plate() + riceMound(look.rice, 20, 47, 12, 13, rand) + small(bowl(look.sauce, inner), 24, 13, .62);
      if (look.side === 'appam') return plate() + '<ellipse cx="19" cy="45" rx="13" ry="6" fill="#f6f0e2" stroke="#dcc79a" stroke-width="1.6"/>' + small(bowl(look.sauce, inner), 24, 13, .62);
      if (look.side === 'pav') return pavBuns(18, 50) + small(bowl(look.sauce, inner), 22, 6, .68);
      if (look.side === 'toast') return plate() + toastSlice(18, 46, null) + small(bowl(look.sauce, inner), 24, 13, .62);
      if (look.side === 'salad') return plate() + scatter(rand, 8, 18, 45, 10, 4).map(([x, y]) => topping('veg', x, y, rand)).join('') + small(bowl(look.sauce, inner), 24, 13, .62);
      if (look.side === 'katori') return plate() + small(bowl('#e3a52e', ''), 2, 18, .5) + small(bowl(look.sauce, inner), 24, 13, .62);
      return bowl(look.sauce, inner);
    }
  }
}

/** The dish illustration as an inline SVG string (decorative: aria-hidden). */
export function dishArt(recipe: ArtRecipe): string {
  const look = dishLook(recipe);
  const rand = seeded(recipe.id || recipe.name);
  return `<svg class="dish" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${compose(look, rand, recipe)}</svg>`;
}
