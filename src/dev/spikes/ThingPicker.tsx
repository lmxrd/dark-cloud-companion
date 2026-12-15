// The trials' list of a town's things: pick one, then click its spot on the map to pin it.
import { KIND_COLOR, thingKey, type SpikeThing } from "./common";

export function ThingPicker({
  things,
  pinned,
  armed,
  onArm,
  picked,
}: {
  things: SpikeThing[];
  /** The things pinned already, by thingKey. */
  pinned: Set<string>;
  armed: SpikeThing | null;
  onArm: (t: SpikeThing | null) => void;
  /** The thing of the pin picked on the map. */
  picked?: SpikeThing;
}) {
  const kinds = [...new Set(things.map((t) => t.kind))];
  return (
    <div
      style={{
        position: "fixed",
        right: 8,
        top: 56,
        bottom: 8,
        width: 280,
        overflow: "auto",
        background: "#232736",
        border: "1px solid #555",
        borderRadius: 10,
        padding: 8,
        font: "12px system-ui",
        color: "#f1ebe0",
        zIndex: 1000,
      }}
      data-testid="things"
    >
      <div style={{ marginBottom: 6, minHeight: 32 }} data-testid="picked">
        {picked ? (
          <>
            Picked pin: <b>{picked.kind}</b> · {picked.name}
          </>
        ) : armed ? (
          <>
            Click the map to pin <b>{armed.name}</b>
          </>
        ) : (
          "Pick a thing, then click its spot."
        )}
      </div>
      {kinds.map((k) => (
        <div key={k}>
          <div style={{ fontWeight: 700, marginTop: 8, color: KIND_COLOR[k] }}>{k}</div>
          {things
            .filter((t) => t.kind === k)
            .map((t) => {
              const key = thingKey(t.kind, t.id);
              const on = armed && thingKey(armed.kind, armed.id) === key;
              return (
                <button
                  key={key}
                  onClick={() => onArm(on ? null : t)}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: "2px 4px",
                    border: 0,
                    borderRadius: 4,
                    background: on ? "#e2775c" : "transparent",
                    color: pinned.has(key) ? "#8a8f9c" : "#f1ebe0",
                    cursor: "pointer",
                  }}
                >
                  {t.n ? `${t.n}. ` : ""}
                  {t.name}
                  {pinned.has(key) ? " ✓" : ""}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
