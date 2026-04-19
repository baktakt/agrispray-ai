import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "OpenAI API key not configured" }, { status: 500 });
    }
    const { default: OpenAI } = await import("openai");
    const openai = new OpenAI({ apiKey });
    const formData = await req.formData();
    const imageFile = formData.get("image") as File | null;
    const textEntry = formData.get("text") as string | null;

    // If text entry provided, parse it directly
    if (textEntry) {
      return NextResponse.json({
        product_name: textEntry,
        active_ingredient: "",
        dose_rate: "",
        phi_days: "",
        confidence: 0.3,
        source: "manual",
      });
    }

    if (!imageFile) {
      return NextResponse.json({ error: "No image provided" }, { status: 400 });
    }

    const bytes = await imageFile.arrayBuffer();
    const base64 = Buffer.from(bytes).toString("base64");
    const mimeType = imageFile.type || "image/jpeg";

    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: `You are a pesticide product label OCR assistant. Extract the following from the product label image and return ONLY valid JSON:
{
  "product_name": "",
  "active_ingredient": "",
  "dose_rate": "",
  "phi_days": "",
  "registration_number": "",
  "confidence": 0.0
}
Set confidence between 0 and 1 based on how clearly you can read the label. If you can't read something, leave it empty and set confidence lower.`
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Extract product information from this pesticide label." },
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } }
          ]
        }
      ],
      max_tokens: 300,
      temperature: 0,
    });

    const content = response.choices[0]?.message?.content || "{}";
    const cleaned = content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const parsed = JSON.parse(cleaned);
    parsed.source = "ocr";

    return NextResponse.json(parsed);
  } catch (error: unknown) {
    console.error("OCR error:", error);
    return NextResponse.json(
      { error: "OCR failed", details: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}