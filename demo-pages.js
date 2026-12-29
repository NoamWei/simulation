// What the demo says about each experiment. The worlds themselves are in viewer/demo.py.
// To add an experiment, add an entry to both; the older ones stay as they are.
import { CALLS, dietColor, colorOf, KINDS } from "./draw.js";

const share = (all, test) => `${Math.round((100 * all.filter(test).length) / Math.max(1, all.length))}%`;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export const PAGES = {
  "001": {
    model: "food-specialization",
    worlds: [["separated", "מזון מופרד: A בצד אחד, B בשני"], ["mixed", "מזון אחיד: A ו-B בכל מקום"]],
    charts: [{ gene: 0, label: "הגן q: למעלה אוכלים רק A, למטה רק B", low: 0, high: 1, color: (v) => dietColor(v) }],
    summary: (genes) => {
      const q = genes.map((g) => g[0]);
      return `עכשיו: מתמחים ב-A (q מעל 0.75) ${share(q, (v) => v > 0.75)}, מתמחים ב-B (q מתחת ל-0.25) ${share(q, (v) => v < 0.25)}, אוכלים את שניהם ${share(q, (v) => v >= 0.25 && v <= 0.75)}.`;
    },
    knobs: {
      "resources.spatial_amplitude": ["הפרדה בין המזונות", "0: אחיד. 1: כל מזון בצד שלו"],
      "metabolism.tradeoff_exponent": ["מעריך ה-trade-off", "מעל 1: מי שאוכל משניהם מפסיד יכולת"],
      "metabolism.uptake_rate": ["קצב האכילה (c)", "גבוה: המזון במשבצת נגמר מהר"],
      "metabolism.maintenance_cost": ["מחיר הקיום", "אנרגיה לצעד, בנוסף ל-0.01 על תנועה"],
      "movement.step_std": ["אורך צעד", "במשבצות"],
      "resources.regrowth": ["קצב התחדשות המזון", ""],
      "mortality.background": ["תמותה אקראית", "סיכוי למות בכל צעד"],
      "mutation.std": ["גודל המוטציות", ""],
    },
    child: ([q]) => `q = ${q.toFixed(2)}`,
    brief: ([q]) => [["הגן q", q.toFixed(2)]], // for the small card over the world
    traits: ([q]) => [["q", `${q.toFixed(2)}, ${q > 0.6 ? "טוב יותר ב-A" : q < 0.4 ? "טוב יותר ב-B" : "אוכל את שניהם"}`]],
    ate: ([a, b]) => `אכל ${a.toFixed(3)} מ-A ו-${b.toFixed(3)} מ-B`,
    legend: 'כל עיגול הוא יצור. הצבע הוא הגן q: <i class="gradient" style="transform: scaleX(-1)"></i> מכחול (אוכל רק A) דרך לבן (גם וגם) עד כתום (אוכל רק B). הקשת סביבו היא האנרגיה, וכשהיא מתמלאת הוא מתרבה. הרקע הוא המזון שנשאר במשבצת: כחול A, כתום B.',
    rules: [
      "זז קצת בכיוון אקראי. הוא לא רואה את המזון.",
      "אוכל מהמשבצת שלו לפי q, ומתחלק עם מי שנמצא בה.",
      "משלם אנרגיה על קיום ותנועה, 0.04 בסך הכול בערכי הניסוי.",
      "מת אם נגמרה האנרגיה, או במקרה (סיכוי של 0.5%).",
      "מתרבה אם צבר 2.0 אנרגיה. הצאצא מקבל q כמעט זהה.",
    ],
    difference: "רק הגודל: 20 על 20 משבצות ולא 64 על 64, ולכן גם פחות יצורים, 586 בהתחלה ולא 6,000. הצפיפות וכל שאר הערכים זהים, כל עוד לא שינית אותם כאן.",
  },
  "002": {
    model: "size-speed",
    worlds: [
      ["base", "עולם הבסיס"],
      ["large", "מתחילים גדולים ואיטיים"],
      ["zone", "המזון מרוכז באזור אחד"],
      ["contest", "גדולים דוחקים קטנים"],
    ],
    charts: [
      { gene: 0, label: "גודל", low: 0.25, high: 4, log: true, color: () => "#6aabf1" },
      { gene: 1, label: "מהירות, במשבצות לצעד", low: 0.05, high: 2, log: true, color: (v) => colorOf("size-speed", [1, v]) },
    ],
    summary: (genes) => `עכשיו, אצל היצור האמצעי: גודל ${median(genes.map((g) => g[0])).toFixed(2)}, מהירות ${median(genes.map((g) => g[1])).toFixed(2)}.`,
    knobs: {
      "metabolism.size_cost": ["מחיר הגודל", "אנרגיה לצעד, כפול הגודל"],
      "metabolism.speed_cost": ["מחיר המהירות", "אנרגיה לצעד, כפול המהירות בריבוע"],
      "metabolism.base_cost": ["מחיר קבוע", "כל יצור משלם אותו, קטן כגדול"],
      "metabolism.uptake_exponent": ["רווח מגודל", "0: גוף גדול לא אוכל יותר. 1: אוכל ביחס ישר לגודלו"],
      "competition.contest_exponent": ["דחיקה", "0: אין. גבוה: גדולים לוקחים מקטנים"],
      "metabolism.speed_cost_size_exponent": ["משקל בתנועה", "0: מהירות עולה לכולם אותו דבר. גבוה: יקרה יותר לגדולים"],
      "resources.spatial_amplitude": ["ריכוז המזון באזור אחד", "0: אחיד"],
      "resources.regrowth": ["קצב התחדשות המזון", ""],
      "mortality.background": ["תמותה אקראית", "סיכוי למות בכל צעד"],
      "population.initial_size": ["גודל בהתחלה", ""],
      "population.initial_speed": ["מהירות בהתחלה", ""],
    },
    child: ([size, speed]) => `גודל ${size.toFixed(2)} ומהירות ${speed.toFixed(2)}`,
    brief: ([size, speed]) => [["גודל", size.toFixed(2)], ["מהירות", speed.toFixed(2)]],
    traits: ([size, speed]) => [["גודל", size.toFixed(2)], ["מהירות", `${speed.toFixed(2)} משבצות לצעד`]],
    ate: ([food]) => `אכל ${food.toFixed(3)}`,
    legend: 'כל עיגול הוא יצור. גודל העיגול הוא גודל הגוף, והצבע הוא המהירות: מאיטי (כהה) <i class="gradient speed" style="transform: scaleX(-1)"></i> עד מהיר (בהיר). הקשת סביבו היא האנרגיה, וכשהיא מתמלאת הוא מתרבה. הרקע הכחול הוא המזון שנשאר במשבצת.',
    rules: [
      "זז בכיוון אקראי. יצור מהיר זז רחוק יותר. הוא לא רואה את המזון.",
      "אוכל מהמשבצת שלו. יצור גדול פי 8 אוכל פי 4 מהר יותר.",
      "משלם אנרגיה. בערכי הניסוי: 0.015 קבוע, ועוד 0.015 כפול הגודל, ועוד 0.04 כפול המהירות בריבוע.",
      "מת אם נגמרה האנרגיה, או במקרה (סיכוי של 0.5%).",
      "מתרבה אם צבר אנרגיה של פי 2 מגודלו. הצאצא מקבל גודל ומהירות כמעט זהים.",
    ],
    difference: "רק גודל העולם: 28 על 28 משבצות ולא 64 על 64, ולכן גם פחות יצורים, 1,148 בהתחלה ולא 6,000. הצפיפות וכל שאר הערכים זהים, כל עוד לא שינית אותם כאן.",
  },
};

Object.assign(PAGES, {
  "003": {
    ...PAGES["002"],
    model: "moving-body",
    worlds: [
      ["physics", "מחיר לפי פיזיקה"],
      ["separate", "להשוואה: המחיר הנפרד של ניסוי 002"],
      ["contest", "מחיר לפי פיזיקה, וגדולים דוחקים קטנים"],
      ["contest_zone", "דחיקה, והמזון מרוכז באזור אחד"],
    ],
    knobs: {
      "metabolism.speed_cost_size_exponent": ["השפעת הגודל על מחיר התנועה", "0: אין. 1: אנרגיה קינטית, גוף כפול משלם כפול"],
      "metabolism.size_cost_exponent": ["איך מחיר הגוף גדל עם הגודל", "1: ביחס ישר. 0.75: חוק קלייבר, גדול חסכוני יותר ליחידת גוף"],
      ...Object.fromEntries(Object.entries(PAGES["002"].knobs).filter(([name]) => name !== "metabolism.speed_cost_size_exponent")),
      "metabolism.size_cost": ["מחיר הגוף", "אנרגיה לצעד בגודל 1, גם בעמידה במקום"],
      "metabolism.speed_cost": ["מחיר התנועה", "אנרגיה לצעד בגודל 1, כפול המהירות בריבוע"],
    },
    rules: [
      PAGES["002"].rules[0],
      PAGES["002"].rules[1],
      "משלם אנרגיה: מחיר קבוע, ועוד מחיר גוף (0.015 כפול הגודל בחזקת ¾), ועוד מחיר תנועה (0.04 כפול הגודל כפול המהירות בריבוע). לכן מהירות יקרה יותר לגוף גדול.",
      PAGES["002"].rules[3],
      PAGES["002"].rules[4],
    ],
  },
});

const quarter = (all, test) => `${Math.round((100 * all.filter(test).length) / Math.max(1, all.length))}%`;
Object.assign(PAGES, {
  "004": {
    ...PAGES["003"],
    model: "wide-body",
    worlds: [
      ["old", "כמו הסימולציה הישנה: משלמים רק על זמן"],
      ["old_order", "כמו הישנה, וגם הוותיק אוכל ראשון"],
      ["old_newest", "כמו הישנה, וגם הצאצא אוכל לפני ההורה"],
      ["free", "דחיקה: גודל ומהירות חופשיים"],
      ["tied", "דחיקה: רוחב כפול מהירות קבוע"],
      ["tied_pieces", "דחיקה, רוחב כפול מהירות קבוע, ומזון בחתיכות"],
      ["no_contest", "להשוואה: גודל ומהירות חופשיים, בלי דחיקה"],
    ],
    charts: [
      { of: (c) => c.width, label: "רוחב הגוף, במשבצות", low: 0.1, high: 10, log: true, color: (v) => colorOf("wide-body", null, v) },
      { gene: 1, label: "מהירות, במשבצות לצעד", low: 0.05, high: 2, log: true, color: () => "#d9d9d9" },
    ],
    summary: (genes, creatures) => {
      const w = creatures.map((c) => c.width);
      return `עכשיו: גדולים (רוחב מעל 2) ${quarter(w, (v) => v > 2)}, בינוניים ${quarter(w, (v) => v >= 1 && v <= 2)}, קטנים (רוחב מתחת ל-1) ${quarter(w, (v) => v < 1)}.`;
    },
    brief: ([size, speed], c) => [["גודל", size.toFixed(2)], ["רוחב", c.width.toFixed(2)], ["מהירות", speed.toFixed(2)]],
    traits: ([size, speed], c) => [["גודל", size.toFixed(2)], ["רוחב", `${c.width.toFixed(2)} משבצות`], ["מהירות", `${speed.toFixed(2)} משבצות לצעד`]],
    knobs: {
      ...PAGES["003"].knobs,
      "competition.contest_exponent": ["דחיקה", "0: מתחלקים לפי שטח. גבוה: הגדול לוקח כמעט הכול ממי שתחתיו"],
      "mutation.size_std": ["גודל המוטציות בגודל", "כמה צאצא שונה מההורה. 0.12: בערך 12%"],
      "mutation.speed_std": ["גודל המוטציות במהירות", "לא משפיע כשהמהירות נקבעת מהרוחב"],
      "movement.width_times_speed": ["רוחב כפול מהירות", "0: שתי תכונות חופשיות. מעל 0: המכפלה קבועה, וגדול הוא תמיד איטי"],
      "metabolism.uptake_exponent": ["כמה שטח גוף תופס", "0: תמיד משבצת אחת. 0.67: גוף של 8 תופס 4 משבצות. 2: הגודל הוא הרוחב"],
      "mutation.largest_size": ["הגודל הכי גדול האפשרי", "0: אין גבול"],
      "metabolism.uptake_rate": ["קצב אכילה מכל משבצת", "5: כמעט כל המזון שהגוף מכסה נאכל בצעד אחד"],
      "resources.capacity": ["כמה מזון נכנס במשבצת", ""],
    },
    legend: 'כל ריבוע הוא יצור, והוא מכסה בדיוק את המשבצות שהוא אוכל מהן. הצבע הוא הרוחב: מקטן <i class="gradient size" style="transform: scaleX(-1)"></i> עד גדול. ירוק הוא מזון שנשאר במשבצת.',
    rules: [
      PAGES["002"].rules[0],
      "אוכל מכל המשבצות שהגוף שלו מכסה.",
      "כשכמה גופים מכסים אותה משבצת: בעולמות הדחיקה הגדול לוקח כמעט הכול. בעולם שכמו הישן הם אוכלים לפי תור שמוגרל מחדש בכל צעד, או שהוותיק ראשון.",
      "משלם אנרגיה: בעולמות שכמו הישן, 0.02 לצעד לכולם. בעולמות הדחיקה גם על הגוף ועל התנועה, כמו בניסוי 003.",
      "מת אם נגמרה האנרגיה. בעולמות הדחיקה גם במקרה (סיכוי של 0.5%).",
      "מתרבה אם צבר מספיק: בעולמות שכמו הישן 2.0 לכולם, ובעולמות הדחיקה פי 2 מגודלו. הצאצא דומה להורה, עם שינוי של בערך 12%.",
    ],
    difference: "העולמות כאן קטנים: 32 על 32 משבצות בעולם שכמו הישן, ו-48 על 48 בעולמות הדחיקה. בעולם קטן למזל יש משקל גדול, גם בעליות ובירידות של הגודל.",
  },
});

/** Length of the cycle in [step, prey, predators, grass] points, and how far predators lag. */
function cycleOf(points) {
  const n = points.length, every = n > 1 ? points[1][0] - points[0][0] : 0;
  if (n < 120) return null;
  const centred = (k) => { const v = points.map((p) => p[k]), m = v.reduce((a, b) => a + b, 0) / n; return v.map((x) => x - m); };
  const prey = centred(1), predators = centred(2);
  const size = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  const together = (a, b, lag) => { let s = 0; for (let i = Math.max(0, -lag); i + Math.max(0, lag) < n; i++) s += a[i] * b[i + lag]; return s / (size(a) * size(b) || 1); };
  // The correlation of the numbers with themselves falls below zero and climbs back after a period.
  let below = false, lowest = 1, period = 0, climb = 0;
  for (let lag = 1; lag < n / 2.5; lag++) {
    const r = together(prey, prey, lag);
    below ||= r < 0;
    if (!below) continue;
    lowest = Math.min(lowest, r);
    if (r - lowest > climb) { climb = r - lowest; period = lag; }
  }
  if (climb < 0.4) return null;
  let lag = 0, best = -2;
  for (let k = -Math.floor(period / 2); k <= period / 2; k++) { const r = together(prey, predators, k); if (r > best) { best = r; lag = k; } }
  return { period: period * every, lag: lag * every };
}

Object.assign(PAGES, {
  "005": {
    model: "predator-prey",
    lines: true,
    worlds: [
      ["cycle", "עולם הבסיס: מחזור"],
      ["poor", "מעט עשב: כמעט בלי מחזור"],
      ["rich", "הרבה עשב: המחזור גדל עד קריסה"],
      ["mixed", "כולם קופצים לכל מקום: אין אזורים נפרדים"],
      ["alone", "להשוואה: בלי טורפים"],
    ],
    charts: [
      { label: "כמה נטרפים (כחול) וטורפים (אדום), ב-5,000 הצעדים האחרונים", lines: [[1, KINDS.prey], [2, KINDS.predator]] },
      { label: "כמה עשב יש במשבצת, בממוצע", lines: [[3, KINDS.grass]], least: 0.5 },
      { label: "הלולאה: נטרפים לרוחב, טורפים לגובה. הנקודה היא עכשיו", loop: [1, 2] },
    ],
    summary: (points) => {
      if (!points.length) return "";
      const [, prey, predators] = points.at(-1), now = `עכשיו: ${prey} נטרפים, ${predators} טורפים.`;
      if (!predators || !prey) return `${now} ${prey ? "בלי טורפים" : "בלי נטרפים"} אין מחזור של טורף ונטרף.`;
      const cycle = cycleOf(points.filter(([at]) => at >= 500)); // the start is not typical
      return cycle ? `${now} המחזור נמשך כ-${cycle.period} צעדים, ושיא הטורפים מגיע כ-${cycle.lag} צעדים אחרי שיא הנטרפים.`
        : `${now} עוד אין מחזור ברור למדידה.`;
    },
    knobs: {
      "resources.capacity": ["כמה עשב נכנס במשבצת", "הפרמטר הכי מעניין: מעט, אין מחזור. הרבה, המחזור מתחזק עד הכחדה"],
      "resources.regrowth": ["קצב צמיחת העשב", ""],
      "predator.catch_probability": ["סיכוי לתפוס נטרף", "לכל נטרף שנמצא באותה משבצת, בכל צעד"],
      "predator.digestion": ["זמן עיכול", "כמה צעדים טורף לא צד אחרי ארוחה"],
      "predator.efficiency": ["כמה אנרגיה עוברת לטורף", "0.3: טורף מקבל 30% מהאנרגיה שהייתה לנטרף"],
      "predator.upkeep": ["מחיר הקיום של טורף", "אנרגיה לצעד. גבוה: טורפים רעבים מתים מהר"],
      "movement.predator_step": ["אורך הצעד של טורף", "במשבצות"],
      "movement.prey_step": ["אורך הצעד של נטרף", "במשבצות"],
      "metabolism.uptake_rate": ["קצב האכילה של נטרף", ""],
      "metabolism.upkeep": ["מחיר הקיום של נטרף", "אנרגיה לצעד"],
      "mortality.background": ["תמותה אקראית", "סיכוי למות בכל צעד, לכולם"],
      "population.initial_prey": ["נטרפים בהתחלה", ""],
      "population.initial_predators": ["טורפים בהתחלה", ""],
    },
    child: () => "מאותו מין",
    traits: ([kind]) => [["מין", kind ? "טורף" : "נטרף"]],
    ate: ([grass], [kind]) => (kind ? "לא אוכל עשב" : `אכל ${grass.toFixed(3)} עשב`),
    legend: `כל עיגול הוא יצור: <b style="color:${KINDS.prey}">כחול</b> הוא נטרף, <b style="color:${KINDS.predator}">אדום וגדול יותר</b> הוא טורף. הרקע הירוק הוא העשב שנשאר במשבצת. במהירות של 4 או 20 צעדים בשנייה, הקשת סביב יצור היא האנרגיה, וכשהיא מתמלאת הוא מתרבה.`,
    rules: [
      "זז בכיוון אקראי. טורף זז רחוק יותר. אף אחד לא רואה כלום.",
      "נטרף אוכל עשב מהמשבצת שלו, ומתחלק עם הנטרפים שנמצאים בה. טורף לא אוכל עשב.",
      "טורף רעב מנסה לצוד במשבצת שלו: סיכוי של 40% לכל נטרף שיש בה. הוא תופס לכל היותר אחד, מקבל 30% מהאנרגיה שלו, ולא צד במשך 10 צעדים.",
      "משלם אנרגיה: נטרף 0.03, טורף 0.02. מי שנגמרה לו האנרגיה מת, וגם במקרה (סיכוי של 0.5%).",
      "מתרבה אם צבר 2.0 אנרגיה. הצאצא זהה להורה: בניסוי הזה אין מוטציות ואין אבולוציה.",
    ],
    difference: "רק הגודל: 32 על 32 משבצות ולא 64 על 64, ולכן גם רבע מהיצורים. בעולם קטן קל יותר להיכחד במקרה. שאר הערכים זהים, כל עוד לא שינית אותם כאן.",
  },
});

const towards = (response) => (response < -0.05 ? "מתרחק מקריאות" : response > 0.05 ? "נמשך לקריאות" : "כמעט לא מגיב לקריאות");
Object.assign(PAGES, {
  "006": {
    model: "calls",
    lines: true,
    worlds: [
      ["language", "מתחילים עם שפה: קוראים רק כשרואים טורף"],
      ["frozen", "אותה שפה, בלי אבולוציה: אי אפשר לרמות"],
      ["deaf", "אותה שפה, אבל כולם חירשים"],
      ["random", "מתחילים בלי שפה: גנים אקראיים"],
      ["sharing", "מתחילים עם שפה, ומי שבאותה משבצת חייב לחלוק"],
      ["family", "משפחות נשארות קרוב, וקריאה יקרה"],
      ["family_lot", "להשוואה: אותו דבר, אבל האזעקה בהגרלה ולא מספרת כלום"],
    ],
    charts: [
      { label: "כמה נטרפים (כחול) וטורפים (אדום), ב-5,000 הצעדים האחרונים", lines: [[1, KINDS.prey], [2, KINDS.predator]] },
      { label: "עוצמת הקריאה, בממוצע: כשרואים טורף (כתום) וכשלא רואים (צהוב). ככל שהקווים רחוקים, הקריאה מספרת יותר", lines: [[4, CALLS.alarm], [5, CALLS.calm]], range: [0, 1] },
      { label: "התגובה לקריאה, בממוצע: למטה בורחים ממנה, למעלה נמשכים אליה", lines: [[6, CALLS.response]], range: [-1, 1] },
    ],
    summary: (points) => {
      if (!points.length) return "";
      const [, prey, predators, , alarm, calm, response] = points.at(-1), now = `עכשיו: ${prey} נטרפים, ${predators} טורפים.`;
      if (!prey) return now;
      return `${now} נטרף ממוצע קורא בעוצמה ${alarm.toFixed(2)} כשהוא רואה טורף ו-${calm.toFixed(2)} כשהוא לא רואה, ו${towards(response)} (${response.toFixed(2)}).`;
    },
    knobs: {
      ...PAGES["005"].knobs,
      "resources.capacity": ["כמה עשב נכנס במשבצת", ""],
      "communication.cost": ["מחיר הקריאה", "אנרגיה לקריאה בעוצמה מלאה. בלי קריאה, צעד עולה לנטרף 0.03"],
      "sharing.rate": ["חלוקת אנרגיה בין נטרפים באותה משבצת", "0: אין. 1: כולם במשבצת נהיים שווים בכל צעד"],
      "communication.reaction_step": ["כמה אפשר לזוז בגלל קריאה", "במשבצות. 0: כולם חירשים"],
      "communication.sight": ["מאיזה מרחק רואים טורף", "במשבצות"],
      "communication.hearing": ["מאיזה מרחק שומעים קריאה", "במשבצות"],
      "mutation.std": ["גודל המוטציות", "0: אין אבולוציה"],
      "population.initial_variety": ["כמה אקראיים הגנים בהתחלה", "0: כולם מתחילים עם שלושת הגנים שלמטה. 1: גנים אקראיים לגמרי"],
      "population.initial_alarm": ["בהתחלה: קריאה כשרואים טורף", "לא משפיע כשהגנים אקראיים לגמרי"],
      "population.initial_calm": ["בהתחלה: קריאה כשלא רואים טורף", "לא משפיע כשהגנים אקראיים לגמרי"],
      "population.initial_response": ["בהתחלה: תגובה לקריאה", "מינוס 1: בורחים ממנה. 1: נמשכים אליה. לא משפיע כשהגנים אקראיים לגמרי"],
    },
    child: ([kind, alarm, calm, response]) => (kind ? "טורף כמוהו" : `קריאות ${alarm.toFixed(2)} ו-${calm.toFixed(2)}, תגובה ${response.toFixed(2)}`),
    brief: ([kind, alarm, calm, response]) => (kind ? [["מין", "טורף"]] : [["קריאה כשיש טורף", alarm.toFixed(2)], ["קריאה כשאין", calm.toFixed(2)], ["תגובה", response.toFixed(2)]]),
    traits: ([kind, alarm, calm, response]) => (kind ? [["מין", "טורף"]] : [
      ["מין", "נטרף"], ["קורא כשרואה טורף", alarm.toFixed(2)], ["קורא כשלא רואה", calm.toFixed(2)], ["תגובה", `${response.toFixed(2)}, ${towards(response)}`],
    ]),
    ate: PAGES["005"].ate,
    legend: `העיגולים הקטנים הם נטרפים. <b style="color:${KINDS.prey}">כחול</b> כמעט לא קורא כשאין טורף, ו<b style="color:${CALLS.calm}">צהוב</b> קורא גם אז. <b style="color:${KINDS.predator}">אדום וגדול</b> הוא טורף, וירוק הוא עשב. במהירות של 4 או 20 צעדים בשנייה, הקשת הירוקה סביב יצור היא האנרגיה. כמה יצור קורא עכשיו רואים כשלוחצים עליו.`,
    rules: [
      "כל נטרף מסתכל אם יש טורף במרחק של עד 0.7 משבצת, וקורא בעוצמה שהגנים שלו קובעים: גן אחד למקרה שהוא רואה טורף וגן אחד למקרה שלא. קריאה עולה אנרגיה ונמשכת צעד אחד.",
      "כולם זזים בכיוון אקראי. נטרף ששומע אחרים, עד 2 משבצות ממנו, זז גם לכיוון שלהם או הרחק מהם, לפי גן שלישי. לכל היותר משבצת אחת.",
      "מי שרואה טורף לא יכול לברוח בעצמו, כדי שנראה רק מה הקריאות עושות. הטורפים לא רואים, לא שומעים ולא מתפתחים.",
      "אוכלים, צדים, משלמים, מתים ומתרבים כמו בניסוי 005.",
      "צאצא של נטרף מקבל את שלושת הגנים כמעט זהים. שום חוק לא אומר מה המשמעות של קריאה.",
    ],
    difference: "עוד אין ניסוי מלא. זה עולם קטן לצפייה: 40 על 40 משבצות. הטורפים והנטרפים כאן איטיים יותר מאשר ב-005, כי כשהטורף מהיר האזהרה מגיעה מאוחר מדי.",
  },
});

Object.assign(PAGES, {
  "007": {
    ...PAGES["006"],
    model: "islands",
    worlds: [
      ["large", "16 איים, מתחילים עם שפה"],
      ["small", "36 איים קטנים, מתחילים עם שפה"],
      ["small_lot", "36 איים קטנים, אזעקה בהגרלה: לא מספרת כלום"],
      ["small_deaf", "36 איים קטנים, כולם חירשים"],
      ["random", "16 איים, גנים אקראיים"],
    ],
    knobs: { "movement.migration": ["קצב המעבר בין איים", "סיכוי של כל יצור, בכל צעד, לעבור לאי אקראי אחר. 0: כל אי לבד"], ...PAGES["006"].knobs },
    legend: `${PAGES["006"].legend} הקווים הבהירים הם הגבולות בין האיים.`,
    rules: [
      "העולם מחולק לאיים. מי שיוצא מצד אחד של אי נכנס מהצד השני של אותו אי, וקריאות, עשב וציד נשארים בתוכו.",
      "בכל צעד יש לכל יצור, טורף או נטרף, סיכוי קטן לעבור לאי אקראי אחר. שום חוק לא משווה בין איים ולא נותן פרס לאי.",
      ...PAGES["006"].rules,
    ],
    difference: "עוד אין ניסוי מלא. זה עולם קטן לצפייה. באיים הקטנים הטורפים נכחדים לעיתים קרובות, ואז האזעקה כמעט לא בשימוש. לכן כדאי להשוות לעולם של האזעקה בהגרלה.",
  },
});

Object.assign(PAGES, {
  "008": {
    ...PAGES["006"],
    model: "mob",
    worlds: [
      ["none", "מתחילים בלי כלום: אף אחד לא תוקף ולא קורא"],
      ["random", "מתחילים עם גנים אקראיים"],
      ["three", "גנים אקראיים, וצריך שלושה תוקפים"],
      ["help", "מתחילים עם קריאה לעזרה: כולם קוראים, באים ותוקפים"],
      ["deaf", "גנים אקראיים, וכולם חירשים"],
    ],
    charts: [
      PAGES["006"].charts[0],
      { label: "הסיכוי לתקוף טורף שנמצא באותה משבצת, בממוצע", lines: [[7, "#8fe388"]], range: [0, 1] },
      ...PAGES["006"].charts.slice(1),
    ],
    summary: (points) => {
      const text = PAGES["006"].summary(points);
      return points.length && points.at(-1)[1] ? `${text} הוא תוקף ב-${Math.round(100 * points.at(-1)[7])}% מהמקרים.` : text;
    },
    knobs: {
      "attack.needed": ["כמה תוקפים צריך כדי להבריח טורף", "כולם באותו צעד ועל אותו טורף"],
      "attack.rest": ["כמה צעדים טורף שהוברח לא צד", "אחרי הצעד שבו הבריחו אותו. אחרי אכילה הוא לא צד 10 צעדים"],
      "attack.cost": ["מחיר התקפה", "אנרגיה לכל תוקף, גם אם לא הצליחו. צעד רגיל עולה לנטרף 0.03"],
      "population.initial_attack": ["בהתחלה: סיכוי לתקוף", "לא משפיע כשהגנים אקראיים לגמרי"],
      ...PAGES["006"].knobs,
      "population.initial_variety": ["כמה אקראיים הגנים בהתחלה", "0: כולם מתחילים עם ארבעת הגנים שבמחוונים. 1: גנים אקראיים לגמרי"],
    },
    child: (genes) => PAGES["006"].child(genes) + (genes[0] ? "" : `, תוקף ${genes[4].toFixed(2)}`),
    brief: (genes) => [...PAGES["006"].brief(genes), ...(genes[0] ? [] : [["סיכוי לתקוף", genes[4].toFixed(2)]])],
    traits: (genes) => [...PAGES["006"].traits(genes), ...(genes[0] ? [] : [["סיכוי לתקוף", genes[4].toFixed(2)]])],
    legend: `העיגולים הקטנים הם נטרפים. <b style="color:${KINDS.prey}">כחול</b> כמעט לא תוקף טורפים, ו<b style="color:${CALLS.calm}">צהוב</b> תוקף כמעט תמיד. <b style="color:${KINDS.predator}">אדום וגדול</b> הוא טורף, וירוק הוא עשב. שימו לב שב-006 הצבעים אומרים משהו אחר. כשלוחצים על טורף, ״מעכל עוד״ אומר כמה צעדים הוא לא יצוד, גם אם פשוט הוברח.`,
    rules: [
      "הקריאות והתנועה הן כמו ב-006.",
      "חדש: לכל נטרף יש גן רביעי, הסיכוי שיתקוף כשיש טורף במשבצת שלו. הוא לא יודע אם גם אחרים תוקפים. אם יש כמה טורפים, הוא תוקף אחד מהם באקראי.",
      "טורף ששני נטרפים או יותר תקפו באותו צעד לא צד בצעד הזה ובצעד שאחריו. תוקף יחיד משלם אנרגיה ולא משיג כלום.",
      "ההתקפה עוזרת לכל מי שבמשבצת, גם למי שלא תקף ולא שילם.",
      "אחר כך צדים, משלמים, מתים ומתרבים כרגיל. שום חוק לא קושר בין קריאה להתקפה.",
    ],
    difference: "עוד אין ניסוי מלא. זה עולם קטן לצפייה: 40 על 40 משבצות. הערך של צעד אחד בלי ציד נבחר אחרי ניסיונות, כי במנוחה ארוכה יותר הטורפים נכחדו לעיתים קרובות.",
  },
});
