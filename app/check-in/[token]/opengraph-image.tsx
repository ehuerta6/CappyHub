import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { createClient } from "@/lib/supabase/server";
import { formatCalendarDate, formatEventSchedule } from "@/lib/presentation";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Cappy Hub Event Check-in";

async function loadPublicImageDataUri(
  relativePath: string,
): Promise<string | null> {
  try {
    const filePath = path.join(process.cwd(), "public", relativePath);
    const buffer = await readFile(filePath);
    return `data:image/png;base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function CheckInOpenGraphImage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const [iconUri, mascotUri, eventResult] = await Promise.all([
    loadPublicImageDataUri("icons/icon-192.png"),
    loadPublicImageDataUri("mascot/cappy_ticket_events.png"),
    /^[0-9a-f-]{36}$/i.test(token)
      ? (async () => {
          try {
            const supabase = await createClient();
            const { data } = await supabase
              .rpc("get_event_checkin", { p_token: token })
              .maybeSingle();
            return data;
          } catch {
            return null;
          }
        })()
      : Promise.resolve(null),
  ]);

  const validEvent =
    eventResult && !eventResult.deleted && !eventResult.cancelled
      ? eventResult
      : null;

  const title = validEvent ? validEvent.name : "Event Check-in";
  const dateLabel = validEvent
    ? formatCalendarDate(validEvent.event_date)
    : "Coding Interview Club";
  const scheduleLabel = validEvent
    ? `${formatEventSchedule(validEvent.starts_at, validEvent.ends_at)} MT`
    : "Scan or open link to check in";
  const statusPill = validEvent
    ? validEvent.attendance_enabled && validEvent.period_writable
      ? "CHECK-IN READY"
      : "CHECK-IN CLOSED"
    : "CAPPY HUB";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#0c1118",
        backgroundImage:
          "radial-gradient(circle at 85% 20%, rgba(255, 130, 0, 0.22), transparent 50%)",
        color: "#f8fafc",
        padding: "56px 64px",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          {iconUri ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={iconUri}
              alt=""
              width={52}
              height={52}
              style={{ borderRadius: "14px" }}
            />
          ) : null}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span
              style={{
                fontSize: "24px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: "#ffffff",
              }}
            >
              Cappy Hub
            </span>
            <span
              style={{
                fontSize: "15px",
                color: "#94a3b8",
                letterSpacing: "0.04em",
                textTransform: "uppercase",
              }}
            >
              UTEP Coding Interview Club
            </span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            borderRadius: "999px",
            border: "1px solid rgba(255, 130, 0, 0.45)",
            backgroundColor: "rgba(255, 130, 0, 0.14)",
            padding: "10px 20px",
            fontSize: "16px",
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: "#ffb266",
          }}
        >
          {statusPill}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "40px",
          width: "100%",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            maxWidth: mascotUri ? "740px" : "100%",
          }}
        >
          <div
            style={{
              fontSize: title.length > 42 ? "48px" : "58px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              fontSize: "26px",
              color: "#cbd5e1",
            }}
          >
            <span>{dateLabel}</span>
            <span style={{ color: "#ffb266", fontWeight: 600 }}>
              {scheduleLabel}
            </span>
          </div>
        </div>

        {mascotUri ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "260px",
              height: "260px",
              borderRadius: "28px",
              border: "1px solid rgba(148, 163, 184, 0.2)",
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              padding: "20px",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mascotUri}
              alt=""
              width={210}
              height={210}
              style={{ objectFit: "contain" }}
            />
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid rgba(148, 163, 184, 0.2)",
          paddingTop: "22px",
          fontSize: "20px",
          color: "#94a3b8",
        }}
      >
        <span>Tap to record your attendance</span>
        <span style={{ color: "#f8fafc", fontWeight: 600 }}>
          Event Check-in
        </span>
      </div>
    </div>,
    {
      ...size,
    },
  );
}
