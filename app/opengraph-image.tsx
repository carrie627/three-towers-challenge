import { ImageResponse } from "next/og";

export const alt = "Three Towers Challenge — a simple puzzle, a clever challenge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COLORS = ["#8f6fc9", "#cf5c8a", "#e2725b", "#e8b84a"];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background:
            "radial-gradient(120% 90% at 50% 0%, #1f3160 0%, #0c1328 55%, #070b17 100%)",
          color: "white",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", gap: 90, height: 250 }}>
          {[0, 1, 2].map((t) => (
            <div
              key={t}
              style={{
                width: 220,
                height: 250,
                display: "flex",
                flexDirection: "column-reverse",
                alignItems: "center",
                position: "relative",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  width: 14,
                  height: 250,
                  borderRadius: 7,
                  background: "#c4cad6",
                }}
              />
              {t === 0 &&
                COLORS.map((c, i) => (
                  <div
                    key={c}
                    style={{
                      width: 210 - i * 44,
                      height: 38,
                      borderRadius: 19,
                      background: c,
                      marginTop: 2,
                    }}
                  />
                ))}
            </div>
          ))}
        </div>
        <div
          style={{
            width: 900,
            height: 22,
            borderRadius: 11,
            background: "#2c3750",
            marginTop: -2,
          }}
        />
        <div
          style={{
            marginTop: 56,
            fontSize: 76,
            fontWeight: 700,
            letterSpacing: -1,
            fontFamily: "serif",
          }}
        >
          Three Towers Challenge
        </div>
        <div style={{ marginTop: 12, fontSize: 32, color: "#94a0bd" }}>
          A simple puzzle. A clever challenge.
        </div>
      </div>
    ),
    size,
  );
}
