import { NextRequest, NextResponse } from "next/server";

// In-memory store for PoC (no database)
const records: Record<string, unknown>[] = [];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const record = {
      id: `rec_${Date.now()}`,
      ...body,
      created_at: new Date().toISOString(),
    };
    records.push(record);
    return NextResponse.json(record, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to create record" }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json({ records: records.reverse() });
}