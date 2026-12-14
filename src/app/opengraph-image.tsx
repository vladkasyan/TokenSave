import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt =
  "TokenSave — Track Real LLM Prompt Compression & Token Savings";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#09090b",
          backgroundImage:
            "radial-gradient(circle at 20% 15%, rgba(16, 185, 129, 0.18), transparent 45%), radial-gradient(circle at 85% 85%, rgba(6, 182, 212, 0.14), transparent 45%)",
          padding: "56px 64px",
          color: "#fafafa",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "12px",
                backgroundColor: "rgba(16, 185, 129, 0.15)",
                border: "1.5px solid rgba(16, 185, 129, 0.45)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                <path
                  d="M13 2L4 14H11L10 22L20 10H13L13 2Z"
                  fill="#10b981"
                  stroke="#34d399"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "30px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
              }}
            >
              TokenSave
            </div>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: "9999px",
              backgroundColor: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              color: "#6ee7b7",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            OpenAI & Anthropic Compatible Proxy
          </div>
        </div>

        {/* Center Headline */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "980px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "58px",
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            Track real LLM prompt compression &amp; token savings in production.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "24px",
              lineHeight: 1.4,
              color: "#a1a1aa",
            }}
          >
            Drop-in Edge proxy with real-time telemetry for LLMLingua, RAG
            pruning, and context optimization.
          </div>
        </div>

        {/* Sample Metrics Strip */}
        <div
          style={{
            display: "flex",
            gap: "20px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "20px 24px",
              borderRadius: "16px",
              backgroundColor: "rgba(24, 24, 27, 0.9)",
              border: "1px solid rgba(63, 63, 70, 0.8)",
            }}
          >
            <div style={{ display: "flex", fontSize: "15px", color: "#a1a1aa" }}>
              TOTAL TOKENS SAVED
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "34px",
                fontWeight: 700,
                color: "#ffffff",
                marginTop: "6px",
              }}
            >
              14.8M
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "20px 24px",
              borderRadius: "16px",
              backgroundColor: "rgba(6, 78, 59, 0.35)",
              border: "1px solid rgba(16, 185, 129, 0.45)",
            }}
          >
            <div style={{ display: "flex", fontSize: "15px", color: "#6ee7b7" }}>
              MONEY SAVED
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "34px",
                fontWeight: 700,
                color: "#34d399",
                marginTop: "6px",
              }}
            >
              $428.50
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "20px 24px",
              borderRadius: "16px",
              backgroundColor: "rgba(24, 24, 27, 0.9)",
              border: "1px solid rgba(63, 63, 70, 0.8)",
            }}
          >
            <div style={{ display: "flex", fontSize: "15px", color: "#a1a1aa" }}>
              AVG COMPRESSION
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "34px",
                fontWeight: 700,
                color: "#22d3ee",
                marginTop: "6px",
              }}
            >
              54.2%
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "20px 24px",
              borderRadius: "16px",
              backgroundColor: "rgba(24, 24, 27, 0.9)",
              border: "1px solid rgba(63, 63, 70, 0.8)",
            }}
          >
            <div style={{ display: "flex", fontSize: "15px", color: "#a1a1aa" }}>
              PROXY OVERHEAD
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "34px",
                fontWeight: 700,
                color: "#ffffff",
                marginTop: "6px",
              }}
            >
              &lt;15ms
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
