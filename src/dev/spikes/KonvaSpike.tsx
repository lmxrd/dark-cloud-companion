// Trial: the map editor on Konva (react-konva). A layer per floor; each shape a Path from our spec,
// dragged by Konva, resized by its Transformer (the scale turned back into the spec), and our own
// handles as small circles; undo is our history.
import { useEffect, useRef, useState } from "react";
import { Stage, Layer, Path, Circle, Text, Transformer, Group } from "react-konva";
import type Konva from "konva";
import type { MapDrawing, MapShape } from "@/lib/maps/shapes";
import { shapePath } from "@/lib/maps/shapes";
import { dragHandle, moveShape, shapeBounds, shapeHandles, snap } from "@/lib/maps/edit";
import { commit, history, redo, undo } from "@/lib/maps/history";
import { FILL, STROKE, scaleShape, thingKey, type SpikeProps } from "./common";

const ALL = "*";
const GRID = 12;

export function KonvaSpike({ map, things }: SpikeProps) {
  const [h, setH] = useState(() => history<MapDrawing>(map));
  const d = h.present;
  const set = (next: MapDrawing, key?: string) => setH((x) => commit(x, next, key, Date.now()));
  const levels = map.levels ?? [];
  const [view, setView] = useState(levels[0]?.id ?? ALL);
  const [front, setFront] = useState(levels[0]?.id ?? "");
  const [sel, setSel] = useState<number | null>(null);
  const [scale, setScale] = useState(1.8);
  const tr = useRef<Konva.Transformer>(null);
  const nodes = useRef(new Map<number, Konva.Path>());
  const names = new Map(things.map((t) => [thingKey(t.kind, t.id), t.n ? String(t.n) : t.kind[0]!]));

  useEffect(() => {
    const n = sel === null ? undefined : nodes.current.get(sel);
    tr.current?.nodes(n ? [n] : []);
  }, [sel, d]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "z" && (e.metaKey || e.ctrlKey)) setH((x) => (e.shiftKey ? redo(x) : undo(x)));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const lookOf = (level?: string) =>
    !level ? "solid" : view === ALL ? (level === front ? "solid" : "faded") : level === view ? "solid" : "hidden";
  const setShape = (i: number, s: MapShape, key?: string) =>
    set({ ...d, shapes: d.shapes.map((x, j) => (j === i ? s : x)) }, key);
  // Floors as Konva layers, the lowest first.
  const order = [undefined, ...levels.map((l) => l.id)];
  const selShape = sel === null ? undefined : d.shapes[sel];

  const btn = (on: boolean) => ({
    padding: "4px 10px",
    borderRadius: 8,
    border: "1px solid #888",
    background: on ? "#e2775c" : "#fff",
    color: on ? "#fff" : "#222",
  });
  return (
    <div style={{ position: "fixed", inset: 0, font: "13px system-ui" }}>
      <div style={{ display: "flex", gap: 6, padding: 8 }}>
        {levels.map((l) => (
          <button key={l.id} style={btn(view === l.id)} onClick={() => (setView(l.id), setFront(l.id))}>
            {l.name}
          </button>
        ))}
        <button style={btn(view === ALL)} onClick={() => setView(ALL)}>
          All floors
        </button>
        <button style={btn(false)} onClick={() => setH(undo)}>Undo</button>
        <button style={btn(false)} onClick={() => setScale((s) => s * 1.2)}>+</button>
        <button style={btn(false)} onClick={() => setScale((s) => s / 1.2)}>−</button>
      </div>
      <Stage
        width={window.innerWidth}
        height={window.innerHeight - 50}
        scaleX={scale}
        scaleY={scale}
        draggable
        onMouseDown={(e) => e.target === e.target.getStage() && setSel(null)}
        onWheel={(e) => {
          e.evt.preventDefault();
          setScale((s) => s * (e.evt.deltaY > 0 ? 0.95 : 1.05));
        }}
      >
        {order.map((level) => {
          const look = lookOf(level);
          if (look === "hidden") return null;
          const faded = look === "faded";
          return (
            <Layer key={level ?? "-"} listening={!faded} opacity={faded ? 0.5 : 1}>
              {d.shapes.map((s, i) =>
                s.level !== level ? null : (
                  <Path
                    key={i}
                    ref={(n) => void (n ? nodes.current.set(i, n) : nodes.current.delete(i))}
                    data={shapePath(s)}
                    fill={FILL[s.kind]}
                    opacity={faded ? 0.35 : 1}
                    stroke={STROKE}
                    strokeWidth={1.5}
                    dash={faded ? [5, 4] : undefined}
                    fillRule="evenodd"
                    draggable
                    onClick={() => setSel(i)}
                    onDragEnd={(e) => {
                      const n = e.target;
                      const b = shapeBounds(s);
                      const dx = snap(b.x + n.x(), GRID) - b.x;
                      const dy = snap(b.y + n.y(), GRID) - b.y;
                      n.position({ x: 0, y: 0 });
                      setShape(i, moveShape(s, dx, dy));
                    }}
                    onTransformEnd={(e) => {
                      const n = e.target;
                      const b = shapeBounds(s);
                      const [sx, sy] = [n.scaleX(), n.scaleY()];
                      // Konva scales round the stage origin: take the shape to its box's frame and back.
                      const local = scaleShape(moveShape(s, -b.x, -b.y), sx, sy);
                      const nx = b.x * sx + n.x();
                      const ny = b.y * sy + n.y();
                      n.setAttrs({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
                      setShape(i, moveShape(local, nx, ny));
                    }}
                  />
                ),
              )}
              {d.labels.map((l, i) =>
                l.level !== level ? null : (
                  <Text key={`l${i}`} x={l.x - 30} y={l.y - 10} text={l.text} fill="#f1ebe0" fontSize={12} />
                ),
              )}
              {d.pins.map((p, i) =>
                p.level !== level ? null : (
                  <Group
                    key={`p${i}`}
                    x={p.at[0]}
                    y={p.at[1]}
                    draggable
                    onDragEnd={(e) => {
                      const at: [number, number] = [snap(e.target.x(), 1), snap(e.target.y(), 1)];
                      set({ ...d, pins: d.pins.map((x, j) => (j === i ? { ...x, at } : x)) });
                    }}
                  >
                    <Circle radius={9} fill="#f2c94c" stroke="#1f2330" strokeWidth={1.5} />
                    <Text
                      text={names.get(thingKey(p.kind, p.id)) ?? "?"}
                      fontSize={10}
                      fontStyle="bold"
                      fill="#1f2330"
                      width={18}
                      x={-9}
                      y={-5}
                      align="center"
                    />
                  </Group>
                ),
              )}
              {selShape && selShape.level === level && (
                <>
                  <Transformer ref={tr} rotateEnabled={false} />
                  {shapeHandles(selShape).map((hd) => (
                    <Circle
                      key={hd.id}
                      x={hd.at[0]}
                      y={hd.at[1]}
                      radius={4 / scale}
                      fill="#fff"
                      stroke="#3b82f6"
                      draggable
                      onDragMove={(e) =>
                        setShape(sel!, dragHandle(selShape, hd.id, [snap(e.target.x(), GRID), snap(e.target.y(), GRID)]), `h${hd.id}`)
                      }
                    />
                  ))}
                </>
              )}
            </Layer>
          );
        })}
      </Stage>
    </div>
  );
}
