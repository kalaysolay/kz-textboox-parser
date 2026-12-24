/**
 * Scene kinds: circle | sector | pie_chart | table | line_chart | protractor | fraction_grid.
 *
 * Strict by design: unknown fields, impossible geometry, labels that do not fit
 * without overlapping and content outside the canvas throw instead of being drawn.
 * Angles are degrees, counter-clockwise from the positive x axis (same as `angle`).
 */

const MAX_LABEL = 24;

function fail(msg) {
  throw new Error(msg);
}

function obj(v, where, keys) {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail(`${where}: object expected`);
  for (const k of Object.keys(v)) {
    if (!keys.includes(k)) fail(`${where}: unknown field "${k}" (allowed: ${keys.join(", ")})`);
  }
  return v;
}

function list(v, where, min = 0, max = Infinity) {
  if (!Array.isArray(v)) fail(`${where}: array expected`);
  if (v.length < min || v.length > max) fail(`${where}: ${min}..${max} items expected, got ${v.length}`);
  return v;
}

function num(v, where, { def, min = -Infinity, max = Infinity } = {}) {
  if (v === undefined && def !== undefined) return def;
  if (typeof v !== "number" || !Number.isFinite(v)) fail(`${where}: number expected, got ${JSON.stringify(v)}`);
  if (v < min || v > max) fail(`${where}: ${v} is outside ${min}..${max}`);
  return v;
}

function bool(v, where, def) {
  if (v === undefined) return def;
  if (typeof v !== "boolean") fail(`${where}: true or false expected`);
  return v;
}

function str(v, where, def) {
  if (v === undefined && def !== undefined) return def;
  if (typeof v !== "string") fail(`${where}: string expected`);
  if (/[\u0000-\u001f]/.test(v)) fail(`${where}: control characters are not allowed`);
  if ([...v].length > MAX_LABEL) fail(`${where}: label longer than ${MAX_LABEL} characters (no sentences on a picture)`);
  return v;
}

function idStr(v, where) {
  const s = str(v, where);
  if (!s) fail(`${where}: must not be empty`);
  return s;
}

/** Decimal comma, without binary float tails. */
function fmt(n) {
  return String(Number(n.toFixed(6))).replace(".", ",");
}

function textWidth(s, size) {
  let w = 0;
  for (const ch of s) {
    if (".,:;'!|il ".includes(ch)) w += 0.32;
    else if ("MWШЩЮЖМ%@—".includes(ch)) w += 0.95;
    else if (/[A-ZА-ЯӘҒҚҢӨҰҮҺІ]/.test(ch)) w += 0.74;
    else w += 0.6;
  }
  return w * size;
}

function boxAt(x, y, s, size) {
  const w = textWidth(s, size) / 2 + 2;
  const h = size / 2 + 1;
  return { x0: x - w, y0: y - h, x1: x + w, y1: y + h };
}

const boxesOverlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Liang–Barsky: does the segment cross the box? */
function segmentHitsBox([x1, y1, x2, y2], b) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, x1 - b.x0],
    [dx, b.x1 - x1],
    [-dy, y1 - b.y0],
    [dy, b.y1 - y1],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function createShapeRenderers({ STYLE, text }) {
  const sw = STYLE.strokeWidth;

  const line = (x1, y1, x2, y2, { width = sw, stroke = STYLE.stroke, dash } = {}) =>
    `  <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const dot = (x, y, r = 4) => `  <circle cx="${x}" cy="${y}" r="${r}" fill="${STYLE.stroke}"/>`;
  const backing = (b) =>
    `  <rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${STYLE.bg}"/>`;

  /** Collects obstacles and labels; places each label at the first free candidate. */
  function createLayout(width, height) {
    const boxes = [];
    const segments = [];
    const out = [];
    const inside = (b) => b.x0 >= 0 && b.y0 >= 0 && b.x1 <= width && b.y1 <= height;
    return {
      segment: (x1, y1, x2, y2) => segments.push([x1, y1, x2, y2]),
      circle(cx, cy, r, fromDeg = 0, toDeg = 360) {
        const n = Math.max(2, Math.ceil((toDeg - fromDeg) / 6));
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const a = ((fromDeg + ((toDeg - fromDeg) * i) / n) * Math.PI) / 180;
          const p = [cx + r * Math.cos(a), cy - r * Math.sin(a)];
          if (prev) segments.push([...prev, ...p]);
          prev = p;
        }
      },
      dot: (x, y, r = 5) => boxes.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r }),
      /**
       * manual = {dx,dy} from the first candidate: the author takes over placement,
       * only the canvas bounds are still enforced.
       */
      label(s, candidates, { size = 15, weight = "normal", manual = null, back = false } = {}) {
        if (!s) return;
        let chosen = null;
        if (manual) {
          const [x, y] = [candidates[0][0] + manual.dx, candidates[0][1] + manual.dy];
          if (inside(boxAt(x, y, s, size))) chosen = [x, y];
        } else {
          chosen = candidates.find(([x, y]) => {
            const b = boxAt(x, y, s, size);
            return inside(b) && !boxes.some((o) => boxesOverlap(o, b)) && !segments.some((g) => segmentHitsBox(g, b));
          });
        }
        if (!chosen) {
          fail(`cannot place label "${s}" inside the canvas without overlap: enlarge the scene, move objects apart or set labelDx/labelDy`);
        }
        const b = boxAt(chosen[0], chosen[1], s, size);
        boxes.push(b);
        if (back) out.push(backing(b));
        out.push(text(chosen[0], chosen[1], s, { size, weight }));
      },
      out,
    };
  }

  function manualOf(o, where) {
    if (o.labelDx === undefined && o.labelDy === undefined) return null;
    return { dx: num(o.labelDx, `${where}.labelDx`, { def: 0 }), dy: num(o.labelDy, `${where}.labelDy`, { def: 0 }) };
  }

  const BASE = ["kind", "width", "height", "caption"];

  function frame(scene, defW, defH) {
    return {
      width: num(scene.width, "width", { def: defW, min: 160, max: 1600 }),
      height: num(scene.height, "height", { def: defH, min: 80, max: 1600 }),
    };
  }

  function caption(layout, scene, width) {
    const s = str(scene.caption, "caption", "");
    layout.label(s, [[width / 2, 18]], { size: 16, weight: "bold" });
  }

  function disc(scene, width, height) {
    const cx = num(scene.cx, "cx", { def: width / 2 });
    const cy = num(scene.cy, "cy", { def: height / 2 });
    const R = num(scene.radius, "radius", { def: Math.min(width, height) * 0.34, min: 30 });
    if (cx - R < 2 || cx + R > width - 2 || cy - R < 2 || cy + R > height - 2) fail("circle does not fit the canvas");
    const at = (deg, r = R) => ({ x: cx + r * Math.cos((deg * Math.PI) / 180), y: cy - r * Math.sin((deg * Math.PI) / 180) });
    return { cx, cy, R, at };
  }

  const arcPath = (at, R, from, to) => {
    const a = at(from);
    const b = at(to);
    return `M ${a.x} ${a.y} A ${R} ${R} 0 ${to - from > 180 ? 1 : 0} 0 ${b.x} ${b.y}`;
  };

  /** Candidate positions around a point, preferred direction first. */
  const around = (p, deg) =>
    [15, 20, 27].flatMap((d) =>
      [0, 35, -35, 70, -70, 110, -110, 180].map((turn) => {
        const a = ((deg + turn) * Math.PI) / 180;
        return [p.x + d * Math.cos(a), p.y - d * Math.sin(a)];
      })
    );

  /** circle: centre, points on/inside/outside, segments (radius, diameter, chord), arcs */
  function renderCircle(scene) {
    obj(scene, "scene", [...BASE, "cx", "cy", "radius", "centerLabel", "showCenter", "disk", "points", "segments", "arcs"]);
    const { width, height } = frame(scene, 420, 360);
    const { cx, cy, R, at } = disc(scene, width, height);
    const layout = createLayout(width, height);
    const shapes = [];
    const centerLabel = str(scene.centerLabel, "centerLabel", "O");
    const centerId = centerLabel || "O";
    const showCenter = bool(scene.showCenter, "showCenter", true);

    shapes.push(
      `  <circle cx="${cx}" cy="${cy}" r="${R}" fill="${bool(scene.disk, "disk", false) ? STYLE.fillSoft : "none"}" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`
    );
    layout.circle(cx, cy, R);

    const byId = new Map([[centerId, { id: centerId, x: cx, y: cy, t: 0 }]]);
    const points = list(scene.points ?? [], "points").map((raw, i) => {
      const w = `points[${i}]`;
      obj(raw, w, ["id", "deg", "t", "dot", "showLabel", "labelDx", "labelDy"]);
      const id = idStr(raw.id, `${w}.id`);
      if (byId.has(id)) fail(`${w}.id: "${id}" is already used`);
      const deg = num(raw.deg, `${w}.deg`);
      const t = num(raw.t, `${w}.t`, { def: 1, min: 0.1 });
      if (t !== 1 && Math.abs(t - 1) < 0.1) {
        fail(`${w}.t: ${t} looks like "on the circle" but is not; use 1, <= 0.9 or >= 1.1`);
      }
      const p = { ...at(deg, R * t), id, deg, t, raw, w };
      if (p.x < 4 || p.x > width - 4 || p.y < 4 || p.y > height - 4) fail(`${w}: point "${id}" is outside the canvas`);
      for (const other of byId.values()) {
        if (other.t === 0 && !bool(scene.showCenter, "showCenter", true)) continue;
        if (Math.hypot(p.x - other.x, p.y - other.y) < 9) fail(`${w}: point "${id}" coincides with "${other.id}"`);
      }
      byId.set(id, p);
      return p;
    });

    const ref = (v, w) => byId.get(idStr(v, w)) ?? fail(`${w}: no point "${v}" (centre is "${centerId}")`);

    const segments = list(scene.segments ?? [], "segments").map((raw, i) => {
      const w = `segments[${i}]`;
      obj(raw, w, ["from", "to", "label", "dashed", "labelDx", "labelDy"]);
      const a = ref(raw.from, `${w}.from`);
      const b = ref(raw.to, `${w}.to`);
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1) fail(`${w}: zero-length segment`);
      shapes.push(line(a.x, a.y, b.x, b.y, { dash: bool(raw.dashed, `${w}.dashed`, false) ? "6 4" : null }));
      layout.segment(a.x, a.y, b.x, b.y);
      return { a, b, raw, w };
    });

    const arcs = list(scene.arcs ?? [], "arcs").map((raw, i) => {
      const w = `arcs[${i}]`;
      obj(raw, w, ["from", "to", "label", "labelDx", "labelDy"]);
      const a = ref(raw.from, `${w}.from`);
      const b = ref(raw.to, `${w}.to`);
      if (a.t !== 1 || b.t !== 1) fail(`${w}: arc ends must lie on the circle`);
      const sweep = (((b.deg - a.deg) % 360) + 360) % 360;
      if (sweep === 0) fail(`${w}: arc ends coincide`);
      shapes.push(
        `  <path d="${arcPath(at, R, a.deg, a.deg + sweep)}" fill="none" stroke="${STYLE.stroke}" stroke-width="${sw * 2.6}"/>`
      );
      return { mid: a.deg + sweep / 2, raw, w };
    });

    if (showCenter) {
      shapes.push(dot(cx, cy));
      layout.dot(cx, cy);
    }
    for (const p of points) {
      if (!bool(p.raw.dot, `${p.w}.dot`, true)) continue;
      shapes.push(dot(p.x, p.y));
      layout.dot(p.x, p.y);
    }

    caption(layout, scene, width);
    if (showCenter && centerLabel) layout.label(centerLabel, around({ x: cx, y: cy }, 225), { size: 16, weight: "bold" });
    for (const p of points) {
      if (!bool(p.raw.showLabel, `${p.w}.showLabel`, true)) continue;
      const inward = p.t < 1 && p.t > 0.6;
      layout.label(p.id, around(p, inward ? p.deg + 180 : p.deg), { size: 16, weight: "bold", manual: manualOf(p.raw, p.w) });
    }
    for (const { a, b, raw, w } of segments) {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
      if (ny > 0 || (ny === 0 && nx > 0)) [nx, ny] = [-nx, -ny];
      // A marked point inside the segment (centre on a diameter): an off-centre label would read
      // as the length of one half, so only the middle is allowed.
      const marks = points.filter((p) => p.raw.dot !== false).concat(showCenter ? [byId.get(centerId)] : []);
      const split = marks.some((p) => {
        const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len);
        return t > 0.05 && t < 0.95 && Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny) < 3;
      });
      const candidates = (split ? [0.5] : [0.5, 0.35, 0.65]).flatMap((t) =>
        [13, -13, 18, -18, 24, -24, 30, -30, 36, -36, 42, -42].map((d) => [a.x + (b.x - a.x) * t + nx * d, a.y + (b.y - a.y) * t + ny * d])
      );
      layout.label(str(raw.label, `${w}.label`, ""), candidates, { manual: manualOf(raw, w) });
    }
    for (const { mid, raw, w } of arcs) {
      const candidates = [18, 26, -18, -26].map((d) => at(mid, R + d)).map((p) => [p.x, p.y]);
      layout.label(str(raw.label, `${w}.label`, ""), candidates, { manual: manualOf(raw, w) });
    }

    return { width, height, body: [...shapes, ...layout.out].join("\n") };
  }

  const midCandidates = (at, R, mid) =>
    [0.62, 0.76, 0.48, 0.86, 0.36]
      .map((f) => at(mid, R * f))
      .concat([at(mid, R + 18), at(mid, R + 30)])
      .map((p) => [p.x, p.y]);

  /** sector: disc split by radii; chosen sectors may be shaded */
  function renderSector(scene) {
    obj(scene, "scene", [...BASE, "cx", "cy", "radius", "centerLabel", "showCircle", "sectors", "points"]);
    const { width, height } = frame(scene, 420, 360);
    const { cx, cy, R, at } = disc(scene, width, height);
    const layout = createLayout(width, height);
    const fills = [];
    const strokes = [];
    const showCircle = bool(scene.showCircle, "showCircle", true);

    const sectors = list(scene.sectors, "sectors", 1, 16).map((raw, i) => {
      const w = `sectors[${i}]`;
      obj(raw, w, ["fromDeg", "toDeg", "shade", "label", "labelDx", "labelDy"]);
      const from = num(raw.fromDeg, `${w}.fromDeg`, { min: -360, max: 360 });
      const to = num(raw.toDeg, `${w}.toDeg`, { min: -360, max: 720 });
      const sweep = to - from;
      if (sweep < 3 || sweep > 360) fail(`${w}: toDeg - fromDeg must be 3..360, got ${sweep}`);
      return { from, to, sweep, shade: bool(raw.shade, `${w}.shade`, false), raw, w };
    });
    for (const a of sectors) {
      for (const b of sectors) {
        const offset = (((b.from - a.from) % 360) + 360) % 360;
        if (a !== b && offset < a.sweep - 1e-9) fail(`${b.w}: overlaps ${a.w}`);
      }
    }

    const radiusAt = (deg) => {
      const p = at(deg);
      strokes.push(line(cx, cy, p.x, p.y));
      layout.segment(cx, cy, p.x, p.y);
    };
    for (const s of sectors) {
      if (s.sweep === 360) {
        if (s.shade) fills.push(`  <circle cx="${cx}" cy="${cy}" r="${R}" fill="${STYLE.fillSoft}"/>`);
        continue;
      }
      const d = `M ${cx} ${cy} L ${at(s.from).x} ${at(s.from).y} ${arcPath(at, R, s.from, s.to).replace(/^M \S+ \S+ /, "")} Z`;
      if (s.shade) fills.push(`  <path d="${d}" fill="${STYLE.fillSoft}"/>`);
      radiusAt(s.from);
      radiusAt(s.to);
      if (!showCircle) {
        strokes.push(`  <path d="${arcPath(at, R, s.from, s.to)}" fill="none" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`);
        layout.circle(cx, cy, R, s.from, s.to);
      }
    }
    if (showCircle || sectors.some((s) => s.sweep === 360)) {
      strokes.push(`  <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`);
      layout.circle(cx, cy, R);
    }
    strokes.push(dot(cx, cy));
    layout.dot(cx, cy);

    const placed = [];
    const points = list(scene.points ?? [], "points").map((raw, i) => {
      const w = `points[${i}]`;
      obj(raw, w, ["id", "deg", "labelDx", "labelDy"]);
      const id = idStr(raw.id, `${w}.id`);
      const deg = num(raw.deg, `${w}.deg`);
      const p = at(deg);
      strokes.push(dot(p.x, p.y));
      layout.dot(p.x, p.y);
      if (placed.some((o) => o.id === id || Math.hypot(o.p.x - p.x, o.p.y - p.y) < 9)) fail(`${w}: duplicates another point`);
      placed.push({ id, p });
      return { p, id, deg, raw, w };
    });

    caption(layout, scene, width);
    for (const { p, id, deg, raw, w } of points) {
      layout.label(id, around(p, deg), { size: 16, weight: "bold", manual: manualOf(raw, w) });
    }
    // centre label goes into the widest part that no sector covers, else opposite the first one
    const centerAngles = [225, 270, 180, 315, 135, 45, 90, 0];
    layout.label(
      str(scene.centerLabel, "centerLabel", "O"),
      centerAngles.flatMap((deg) => around({ x: cx, y: cy }, deg).slice(0, 1)).concat(around({ x: cx, y: cy }, 225)),
      { size: 16, weight: "bold" }
    );
    for (const s of sectors) {
      layout.label(str(s.raw.label, `${s.w}.label`, ""), midCandidates(at, R, s.from + s.sweep / 2), {
        manual: manualOf(s.raw, s.w),
        back: s.shade,
      });
    }

    return { width, height, body: [...fills, ...strokes, ...layout.out].join("\n") };
  }

  /** pie_chart: slice angles are exactly value/sum, clockwise from 12 o'clock */
  function renderPieChart(scene) {
    obj(scene, "scene", [...BASE, "cx", "cy", "radius", "slices", "total", "showPercent"]);
    const { width, height } = frame(scene, 460, 360);
    const { cx, cy, R, at } = disc(scene, width, height);
    const layout = createLayout(width, height);
    const showPercent = bool(scene.showPercent, "showPercent", false);
    const slices = list(scene.slices, "slices", 2, 6).map((raw, i) => {
      const w = `slices[${i}]`;
      obj(raw, w, ["label", "value", "labelDx", "labelDy"]);
      const value = num(raw.value, `${w}.value`, { min: 0 });
      if (value === 0) fail(`${w}.value: must be positive`);
      return { label: str(raw.label, `${w}.label`, ""), value, raw, w };
    });
    const sum = slices.reduce((s, x) => s + x.value, 0);
    if (scene.total !== undefined && Math.abs(num(scene.total, "total") - sum) > 1e-9) {
      fail(`total is ${scene.total}, but slice values add up to ${fmt(sum)}`);
    }

    const shapes = [
      `  <defs>
    <pattern id="pieHatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="${STYLE.strokeMuted}" stroke-width="1.5"/></pattern>
    <pattern id="pieDots" patternUnits="userSpaceOnUse" width="8" height="8"><circle cx="4" cy="4" r="1.5" fill="${STYLE.strokeMuted}"/></pattern>
  </defs>`,
    ];
    const fills = [STYLE.fillSoft, STYLE.fillSoftB, STYLE.fillOverlap, "none", "url(#pieHatch)", "url(#pieDots)"];
    let done = 0;
    slices.forEach((s, i) => {
      const from = 90 - ((done + s.value) / sum) * 360;
      const to = 90 - (done / sum) * 360;
      done += s.value;
      s.sweep = to - from;
      s.mid = from + s.sweep / 2;
      if (s.sweep < 6) fail(`${s.w}: slice of ${s.sweep.toFixed(1)}° is too thin to read`);
      const a = at(from);
      shapes.push(
        `  <path d="M ${cx} ${cy} L ${a.x} ${a.y} ${arcPath(at, R, from, to).replace(/^M \S+ \S+ /, "")} Z" fill="${fills[i]}" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`
      );
      layout.segment(cx, cy, a.x, a.y);
    });
    layout.circle(cx, cy, R);

    caption(layout, scene, width);
    for (const s of slices) {
      let label = s.label;
      if (showPercent) {
        const pct = (s.value * 100) / sum;
        if (Math.abs(pct * 10 - Math.round(pct * 10)) > 1e-7) fail(`${s.w}: percent ${pct} would have to be rounded; put it into label instead`);
        label = `${label} ${fmt(pct)}%`.trim();
      }
      const outer = [18, 30, 44].flatMap((d) => {
        const p = at(s.mid, R + d);
        const side = Math.cos((s.mid * Math.PI) / 180) >= 0 ? 1 : -1;
        return [[p.x, p.y], [p.x + (side * textWidth(label, 15)) / 2, p.y]];
      });
      const innerCandidates = [0.65, 0.76, 0.52, 0.86].map((f) => at(s.mid, R * f)).map((p) => [p.x, p.y]);
      layout.label(label, innerCandidates.concat(outer), { manual: manualOf(s.raw, s.w), back: true });
    }

    return { width, height, body: [...shapes, ...layout.out].join("\n") };
  }

  /** table: grid of short labels / numbers */
  function renderTable(scene) {
    obj(scene, "scene", [...BASE, "rows", "headerRow", "headerCol", "cellWidth", "cellHeight", "highlight"]);
    const rows = list(scene.rows, "rows", 1, 20);
    const cols = list(rows[0], "rows[0]", 1, 12).length;
    const headerRow = bool(scene.headerRow, "headerRow", false);
    const headerCol = bool(scene.headerCol, "headerCol", false);
    const cells = rows.map((row, r) => {
      list(row, `rows[${r}]`);
      if (row.length !== cols) fail(`rows[${r}]: ${cols} cells expected, got ${row.length}`);
      return row.map((v, c) => {
        if (v === null) return "";
        if (typeof v === "number") return fmt(num(v, `rows[${r}][${c}]`));
        return str(v, `rows[${r}][${c}]`);
      });
    });
    const size = 16;
    const cellH = num(scene.cellHeight, "cellHeight", { def: 40, min: 24, max: 120 });
    const needed = Array.from({ length: cols }, (_, c) => Math.ceil(Math.max(...cells.map((row) => textWidth(row[c], size))) + 24));
    const widths = needed.map((n, c) => {
      if (scene.cellWidth === undefined) return Math.max(56, n);
      const w = num(scene.cellWidth, "cellWidth", { min: 24, max: 300 });
      if (w < n) fail(`cellWidth ${w} is too small for column ${c} (needs ${n})`);
      return w;
    });
    const tableW = widths.reduce((s, w) => s + w, 0);
    const title = str(scene.caption, "caption", "");
    const top = title ? 40 : 16;
    const { width, height } = frame(scene, Math.max(160, tableW + 32, Math.ceil(textWidth(title, size)) + 32), Math.max(80, top + cells.length * cellH + 16));
    if (tableW > width - 4 || top + cells.length * cellH > height - 2) fail("table does not fit the canvas");

    const marked = new Set(
      list(scene.highlight ?? [], "highlight").map((h, i) => {
        obj(h, `highlight[${i}]`, ["row", "col"]);
        const r = num(h.row, `highlight[${i}].row`, { min: 0, max: cells.length - 1 });
        const c = num(h.col, `highlight[${i}].col`, { min: 0, max: cols - 1 });
        if (!Number.isInteger(r) || !Number.isInteger(c)) fail(`highlight[${i}]: integer row and col expected`);
        return `${r}:${c}`;
      })
    );

    const layout = createLayout(width, height);
    caption(layout, scene, width);
    const shapes = [];
    const labels = [];
    const left = (width - tableW) / 2;
    cells.forEach((row, r) => {
      let x = left;
      row.forEach((value, c) => {
        const y = top + r * cellH;
        const header = (headerRow && r === 0) || (headerCol && c === 0);
        const fill = marked.has(`${r}:${c}`) ? STYLE.fillSoftB : header ? STYLE.fillSoft : "none";
        shapes.push(`  <rect x="${x}" y="${y}" width="${widths[c]}" height="${cellH}" fill="${fill}" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`);
        if (value) labels.push(text(x + widths[c] / 2, y + cellH / 2, value, { size, weight: header ? "bold" : "normal" }));
        x += widths[c];
      });
    });

    return { width, height, body: [...shapes, ...labels, ...layout.out].join("\n") };
  }

  /** fraction_grid: cols × rows equal cells (rows = 1 — полоса), shaded = count or [{row, col}] */
  function renderFractionGrid(scene) {
    obj(scene, "scene", [...BASE, "cols", "rows", "shaded", "cellWidth", "cellHeight"]);
    const int = (v, where, opts) => {
      const n = num(v, where, opts);
      if (!Number.isInteger(n)) fail(`${where}: integer expected`);
      return n;
    };
    const cols = int(scene.cols, "cols", { min: 1, max: 24 });
    const rows = int(scene.rows, "rows", { def: 1, min: 1, max: 12 });
    if (cols * rows < 2) fail("fraction_grid: at least 2 cells expected");
    const cellW = num(scene.cellWidth, "cellWidth", { def: 56, min: 24, max: 120 });
    const cellH = num(scene.cellHeight, "cellHeight", { def: 56, min: 24, max: 120 });
    let marked;
    if (Array.isArray(scene.shaded)) {
      marked = new Set(scene.shaded.map((h, i) => {
        obj(h, `shaded[${i}]`, ["row", "col"]);
        return `${int(h.row, `shaded[${i}].row`, { min: 0, max: rows - 1 })}:${int(h.col, `shaded[${i}].col`, { min: 0, max: cols - 1 })}`;
      }));
      if (marked.size !== scene.shaded.length) fail("shaded: duplicate cell");
    } else {
      const count = int(scene.shaded, "shaded", { min: 0, max: cols * rows });
      marked = new Set(Array.from({ length: count }, (_, i) => `${Math.floor(i / cols)}:${i % cols}`));
    }
    const title = str(scene.caption, "caption", "");
    const top = title ? 40 : 16;
    const gridW = cols * cellW;
    const { width, height } = frame(scene, Math.max(160, gridW + 32, Math.ceil(textWidth(title, 16)) + 32), Math.max(80, top + rows * cellH + 16));
    if (gridW > width - 4 || top + rows * cellH > height - 2) fail("fraction_grid does not fit the canvas");
    const layout = createLayout(width, height);
    caption(layout, scene, width);
    const shapes = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const fill = marked.has(`${r}:${c}`) ? STYLE.fillSoftB : "none";
        shapes.push(`  <rect x="${(width - gridW) / 2 + c * cellW}" y="${top + r * cellH}" width="${cellW}" height="${cellH}" fill="${fill}" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`);
      }
    }
    return { width, height, body: [...shapes, ...layout.out].join("\n") };
  }

  const SERIES_STYLE = [
    { dash: null, marker: (x, y) => dot(x, y, 4.5) },
    { dash: "9 5", marker: (x, y) => `  <rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" fill="${STYLE.bg}" stroke="${STYLE.stroke}" stroke-width="${sw}"/>` },
    { dash: "2 4", marker: (x, y) => `  <polygon points="${x},${y - 6} ${x - 5.5},${y + 4} ${x + 5.5},${y + 4}" fill="${STYLE.bg}" stroke="${STYLE.stroke}" stroke-width="${sw}"/>` },
  ];

  const isMultiple = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-7;

  /** line_chart: categories on x, up to three series, linear y scale */
  function renderLineChart(scene) {
    obj(scene, "scene", [...BASE, "categories", "series", "yMin", "yMax", "yStep", "minorStep", "showValues", "xLabel", "yLabel"]);
    const { width, height } = frame(scene, 620, 380);
    const categories = list(scene.categories, "categories", 2, 16).map((c, i) =>
      typeof c === "number" ? fmt(num(c, `categories[${i}]`)) : idStr(c, `categories[${i}]`)
    );
    const series = list(scene.series, "series", 1, 3).map((raw, i) => {
      const w = `series[${i}]`;
      obj(raw, w, ["id", "values"]);
      const values = list(raw.values, `${w}.values`);
      if (values.length !== categories.length) fail(`${w}.values: ${categories.length} values expected, got ${values.length}`);
      values.forEach((v, j) => num(v, `${w}.values[${j}]`));
      return { id: str(raw.id, `${w}.id`, ""), values };
    });
    if (series.length > 1 && (series.some((s) => !s.id) || new Set(series.map((s) => s.id)).size !== series.length)) {
      fail("series: every series needs a unique id when there are several");
    }

    const all = series.flatMap((s) => s.values);
    const yMin = num(scene.yMin, "yMin", { def: 0 });
    const dataMax = Math.max(...all, yMin + 1);
    const raw = (dataMax - yMin) / 6;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const niceStep = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw);
    const yStep = num(scene.yStep, "yStep", { def: niceStep, min: 1e-6 });
    const yMax = num(scene.yMax, "yMax", { def: yMin + Math.ceil((dataMax - yMin) / yStep - 1e-9) * yStep });
    if (yMax <= yMin) fail("yMax must be greater than yMin");
    if (!isMultiple(yMax - yMin, yStep)) fail("yMax - yMin must be a whole number of yStep");
    const minor = scene.minorStep === undefined ? null : num(scene.minorStep, "minorStep", { min: 1e-6, max: yStep });
    if (minor && !isMultiple(yStep, minor)) fail("yStep must be a whole number of minorStep");
    const showValues = bool(scene.showValues, "showValues", false);
    for (const v of all) {
      if (v < yMin || v > yMax) fail(`value ${v} is outside the y axis ${yMin}..${yMax}`);
      if (!showValues && !isMultiple(v - yMin, minor ?? yStep)) {
        fail(`value ${v} is between grid lines and cannot be read; change yStep/minorStep or set showValues`);
      }
    }

    const ticks = Math.round((yMax - yMin) / yStep);
    const xLabel = str(scene.xLabel, "xLabel", "");
    const yLabel = str(scene.yLabel, "yLabel", "");
    const title = str(scene.caption, "caption", "");
    const tickText = Array.from({ length: ticks + 1 }, (_, i) => fmt(yMin + i * yStep));
    const legend = series.length > 1;
    const padL = Math.ceil(Math.max(...tickText.map((t) => textWidth(t, 13)))) + 20;
    const padR = 24;
    const padT = 20 + (title ? 24 : 0) + (legend ? 26 : 0) + (yLabel ? 20 : 0);
    const padB = 36 + (xLabel ? 22 : 0);
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const slot = plotW / categories.length;
    if (plotH / ticks < 16) fail("y ticks are too dense: raise yStep or height");
    if (minor && (plotH * minor) / (yMax - yMin) < 5) fail("minor grid is too dense: raise minorStep or height");
    for (const c of categories) {
      if (textWidth(c, 13) > slot - 6) fail(`category "${c}" does not fit its slot: widen the scene or shorten it`);
    }
    const px = (i) => padL + slot * (i + 0.5);
    const py = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    const layout = createLayout(width, height);
    const shapes = [];
    if (minor) {
      const n = Math.round((yMax - yMin) / minor);
      for (let i = 1; i <= n; i++) shapes.push(line(padL, py(yMin + i * minor), width - padR, py(yMin + i * minor), { width: 0.5, stroke: "#dddddd" }));
    }
    tickText.forEach((t, i) => {
      const y = py(yMin + i * yStep);
      if (i > 0) shapes.push(line(padL, y, width - padR, y, { width: 1, stroke: "#bbbbbb" }));
      shapes.push(line(padL - 5, y, padL, y));
      shapes.push(text(padL - 9, y, t, { size: 13, anchor: "end" }));
    });
    categories.forEach((c, i) => {
      shapes.push(line(px(i), padT, px(i), padT + plotH, { width: 1, stroke: "#cccccc", dash: "3 4" }));
      shapes.push(line(px(i), padT + plotH, px(i), padT + plotH + 5));
      shapes.push(text(px(i), padT + plotH + 18, c, { size: 13 }));
    });
    shapes.push(line(padL, padT - 6, padL, padT + plotH), line(padL, padT + plotH, width - padR, padT + plotH));
    layout.segment(padL, padT, padL, padT + plotH);
    layout.segment(padL, padT + plotH, width - padR, padT + plotH);

    series.forEach((s, k) => {
      for (let i = 1; i < s.values.length; i++) {
        const seg = [px(i - 1), py(s.values[i - 1]), px(i), py(s.values[i])];
        shapes.push(line(...seg, { width: sw * 1.3, dash: SERIES_STYLE[k].dash }));
        layout.segment(...seg);
      }
      s.values.forEach((v, i) => {
        shapes.push(SERIES_STYLE[k].marker(px(i), py(v)));
        layout.dot(px(i), py(v), 6);
      });
    });

    caption(layout, scene, width);
    if (yLabel) layout.label(yLabel, [[padL + textWidth(yLabel, 13) / 2 - 4, padT - 18]], { size: 13 });
    if (xLabel) layout.label(xLabel, [[padL + plotW / 2, height - 14]], { size: 13 });
    if (legend) {
      const widths = series.map((s) => 46 + textWidth(s.id, 14) + 18);
      const total = widths.reduce((a, b) => a + b, 0);
      if (total > width) fail("legend does not fit: shorten series ids or widen the scene");
      let x = (width - total) / 2;
      const y = (title ? 24 : 0) + 18;
      series.forEach((s, k) => {
        shapes.push(line(x, y, x + 36, y, { width: sw * 1.3, dash: SERIES_STYLE[k].dash }), SERIES_STYLE[k].marker(x + 18, y));
        layout.label(s.id, [[x + 44 + textWidth(s.id, 14) / 2, y]], { size: 14 });
        x += widths[k];
      });
    }
    if (showValues) {
      for (const s of series) {
        s.values.forEach((v, i) => {
          const [x, y] = [px(i), py(v)];
          layout.label(fmt(v), [[x, y - 14], [x, y + 15], [x + 20, y - 10], [x - 20, y - 10], [x + 20, y + 11], [x - 20, y + 11]], { size: 13 });
        });
      }
    }

    return { width, height, body: [...shapes, ...layout.out].join("\n") };
  }

  /**
   * protractor: semicircle with 1° ticks and two 0..180 scales, optional arms.
   * There is deliberately no way to print the measure of an angle.
   */
  function renderProtractor(scene) {
    obj(scene, "scene", [...BASE, "radius", "scales", "rays", "vertexLabel"]);
    const R = num(scene.radius, "radius", { def: 220, min: 180, max: 500 });
    const minW = 2 * R + 120;
    const minH = R + 120;
    const { width, height } = frame(scene, minW, minH);
    if (width < minW || height < minH) fail(`protractor of radius ${R} needs at least ${minW}x${minH}`);
    const scales = scene.scales ?? "both";
    if (!["both", "inner", "outer"].includes(scales)) fail('scales: "both", "inner" or "outer" expected');
    const cx = width / 2;
    const cy = height - 50;
    const at = (deg, r) => ({ x: cx + r * Math.cos((deg * Math.PI) / 180), y: cy - r * Math.sin((deg * Math.PI) / 180) });
    const layout = createLayout(width, height);

    const rays = list(scene.rays ?? [], "rays", 0, 4).map((raw, i) => {
      const w = `rays[${i}]`;
      obj(raw, w, ["deg", "label", "labelDx", "labelDy"]);
      return { deg: num(raw.deg, `${w}.deg`, { min: 0, max: 180 }), label: str(raw.label, `${w}.label`, ""), raw, w };
    });

    const shapes = [
      `  <path d="M ${cx - R} ${cy} A ${R} ${R} 0 0 1 ${cx + R} ${cy} L ${cx + R} ${cy + 16} L ${cx - R} ${cy + 16} Z" fill="none" stroke="${STYLE.stroke}" stroke-width="${sw}"/>`,
      line(cx - R, cy, cx + R, cy, { width: 1 }),
      line(cx, cy - 12, cx, cy + 8, { width: 1 }),
    ];
    for (let d = 0; d <= 180; d++) {
      const len = d % 10 === 0 ? 13 : d % 5 === 0 ? 10 : 6;
      const a = at(d, R);
      const b = at(d, R - len);
      shapes.push(line(a.x, a.y, b.x, b.y, { width: d % 5 === 0 ? 1.2 : 0.6 }));
    }
    for (const ray of rays) {
      const end = at(ray.deg, R + 26);
      shapes.push(line(cx, cy, end.x, end.y, { width: sw * 1.4 }));
    }
    const scaleText = (d, r, value) => {
      const p = at(d, r);
      if (d === 0 || d === 180) p.y -= 9;
      shapes.push(backing(boxAt(p.x, p.y, String(value), 11)), text(p.x, p.y, String(value), { size: 11 }));
    };
    for (let d = 0; d <= 180; d += 10) {
      if (scales !== "inner") scaleText(d, R - 25, 180 - d);
      if (scales !== "outer") scaleText(d, R - 47, d);
    }
    shapes.push(`  <circle cx="${cx}" cy="${cy}" r="4" fill="${STYLE.stroke}"/>`);

    caption(layout, scene, width);
    layout.label(str(scene.vertexLabel, "vertexLabel", "O"), [[cx - 12, cy + 32], [cx + 12, cy + 32]], { size: 16, weight: "bold" });
    for (const ray of rays) {
      const candidates = [R + 42, R + 50].map((r) => at(ray.deg, r)).map((p) => [p.x, p.y]);
      for (const turn of [5, -5]) {
        const p = at(ray.deg + turn, R + 26);
        candidates.push([p.x, p.y]);
      }
      layout.label(ray.label, candidates, { size: 16, weight: "bold", manual: manualOf(ray.raw, ray.w) });
    }

    return { width, height, body: [...shapes, ...layout.out].join("\n") };
  }

  return {
    circle: renderCircle,
    sector: renderSector,
    pie_chart: renderPieChart,
    table: renderTable,
    line_chart: renderLineChart,
    protractor: renderProtractor,
    fraction_grid: renderFractionGrid,
  };
}
