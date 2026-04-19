import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = searchParams.get("lat");
  const lng = searchParams.get("lng");
  const timestamp = searchParams.get("timestamp");

  if (!lat || !lng) {
    return NextResponse.json({ error: "lat and lng required" }, { status: 400 });
  }

  try {
    const date = timestamp ? new Date(parseInt(timestamp)) : new Date();
    const dateStr = date.toISOString().split("T")[0];

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,wind_speed_10m,wind_direction_10m&start_date=${dateStr}&end_date=${dateStr}&timezone=auto`;

    const response = await fetch(url);
    const data = await response.json();

    const hour = date.getHours();
    const idx = Math.min(hour, (data.hourly?.time?.length ?? 1) - 1);

    return NextResponse.json({
      temperature: data.hourly?.temperature_2m?.[idx] ?? null,
      wind_speed: data.hourly?.wind_speed_10m?.[idx] ?? null,
      wind_direction: data.hourly?.wind_direction_10m?.[idx] ?? null,
      source: "open-meteo",
    });
  } catch {
    return NextResponse.json({ error: "Weather API failed" }, { status: 500 });
  }
}