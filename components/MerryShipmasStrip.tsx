"use client";

const BULBS = Array.from({ length: 48 }, (_, i) => {
  if (i % 6 === 0) return { color: "#f2b84b", lit: true };
  if (i % 6 === 2) return { color: "#ff5433", lit: i % 12 === 2 };
  if (i % 6 === 4) return { color: "#6fc2b0", lit: i % 12 === 4 };
  return { color: "#453a28", lit: false };
});

export default function MerryShipmasStrip() {
  return (
    <div className="ms-strip" role="banner" aria-label="Merry Shipmas 2026">
      <div className="ms-bulb-track" aria-hidden="true">
        {BULBS.map((b, i) => (
          <span
            key={i}
            className={b.lit ? "ms-bulb ms-bulb-lit" : "ms-bulb"}
            style={{
              background: b.color,
              boxShadow: b.lit ? `0 0 6px ${b.color}` : "none",
            }}
          />
        ))}
      </div>
      <div className="ms-strip-inner">
        <a
          href="https://merryshipmas.com"
          target="_blank"
          rel="noreferrer"
          className="ms-strip-link"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 8 8"
            shapeRendering="crispEdges"
            aria-hidden="true"
            style={{ flexShrink: 0, imageRendering: "pixelated" }}
          >
            <rect x="3" y="0" width="2" height="1" fill="#f2b84b" />
            <rect x="3" y="1" width="2" height="1" fill="#6fc2b0" />
            <rect x="2" y="2" width="4" height="1" fill="#6fc2b0" />
            <rect x="1" y="3" width="6" height="1" fill="#2f6159" />
            <rect x="2" y="3" width="1" height="1" fill="#ff5433" />
            <rect x="5" y="3" width="1" height="1" fill="#f2b84b" />
            <rect x="1" y="4" width="6" height="1" fill="#6fc2b0" />
            <rect x="0" y="5" width="8" height="1" fill="#2f6159" />
            <rect x="3" y="5" width="1" height="1" fill="#ff5433" />
            <rect x="6" y="5" width="1" height="1" fill="#f2b84b" />
            <rect x="3" y="6" width="2" height="2" fill="#8b5a2b" />
          </svg>
          <span className="ms-muted">BUILT FOR</span>
          <span className="ms-brand">MERRY SHIPMAS</span>
          <span className="ms-year">2026</span>
        </a>
        <div className="ms-strip-right">
          <span className="ms-badge">NERDCONF</span>
          <span className="ms-date">DEC 12-20</span>
        </div>
      </div>
    </div>
  );
}
