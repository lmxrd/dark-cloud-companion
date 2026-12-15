// Trial: the map editor on Leaflet with Geoman, the way many game fan maps are drawn: a flat map
// (CRS.Simple, y down as -lat), a layer group per floor, Geoman's drawing and editing tools. Leaflet
// has rectangles, circles and polygons; ellipses, rings and arches are drawn as fixed outlines here
// (Geoman cannot edit them as what they are).
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import type { MapDrawing, MapPin, MapShape, Point } from "@/lib/maps/shapes";
import { bandCorners, polygonCorners } from "@/lib/maps/shapes";
import {
  FILL,
  KIND_COLOR,
  STROKE,
  pinLabel,
  thingKey,
  type SpikeProps,
  type SpikeThing,
} from "./common";
import { ThingPicker } from "./ThingPicker";

const ALL = "*";
const ll = ([x, y]: Point): L.LatLngTuple => [-y, x];
const pt = (l: L.LatLng): Point => [Math.round(l.lng), Math.round(-l.lat)];
const ellipsePts = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from = 0,
  to = Math.PI * 2,
  n = 48,
) =>
  Array.from({ length: n + 1 }, (_, i): Point => {
    const a = from + ((to - from) * i) / n;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });

type Entry = { layer: L.Layer; spec: MapShape };

/** A shape as a Leaflet layer, and whether Geoman can edit it as what it is. */
function toLayer(s: MapShape): { layer: L.Path; editable: boolean } {
  const style = { color: STROKE, weight: 1.5, fillColor: FILL[s.kind], fillOpacity: 1 };
  switch (s.type) {
    case "rect":
      return {
        layer: L.rectangle([ll([s.x, s.y]), ll([s.x + s.w, s.y + s.h])], style),
        editable: true,
      };
    case "circle":
      return { layer: L.circle(ll([s.cx, s.cy]), { ...style, radius: s.r }), editable: true };
    case "poly":
      return { layer: L.polygon(s.points.map(ll), style), editable: true };
    case "polygon":
      return { layer: L.polygon(polygonCorners(s).map(ll), style), editable: true };
    case "band":
      return { layer: L.polygon(bandCorners(s).map(ll), style), editable: true };
    case "ellipse":
      return {
        layer: L.polygon(ellipsePts(s.cx, s.cy, s.rx, s.ry).map(ll), style),
        editable: false,
      };
    case "ring":
      return {
        layer: L.polygon(
          [ellipsePts(s.cx, s.cy, s.rx, s.ry).map(ll), ellipsePts(s.cx, s.cy, s.hx, s.hy).map(ll)],
          style,
        ),
        editable: false,
      };
    case "arch": {
      const outer = ellipsePts(s.cx, s.cy, s.rx, s.ry, Math.PI, Math.PI * 2, 24);
      const inner = ellipsePts(s.cx, s.cy, s.rx - s.w, s.ry - s.w, Math.PI * 2, Math.PI, 24);
      const pts: Point[] = [
        [s.cx - s.rx, s.cy + s.legs],
        ...outer,
        [s.cx + s.rx, s.cy + s.legs],
        [s.cx + s.rx - s.w, s.cy + s.legs],
        ...inner,
        [s.cx - s.rx + s.w, s.cy + s.legs],
      ];
      return { layer: L.polygon(pts.map(ll), style), editable: false };
    }
  }
}

/** A layer back as a shape: rectangles and circles as such, any polygon Geoman edited as points. */
function fromLayer(e: Entry, editable: boolean): MapShape {
  const { spec, layer } = e;
  const base = { kind: spec.kind, ...(spec.level ? { level: spec.level } : {}) };
  if (!editable) return spec;
  if (layer instanceof L.Rectangle) {
    const b = layer.getBounds();
    const [x, y] = pt(b.getNorthWest());
    const [x2, y2] = pt(b.getSouthEast());
    return {
      ...base,
      type: "rect",
      x,
      y,
      w: x2 - x,
      h: y2 - y,
      r: spec.type === "rect" ? spec.r : 6,
    };
  }
  if (layer instanceof L.Circle) {
    const [cx, cy] = pt(layer.getLatLng());
    return { ...base, type: "circle", cx, cy, r: Math.round(layer.getRadius()) };
  }
  // A regular polygon or a band edited by its corners is no longer one: it comes back as points.
  const lls = (layer as L.Polygon).getLatLngs()[0] as L.LatLng[];
  return { ...base, type: "poly", points: lls.map(pt) };
}

export function LeafletSpike({ map, things }: SpikeProps) {
  const el = useRef<HTMLDivElement>(null);
  const lm = useRef<L.Map>(null);
  const groups = useRef(new Map<string, L.LayerGroup>());
  const entries = useRef<(Entry & { editable: boolean })[]>([]);
  const pins = useRef<{ pin: MapPin; marker: L.Marker }[]>([]);
  const levels = map.levels ?? [];
  const [view, setView] = useState(levels[0]?.id ?? ALL);
  const [front, setFront] = useState(levels[0]?.id ?? "");
  const [armed, setArmed] = useState<SpikeThing | null>(null);
  const armedRef = useRef(armed);
  armedRef.current = armed;
  const levelRef = useRef("");
  levelRef.current = view === ALL ? front : view;
  const [picked, setPicked] = useState<SpikeThing>();
  const [pinned, setPinned] = useState(new Set(map.pins.map((p) => thingKey(p.kind, p.id))));
  const byKey = new Map(things.map((t) => [thingKey(t.kind, t.id), t]));

  const addPin = (pin: MapPin) => {
    const t = byKey.get(thingKey(pin.kind, pin.id));
    const marker = L.marker(ll(pin.at), {
      draggable: true,
      icon: L.divIcon({
        className: "",
        html: `<div style="width:18px;height:18px;border-radius:50%;background:${KIND_COLOR[pin.kind] ?? "#ccc"};border:1.5px solid #1f2330;font:700 10px system-ui;color:#1f2330;display:flex;align-items:center;justify-content:center">${pinLabel(t, pin.kind)}</div>`,
        iconSize: [18, 18],
      }),
    })
      .bindTooltip(t?.name ?? String(pin.id))
      .on("click", () => setPicked(t))
      .on("dragend", () => (entry.pin = { ...entry.pin, at: pt(marker.getLatLng()) }));
    const entry = { pin, marker };
    pins.current.push(entry);
    marker.addTo(groups.current.get(pin.level ?? "") ?? groups.current.get("")!);
  };

  useEffect(() => {
    const m = L.map(el.current!, { crs: L.CRS.Simple, minZoom: -3, maxZoom: 4, zoomSnap: 0.25 });
    lm.current = m;
    for (const level of ["", ...levels.map((l) => l.id)])
      groups.current.set(level, L.layerGroup().addTo(m));
    for (const s of map.shapes) {
      const { layer, editable } = toLayer(s);
      if (!editable) layer.options.pmIgnore = true;
      layer.addTo(groups.current.get(s.level ?? "")!);
      entries.current.push({ layer, spec: s, editable });
    }
    for (const p of map.pins) addPin(p);
    m.fitBounds([ll([0, 0]), ll([map.width, map.height])]);
    m.pm.addControls({
      position: "topleft",
      drawCircleMarker: false,
      drawPolyline: false,
      drawText: false,
      rotateMode: false,
    });
    m.pm.setGlobalOptions({ snappable: true, snapDistance: 12 });
    m.on("click", (e) => {
      const t = armedRef.current;
      if (!t) return;
      const level = levelRef.current;
      addPin({ kind: t.kind, id: t.id, at: pt(e.latlng), ...(level ? { level } : {}) });
      setPinned((s) => new Set(s).add(thingKey(t.kind, t.id)));
      setPicked(t);
      setArmed(null);
    });
    (window as unknown as { spikeSave: () => MapDrawing }).spikeSave = () => ({
      ...map,
      shapes: entries.current.map((e) => fromLayer(e, e.editable)),
      pins: pins.current.map((p) => p.pin),
    });
    return () => void m.remove();
  }, []);

  // Floors: the one shown solid, the others hidden, or faded and left alone in All floors.
  useEffect(() => {
    const m = lm.current;
    if (!m) return;
    for (const [level, g] of groups.current) {
      const look = !level
        ? "solid"
        : view === ALL
          ? level === front
            ? "solid"
            : "faded"
          : level === view
            ? "solid"
            : "hidden";
      if (look === "hidden") g.remove();
      else g.addTo(m);
      g.eachLayer((l) => {
        if (l instanceof L.Path)
          l.setStyle({
            fillOpacity: look === "faded" ? 0.18 : 1,
            dashArray: look === "faded" ? "5 4" : "",
            opacity: look === "faded" ? 0.6 : 1,
          });
        if (l instanceof L.Marker) l.setOpacity(look === "faded" ? 0.45 : 1);
      });
      if (look === "solid") g.eachLayer((l) => void (l instanceof L.Path && l.bringToFront()));
    }
  }, [view, front]);

  const btn = (on: boolean) => ({
    padding: "4px 10px",
    borderRadius: 8,
    border: "1px solid #888",
    background: on ? "#e2775c" : "#fff",
    color: on ? "#fff" : "#222",
  });
  return (
    <div style={{ position: "fixed", inset: 0, font: "13px system-ui" }}>
      <div style={{ display: "flex", gap: 6, padding: 8, height: 30 }}>
        {levels.map((l) => (
          <button
            key={l.id}
            style={btn(view === l.id)}
            onClick={() => (setView(l.id), setFront(l.id))}
          >
            {l.name}
          </button>
        ))}
        <button style={btn(view === ALL)} onClick={() => setView(ALL)}>
          All floors
        </button>
      </div>
      <div
        ref={el}
        style={{
          position: "absolute",
          top: 46,
          left: 0,
          right: 296,
          bottom: 0,
          background: "#1a1d26",
        }}
      />
      <ThingPicker things={things} pinned={pinned} armed={armed} onArm={setArmed} picked={picked} />
    </div>
  );
}
