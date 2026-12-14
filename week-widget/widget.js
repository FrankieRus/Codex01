const M = Modifier, { Normal, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically;
const K = { ground: ColorProvider("#B5EBEF", "#0A3A42"), ink: ColorProvider("#06343B", "#FFFFFF"), soft: ColorProvider("#39696F", "#B6C4C6"), muted: ColorProvider("#3A6B71", "#8CA2A6"), box: ColorProvider("#D6F4F6", "#082D33"), line: ColorProvider("#73A5AB", "#67858A"), accent: ColorProvider("#0A5A66", "#8EE3EB"), onAccent: ColorProvider("#FFFFFF", "#0A3A42"), track: ColorProvider("#97CCD0", "#345B62") };
const LOC = "nl-NL";

// DATES
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);

// SYSTEM
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const well = (K, m, ...kids) => Column(m.background(K.box, RoundedCornerShape(16)).padding({ horizontal: 14, vertical: 12 }), ...kids);
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const str = v => (typeof v === "string" ? v : "");
const EVERY = 30, LATE = (EVERY - 1) * 60000;

const week = (now, zone) => weekOf(dayOf(now, zone), 1);   // Monday to Sunday
const iso = day => { const p = partsOf(day), z = v => String(v).padStart(2, "0"); return p.year + "-" + z(p.month) + "-" + z(p.n) + "T00:00:00"; };
const okLink = u => (typeof u === "string" && u.startsWith("https://www.google.com/") ? u : null);
const noun = n => (n === 1 ? "1 afspraak" : n + " afspraken");

// Google sends only the calendar's own keys when the week is empty: that is an empty list.
const rowsOf = ({ data: d }) => {
  if (!d || typeof d !== "object") throw new Error("list_events gave another shape");
  const list = d.events ?? (d.nextPageToken ? null : []);
  if (!Array.isArray(list)) throw new Error("list_events gave another shape");
  return list.filter(e => e && e.id && e.start && e.status !== "cancelled" && !(Array.isArray(e.attendees) && e.attendees.some(a => a && a.self && a.responseStatus === "declined")))
    .map(e => {
      const title = str(e.summary) || "Geen titel", url = okLink(e.htmlLink), id = String(e.id);
      if (!e.start.dateTime && e.start.date) { const d0 = dayOf(e.start.date), d1 = e.end?.date ? dayOf(e.end.date) : d0 + 1; return isNaN(d0) ? null : { id, title, url, allDay: true, d0, d1: Math.max(d1 || 0, d0 + 1) }; }
      const a = Date.parse(e.start.dateTime), b = Date.parse(e.end?.dateTime);
      return isNaN(a) ? null : { id, title, url, allDay: false, a, b: isNaN(b) ? a : b };
    }).filter(Boolean).slice(0, 90);
};

widget = {
  initialState: { rows: [], wk: null, at: 0 }, refreshMinutes: EVERY,
  async load(ctx) {
    const w = week(ctx.now, ctx.timeZone);
    const r = await connector.call("list_events", { startTime: iso(w[0]), endTime: iso(w[0] + 7), orderBy: "startTime", pageSize: 50 });
    ctx.state.rows = rowsOf(r); ctx.state.wk = w[0]; ctx.state.at = ctx.now;
  },
  // A new picture when an appointment starts or ends, and at midnight.
  timeline(ctx) {
    const marks = ctx.state.rows.filter(r => !r.allDay).flatMap(r => [r.a, r.b]).filter(t => t > ctx.now && t < ctx.now + 2 * DAY).map(t => ({ at: t + 1000, state: {} }));
    return [...marks, ...midnights(ctx.now, 2)].sort((x, y) => x.at - y.at).slice(0, 30);
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), s = ctx.state, zone = ctx.timeZone, now = ctx.now, today = dayOf(now, zone), w = week(now, zone);
    const fresh = s.wk === w[0], rows = fresh ? s.rows : [], failed = !!ctx.loadError && now - s.at > LATE;
    const small = ctx.size === "small", high = H >= 280, narrow = W < 250, flat = !high && !narrow, V = H < 130 ? 12 : E, fs = Math.min(ctx.fontScale, 1.3);
    // Short times: "13:00", or "1 pm" / "5:30 am" with a 12-hour clock.
    const time = t => { const p = {}; for (const { type, value } of formatOf("en-US", { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: zone }).formatToParts(new Date(t))) p[type] = value;
      const h = +p.hour % 24, m = p.minute; return ctx.units?.hours === 12 ? (h % 12 || 12) + (m !== "00" ? ":" + m : "") + (h < 12 ? " am" : " pm") : String(h).padStart(2, "0") + ":" + m; };
    const tagDay = r => Math.max(r.allDay ? r.d0 : dayOf(r.a, zone), today);
    const order = r => (r.allDay ? tagDay(r) * DAY - 14 * 3600000 : Math.max(r.a, dayAt(1970, 1, 1)));
    const list = rows.filter(r => (r.allDay ? r.d1 > today : r.b > now) && tagDay(r) <= w[6]).sort((x, y) => order(x) - order(y));
    const n = list.length;

    // Head: the count of what is still to come this week, and Refresh at its end.
    const again = small && n && !failed ? null : disc("arrowClockwise", "Vernieuwen", action("refresh"), K.track, K.ink, M, 32);
    const word = (n === 1 ? "afspraak" : "afspraken") + (small ? "" : " deze week");
    // Narrow: the count large, its words under it. Large: 1 head line. Low: the rows alone, the count beside them only where wide. Refresh at the top end.
    const hw = flat && W >= 480 ? Math.min(160, Math.round(W * 0.22)) : 0;
    const head = flat ? (hw ? Column(M.width(hw).fillMaxHeight(), { verticalArrangement: Arrangement.spacedBy(4) }, say(fresh ? n : "Week", fresh ? 28 : 20, Bold, K.ink), fresh ? say(word, 13, Normal, K.soft, M, { maxLines: 2 }) : null) : null)
      : narrow ? Column(M.fillMaxWidth(), { verticalArrangement: Arrangement.spacedBy(4) },
        Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(8), verticalAlignment: middle }, say(fresh ? n : "Week", fresh ? 28 : 20, Bold, K.ink, M.weight(1)), again),
        fresh && (n || !small) ? say(word, 13, Normal, K.soft, M, { maxLines: 2 }) : null)
      : Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(8), verticalAlignment: middle }, say(fresh ? noun(n) + " deze week" : "Deze week", 17, SemiBold, K.ink, M.weight(1), { maxLines: 2 }), again);
    const headH = flat ? 0 : narrow ? (small ? 56 : 70) : 32;
    // Room for each row, and so how wide the day tag is.
    const rowW = flat ? W - 2 * E - (hw ? hw + 16 : 0) - (again ? 48 : 0) : W - 2 * E, cols = rowW >= 560 ? 2 : 1, colW = cols > 1 ? (rowW - 20) / 2 : rowW;
    const big = 1, tw = Math.round((colW < 200 ? 40 : 48) * big * fs), gap = colW < 200 ? 8 : 12, textW = colW - tw - gap, short = narrow || textW < 170;
    // A tag with the day: the next appointment has the lit tag. In small it is the largest part.
    const dayTag = (d, lit) => Column(M.width(tw).heightIn({ min: 38 }).background(lit ? K.accent : K.track, RoundedCornerShape(10)).padding({ vertical: 3 }), { horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.spacedBy(4, middle) },
      say(sayDay(d, LOC, { weekday: "short" }), 13, Normal, lit ? K.onAccent : K.ink), say(partsOf(d).n, 13, Bold, lit ? K.onAccent : K.ink));

    // Tall and large: the 7 days of the week, with how many appointments each has, today lit.
    const counts = w.map(d => rows.filter(r => (r.allDay ? r.d0 <= d && d < r.d1 : dayOf(r.a, zone) === d)).length);
    const strip = !high ? null : Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(narrow ? 2 : 4) }, w.map((d, i) => {
      const isToday = d === today, c = counts[i];
      return Column(M.weight(1).semantics({ contentDescription: sayDay(d, LOC, { weekday: "long", day: "numeric", month: "long" }) + ": " + (fresh ? noun(c) : "nog niet geladen") }), { horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.spacedBy(4) },
        say(sayDay(d, LOC, { weekday: W >= 250 ? "short" : "narrow" }), 13, isToday ? Bold : Normal, isToday ? K.ink : K.soft, M, narrow ? { autoSize: TextAutoSize.StepBased({ minFontSize: 9, maxFontSize: 13 }) } : {}),
        Box(M.fillMaxWidth().height(28).background(isToday ? K.accent : c ? K.track : K.box, RoundedCornerShape(8)), { contentAlignment: Alignment.Center }, c ? say(c, 13, Bold, isToday ? K.onAccent : K.ink) : null));
    }));

    let body;
    if (!n) {
      const [title, note] = failed && !rows.length ? [short ? "Laadfout" : "Niet geladen", "Uit Google Agenda"] : !fresh ? [short ? "Even laden" : "Agenda laden", "Uit Google Agenda"] : [short ? "Week vrij" : "Week is vrij", "Geen afspraken"];
      // Today's tag with the words, so the empty week keeps its shape.
      body = narrow ? Column(M.fillMaxWidth().weight(1), { verticalArrangement: Arrangement.spacedBy(8) }, dayTag(today, true), say(title, 15, SemiBold, K.ink, M, { maxLines: 2 }), high ? say(note, 13, Normal, K.soft, M, { maxLines: 2 }) : null)
        : well(K, flat ? M.weight(1).fillMaxHeight() : M.fillMaxWidth().weight(1), { verticalArrangement: Arrangement.Center },
          Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.spacedBy(12), verticalAlignment: middle }, dayTag(today, true),
            Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(title, short ? 15 : 17, SemiBold, K.ink, M, { maxLines: 2 }), short ? null : say(note, 15, Normal, K.soft, M, { maxLines: 2 }))));
    } else {
      const size = small || flat ? 13 : 15, lines = textW < 160 && !small ? 2 : 1;
      const pitch = lines === 2 ? (size > 13 ? 68 : 60) : (size > 13 ? 52 : 44);
      const room = flat ? H - 2 * V : H - 2 * E - headH - 12 - (high ? 59 : 0);
      const k = Math.min(Math.ceil(n / cols), fits(room, pitch, ctx));
      const row = (i, r) => {
        const meta = r.allDay ? "Hele dag" : r.a <= now ? (textW < 130 ? "Nu" : "Nu, tot " + time(r.b)) : time(r.a) + (textW >= 150 && dayOf(r.b, zone) === dayOf(r.a, zone) && r.b > r.a ? " – " + time(r.b) : "");
        const d = tagDay(r), when = d === today ? "Vandaag" : sayDay(d, LOC, { weekday: "long", day: "numeric", month: "long" });
        return Row(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(openUrl(r.url)).semantics({ contentDescription: when + ", " + meta + ", " + r.title }), { horizontalArrangement: Arrangement.spacedBy(gap), verticalAlignment: middle },
          dayTag(d, i === 0),
          Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(size > 13 ? 6 : 4) }, say(r.title, size, SemiBold, K.ink, M, { maxLines: lines }), say(meta, size, Normal, K.soft)));
      };
      const where = flat ? M.weight(1).fillMaxHeight() : M.fillMaxWidth().weight(1);
      body = cols > 1 ? LazyVerticalGrid(where, { columns: GridCells.Fixed(cols), horizontalArrangement: Arrangement.spacedBy(20) }, itemsIndexed(list, { key: (i, r) => r.id }, row))
        : LazyColumn(where, itemsIndexed(list, { key: (i, r) => r.id }, row));
    }
    return Surface({ color: K.ground, contentColor: K.ink }, flat
      ? Row(M.fillMaxSize().padding({ horizontal: E, vertical: V }), { horizontalArrangement: Arrangement.spacedBy(16) }, head, body, again ? Column(M.fillMaxHeight(), again) : null)
      : Column(M.fillMaxSize().padding(E), { verticalArrangement: Arrangement.spacedBy(12) }, head, strip, body));
  },
};
