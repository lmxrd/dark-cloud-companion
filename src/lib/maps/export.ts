/**
 * A map written as a TypeScript module that calls the shape helpers (`rect("ground", 10, 20, 80, 40)`),
 * so that a map file stays easy to read and to change by hand. Nothing here names a game: the module
 * the helpers and the map's type come from, and what each pin is called, are given.
 */
import {
  DEFAULT_RECT_RADIUS,
  type PathPoint,
  type MapDrawing,
  type MapDoor,
  type MapLabel,
  type MapPin,
  type MapRef,
  type MapShape,
  shapeTurn,
} from "./shapes";

export type ExportOptions = {
  /** The exported constant's name ("palmBrinks"). */
  name: string;
  /** Where the helpers and the type come from ("./shapes"). */
  from: string;
  /** The type the map is imported as ("TownMap"). */
  type: string;
  /** Leave the pins out, and type the map without them (`Omit<TownMap, "pins">`). */
  withoutPins?: boolean;
  /** Lines of a comment at the top of the file, saying what the map shows. */
  header?: string[];
  /** A comment after a pin, naming what it is the spot of. */
  pinComment?: (pin: MapPin) => string | undefined;
};

/** A number as it is written: to a tenth, and no "-0". */
export const num = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return String(Object.is(r, -0) ? 0 : r);
};

const str = (s: string) => JSON.stringify(s);
const nums = (...ns: number[]) => ns.map(num).join(", ");

/**
 * One shape as a call of its helper, without the arguments that are the helper's defaults; a turned
 * one inside `turn(degrees, …)`.
 */
export function shapeSource(s: MapShape): string {
  const a = shapeTurn(s);
  const turned = a ? `turn(${num(a)}, ${plainSource(s)})` : plainSource(s);
  const link = s.link ? `linked(${linkSource(s.link)}, ${turned})` : turned;
  const to = s.to ? `leadsTo(${refSource(s.to)}, ${link})` : link;
  const color = s.color ? `colored(${str(s.color)}, ${to})` : to;
  return s.name ? `named(${str(s.name)}, ${color})` : color;
}

const refSource = (r: MapRef) =>
  `{ map: ${str(r.map)}${r.door ? `, door: ${str(r.door)}` : ""}${r.atlas ? ", atlas: true" : ""} }`;

function doorSource(d: MapDoor): string {
  const name = d.name ? `, name: ${str(d.name)}` : "";
  const to = d.to ? `, to: ${refSource(d.to)}` : "";
  return `{ id: ${str(d.id)}, at: [${nums(...d.at)}]${levelField(d.level)}${name}${to} }`;
}

const linkSource = (l: { kind: string; id: string | number }) =>
  `{ kind: ${str(l.kind)}, id: ${typeof l.id === "number" ? l.id : str(l.id)} }`;

const pointSource = (p: PathPoint) => `[${nums(...p)}]`;

function plainSource(s: MapShape): string {
  const k = str(s.kind);
  switch (s.type) {
    case "rect":
      return `rect(${k}, ${nums(s.x, s.y, s.w, s.h)}${s.r === DEFAULT_RECT_RADIUS ? "" : `, ${num(s.r)}`})`;
    case "ellipse":
      return `ellipse(${k}, ${nums(s.cx, s.cy, s.rx, s.ry)}${
        s.hx && s.hy ? `, [${nums(s.hx, s.hy)}]` : ""
      })`;
    case "path":
      return `path(${k}, [${s.points.map(pointSource).join(", ")}]${s.w === undefined ? "" : `, ${num(s.w)}`})`;
  }
}

/** A long path's points a line each, as the formatter would write them, in what wraps the shape. */
function shapeLines(s: MapShape, indent: string): string[] {
  const one = `${indent}${shapeSource(s)},`;
  if (one.length <= 100 || s.type !== "path") return [one];
  // Whatever wraps the path (a name, a link, where it leads), opened before it and closed after.
  const plain = plainSource(s);
  const whole = shapeSource(s);
  const at = whole.indexOf(plain);
  const [open, close] = [whole.slice(0, at), whole.slice(at + plain.length)];
  const width = s.w === undefined ? "" : `, ${num(s.w)}`;
  return [
    `${indent}${open}path(${str(s.kind)}, [`,
    ...s.points.map((p) => `${indent}  ${pointSource(p)},`),
    `${indent}]${width})${close},`,
  ];
}

const levelField = (level: string | undefined) => (level ? `, level: ${str(level)}` : "");

function labelSource(l: MapLabel): string {
  const anchor = l.anchor && l.anchor !== "middle" ? `, anchor: ${str(l.anchor)}` : "";
  return `{ text: ${str(l.text)}, x: ${num(l.x)}, y: ${num(l.y)}${anchor}${levelField(l.level)} }`;
}

function pinSource(p: MapPin): string {
  const id = typeof p.id === "number" ? String(p.id) : str(p.id);
  return `{ kind: ${str(p.kind)}, id: ${id}, at: [${nums(...p.at)}]${levelField(p.level)} }`;
}

/** The shapes, each run of shapes on one level in an `onLevel` group. */
function shapesLines(shapes: MapShape[]): string[] {
  const lines: string[] = [];
  for (let i = 0; i < shapes.length;) {
    const level = shapes[i].level;
    let j = i;
    while (j < shapes.length && shapes[j].level === level) j++;
    const run = shapes.slice(i, j);
    if (level) {
      lines.push(`    ...onLevel(${str(level)}, [`);
      lines.push(...run.flatMap((s) => shapeLines(s, "      ")));
      lines.push("    ]),");
    } else lines.push(...run.flatMap((s) => shapeLines(s, "    ")));
    i = j;
  }
  return lines;
}

/** The map as a module. */
export function mapSource(map: MapDrawing, o: ExportOptions): string {
  const helpers = [
    ...new Set<string>([
      ...map.shapes.map((s) => s.type),
      ...(map.shapes.some((s) => s.level) ? ["onLevel"] : []),
      ...(map.shapes.some((s) => shapeTurn(s)) ? ["turn"] : []),
      ...(map.shapes.some((s) => s.link) ? ["linked"] : []),
      ...(map.shapes.some((s) => s.name) ? ["named"] : []),
      ...(map.shapes.some((s) => s.to) ? ["leadsTo"] : []),
      ...(map.shapes.some((s) => s.color) ? ["colored"] : []),
    ]),
  ].sort();
  const type = o.withoutPins ? `Omit<${o.type}, "pins">` : o.type;
  const lines = [
    ...(o.header ?? []).map((l) => `// ${l}`.trimEnd()),
    `import { ${[...helpers, `type ${o.type}`].join(", ")} } from ${str(o.from)};`,
    "",
    `export const ${o.name}: ${type} = {`,
    `  width: ${num(map.width)},`,
    `  height: ${num(map.height)},`,
    ...(map.levels?.length
      ? [
          "  levels: [",
          ...map.levels.map((l) => `    { id: ${str(l.id)}, name: ${str(l.name)} },`),
          "  ],",
          ...(map.ground ? [`  ground: ${str(map.ground)},`] : []),
        ]
      : []),
    "  shapes: [",
    ...shapesLines(map.shapes),
    "  ],",
    "  labels: [",
    ...map.labels.map((l) => `    ${labelSource(l)},`),
    "  ],",
    ...(map.doors?.length
      ? ["  doors: [", ...map.doors.map((d) => `    ${doorSource(d)},`), "  ],"]
      : []),
  ];
  if (!o.withoutPins) {
    lines.push("  pins: [");
    for (const p of map.pins) {
      const note = o.pinComment?.(p);
      lines.push(`    ${pinSource(p)},${note ? ` // ${note}` : ""}`);
    }
    lines.push("  ],");
  }
  lines.push("};", "");
  return lines.join("\n");
}

/** A name for a module's constant from a name or an id ("palm-brinks", "Palm Brinks" → "palmBrinks"). */
export function constName(s: string): string {
  const words = s
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .split(/[\s_-]+/)
    .filter(Boolean);
  const name = words
    .map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join("");
  return /^[a-z]/.test(name) ? name : `map${name}`;
}

/** A file name from a constant's name ("palmBrinks" → "palm-brinks.ts"). */
export const fileName = (name: string) =>
  `${name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}.ts`;
