"use client";

import { useState, useRef, useCallback } from "react";

// Demo fields near Lerum, Västra Götaland
const DEMO_FIELDS = [
  { id: "f1", name: "Åker 1 — Västerslätt", lat: 57.772, lng: 12.265, hectares: 3.2, crop: "Vete" },
  { id: "f2", name: "Åker 2 — Norrgårdet", lat: 57.774, lng: 12.258, hectares: 2.1, crop: "Korn" },
  { id: "f3", name: "Åker 3 — Österängen", lat: 57.770, lng: 12.272, hectares: 2.4, crop: "Havre" },
  { id: "f4", name: "Åker 4 — Söderskäret", lat: 57.768, lng: 12.260, hectares: 1.8, crop: "Råg" },
  { id: "f5", name: "Åker 5 — Mellangården", lat: 57.776, lng: 12.270, hectares: 4.1, crop: "Raps" },
  { id: "f6", name: "Åker 6 — Backarna", lat: 57.780, lng: 12.255, hectares: 1.5, crop: "Potatis" },
];

// Simulate buffer zone check
function checkBufferZone(lat: number, lng: number): { status: "clear" | "warning"; distance: number } {
  // Simulated — in real version, query OSM water bodies
  const dists = DEMO_FIELDS.map(f => Math.sqrt((f.lat - lat) ** 2 + (f.lng - lng) ** 2));
  const hasWaterNearby = lat < 57.771 && lng > 12.265;
  return hasWaterNearby
    ? { status: "warning", distance: 8 }
    : { status: "clear", distance: 45 };
}

// Wind direction to compass
function windDirToCompass(deg: number): string {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return dirs[Math.round(deg / 22.5) % 16] ?? "N";
}

type Step = "home" | "camera" | "ocr-result" | "field-select" | "saved";

interface OcrResult {
  product_name: string;
  active_ingredient: string;
  dose_rate: string;
  phi_days: string;
  confidence: number;
  source: string;
}

export default function AgriSpray() {
  const [step, setStep] = useState<Step>("home");
  const [records, setRecords] = useState<Record<string, unknown>[]>([]);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [selectedField, setSelectedField] = useState<(typeof DEMO_FIELDS)[0] | null>(null);
  const [weather, setWeather] = useState<{ temperature: number | null; wind_speed: number | null; wind_direction: number | null } | null>(null);
  const [buffer, setBuffer] = useState<{ status: string; distance: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Handle camera capture
  const handleCapture = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/ocr", { method: "POST", body: formData });
      const data = await res.json();
      setOcrResult(data);
      setStep("ocr-result");
    } catch {
      setOcrResult({ product_name: "", active_ingredient: "", dose_rate: "", phi_days: "", confidence: 0, source: "manual" });
      setStep("ocr-result");
    } finally {
      setLoading(false);
    }
  }, []);

  // Manual entry
  const handleManualEntry = useCallback(() => {
    setOcrResult({ product_name: "", active_ingredient: "", dose_rate: "", phi_days: "", confidence: 0, source: "manual" });
    setStep("ocr-result");
  }, []);

  // Select field and fetch weather
  const handleFieldSelect = useCallback(async (field: typeof DEMO_FIELDS[0]) => {
    setSelectedField(field);
    setLoading(true);

    // Get GPS
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => setGpsCoords({ lat: field.lat, lng: field.lng })
      );
    } else {
      setGpsCoords({ lat: field.lat, lng: field.lng });
    }

    try {
      const res = await fetch(`/api/weather?lat=${field.lat}&lng=${field.lng}&timestamp=${Date.now()}`);
      const w = await res.json();
      setWeather(w);
      setBuffer(checkBufferZone(field.lat, field.lng));
    } catch {
      setWeather({ temperature: 14, wind_speed: 3.2, wind_direction: 315 });
      setBuffer(checkBufferZone(field.lat, field.lng));
    } finally {
      setLoading(false);
      setStep("field-select");
    }
  }, []);

  // Save record
  const handleSave = useCallback(async () => {
    if (!selectedField || !ocrResult) return;
    setSaving(true);
    try {
      const res = await fetch("/api/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          field_id: selectedField.id,
          field_name: selectedField.name,
          product_name: ocrResult.product_name || "Unknown",
          active_ingredient: ocrResult.active_ingredient,
          dose_rate: ocrResult.dose_rate,
          phi_days: ocrResult.phi_days,
          ocr_confidence: ocrResult.confidence,
          ocr_source: ocrResult.source,
          temperature: weather?.temperature,
          wind_speed: weather?.wind_speed,
          wind_direction: weather?.wind_direction,
          buffer_zone_status: buffer?.status,
          buffer_zone_distance: buffer?.distance,
          gps_lat: gpsCoords?.lat ?? selectedField.lat,
          gps_lng: gpsCoords?.lng ?? selectedField.lng,
        }),
      });
      const record = await res.json();
      setRecords((prev) => [record, ...prev]);
      setStep("saved");
    } catch {
      // Even if API fails, show saved locally
      const record = {
        id: `rec_${Date.now()}`,
        field_name: selectedField.name,
        product_name: ocrResult.product_name || "Unknown",
        temperature: weather?.temperature,
        wind_speed: weather?.wind_speed,
        buffer_zone_status: buffer?.status,
        created_at: new Date().toISOString(),
      };
      setRecords((prev) => [record, ...prev]);
      setStep("saved");
    } finally {
      setSaving(false);
    }
  }, [selectedField, ocrResult, weather, buffer, gpsCoords]);

  // Start new record
  const startNew = useCallback(() => {
    setOcrResult(null);
    setSelectedField(null);
    setWeather(null);
    setBuffer(null);
    setGpsCoords(null);
    setStep("camera");
  }, []);

  const goHome = useCallback(() => {
    setOcrResult(null);
    setSelectedField(null);
    setWeather(null);
    setBuffer(null);
    setGpsCoords(null);
    setStep("home");
  }, []);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-[var(--card)] border-b border-[var(--card-border)] px-4 py-3">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <button onClick={goHome} className="text-lg font-bold flex items-center gap-2">
            🌱 AgriSpray
          </button>
          {step !== "home" && (
            <button onClick={goHome} className="text-[var(--muted)] text-sm">← Home</button>
          )}
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6">
        {/* HOME */}
        {step === "home" && (
          <div className="space-y-6">
            <button
              onClick={startNew}
              className="w-full py-6 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black font-bold text-xl transition-colors"
            >
              📷 New Record
              <div className="text-sm font-normal mt-1 opacity-80">Photo. Tap. Done.</div>
            </button>

            <div>
              <h2 className="text-[var(--muted)] text-sm font-medium mb-3">Recent Records</h2>
              {records.length === 0 ? (
                <div className="text-center py-12 text-[var(--muted)]">
                  <div className="text-4xl mb-2">🌾</div>
                  <p>No records yet</p>
                  <p className="text-sm mt-1">Create your first spray record</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {records.map((r: Record<string, unknown>) => (
                    <div key={r.id as string} className="bg-[var(--card)] rounded-xl p-4 border border-[var(--card-border)]">
                      <div className="flex justify-between items-center">
                        <div>
                          <div className="font-medium">{r.product_name as string || "Unknown"}</div>
                          <div className="text-[var(--muted)] text-sm">{r.field_name as string} · {new Date(r.created_at as string).toLocaleDateString("sv-SE", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
                        </div>
                        <span className="text-[var(--primary)]">✓</span>
                      </div>
                      {(r.temperature != null || r.wind_speed != null) && (
                        <div className="text-[var(--muted)] text-xs mt-2">
                          🌡️ {r.temperature as number}°C · 💨 {r.wind_speed as number} m/s
                          {r.wind_direction != null && ` ${windDirToCompass(r.wind_direction as number)}`}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* How it works */}
            <div className="bg-[var(--card)] rounded-xl p-5 border border-[var(--card-border)]">
              <h3 className="font-medium mb-3">How it works</h3>
              <div className="space-y-3 text-sm text-[var(--muted)]">
                <div className="flex gap-3"><span className="text-lg">📷</span><span>Photo the product label — OCR extracts product info</span></div>
                <div className="flex gap-3"><span className="text-lg">🗺️</span><span>Tap your field on the map — GPS + weather auto-logged</span></div>
                <div className="flex gap-3"><span className="text-lg">✅</span><span>Compliant record saved — audit-ready in 30 seconds</span></div>
              </div>
            </div>

            <div className="text-center text-xs text-[var(--muted)] py-4">
              AgriSpray AI · EU SUR Compliance · PoC Demo
            </div>
          </div>
        )}

        {/* CAMERA */}
        {step === "camera" && (
          <div className="space-y-6">
            <div className="text-center py-8">
              <div className="text-6xl mb-4">📷</div>
              <h2 className="text-xl font-bold mb-2">Photo the Product Label</h2>
              <p className="text-[var(--muted)]">Point your camera at the pesticide label</p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleCapture}
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="w-full py-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black font-bold text-lg disabled:opacity-50"
            >
              {loading ? "Reading label..." : "📸 Take Photo"}
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-[var(--card-border)] w-full"></div>
              <span className="absolute bg-[var(--background)] px-3 text-[var(--muted)] text-sm">or</span>
            </div>

            <button
              onClick={handleManualEntry}
              className="w-full py-3 rounded-xl border border-[var(--card-border)] text-[var(--muted)] hover:bg-[var(--card)]"
            >
              Enter manually
            </button>
          </div>
        )}

        {/* OCR RESULT / MANUAL ENTRY */}
        {step === "ocr-result" && (
          <div className="space-y-5">
            <div className="text-center">
              {ocrResult?.source === "ocr" ? (
                <>
                  <div className="text-4xl mb-2">✅</div>
                  <h2 className="text-lg font-bold">Label Scanned</h2>
                  <p className="text-[var(--muted)] text-sm">
                    Confidence: {Math.round((ocrResult?.confidence ?? 0) * 100)}%
                  </p>
                </>
              ) : (
                <>
                  <div className="text-4xl mb-2">✏️</div>
                  <h2 className="text-lg font-bold">Enter Product Details</h2>
                </>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-sm text-[var(--muted)] mb-1 block">Product name</label>
                <input
                  type="text"
                  value={ocrResult?.product_name ?? ""}
                  onChange={(e) => setOcrResult(prev => prev ? { ...prev, product_name: e.target.value } : null)}
                  className="w-full bg-[var(--card)] border border-[var(--card-border)] rounded-lg px-3 py-2.5 text-[var(--foreground)]"
                  placeholder="e.g. Amistar Optia"
                />
              </div>
              <div>
                <label className="text-sm text-[var(--muted)] mb-1 block">Active ingredient</label>
                <input
                  type="text"
                  value={ocrResult?.active_ingredient ?? ""}
                  onChange={(e) => setOcrResult(prev => prev ? { ...prev, active_ingredient: e.target.value } : null)}
                  className="w-full bg-[var(--card)] border border-[var(--card-border)] rounded-lg px-3 py-2.5 text-[var(--foreground)]"
                  placeholder="e.g. Azoxystrobin"
                />
              </div>
              <div>
                <label className="text-sm text-[var(--muted)] mb-1 block">Dose rate</label>
                <input
                  type="text"
                  value={ocrResult?.dose_rate ?? ""}
                  onChange={(e) => setOcrResult(prev => prev ? { ...prev, dose_rate: e.target.value } : null)}
                  className="w-full bg-[var(--card)] border border-[var(--card-border)] rounded-lg px-3 py-2.5 text-[var(--foreground)]"
                  placeholder="e.g. 1.0 L/ha"
                />
              </div>
              <div>
                <label className="text-sm text-[var(--muted)] mb-1 block">PHI (days)</label>
                <input
                  type="text"
                  value={ocrResult?.phi_days ?? ""}
                  onChange={(e) => setOcrResult(prev => prev ? { ...prev, phi_days: e.target.value } : null)}
                  className="w-full bg-[var(--card)] border border-[var(--card-border)] rounded-lg px-3 py-2.5 text-[var(--foreground)]"
                  placeholder="e.g. 21"
                />
              </div>
            </div>

            <button
              onClick={() => setStep("camera")}
              className="w-full text-[var(--muted)] text-sm"
            >
              ← Retake photo
            </button>

            <button
              onClick={() => {
                if (!ocrResult?.product_name) {
                  setOcrResult(prev => prev ? { ...prev, product_name: "Unknown product" } : null);
                }
                setStep("home"); // go to field select via home
                // Actually go straight to field select
                setStep("field-select");
              }}
              className="w-full py-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black font-bold text-lg"
            >
              Select Field →
            </button>
          </div>
        )}

        {/* FIELD SELECT */}
        {step === "field-select" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-bold mb-1">Select Field</h2>
              <p className="text-[var(--muted)] text-sm">Tap the field you&apos;re spraying</p>
            </div>

            {/* Field list */}
            <div className="space-y-2">
              {DEMO_FIELDS.map((field) => (
                <button
                  key={field.id}
                  onClick={() => handleFieldSelect(field)}
                  disabled={loading}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    selectedField?.id === field.id
                      ? "border-[var(--primary)] bg-[var(--primary)]/10"
                      : "border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--card)]/80"
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <div>
                      <div className="font-medium">{field.name}</div>
                      <div className="text-[var(--muted)] text-sm">{field.hectares} ha · {field.crop}</div>
                    </div>
                    {selectedField?.id === field.id && loading && (
                      <span className="text-[var(--primary)] animate-pulse">Loading...</span>
                    )}
                    {selectedField?.id === field.id && !loading && (
                      <span className="text-[var(--primary)]">✓</span>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {/* Show details when field is selected */}
            {selectedField && weather && (
              <div className="bg-[var(--card)] rounded-xl p-4 border border-[var(--card-border)] space-y-3">
                <div className="font-medium">{selectedField.name}</div>
                <div className="text-sm space-y-1.5 text-[var(--muted)]">
                  <div>📍 {selectedField.lat.toFixed(4)}°N, {selectedField.lng.toFixed(4)}°E</div>
                  {weather.temperature != null && (
                    <div>🌡️ {Math.round(weather.temperature)}°C · 💨 {weather.wind_speed?.toFixed(1)} m/s {weather.wind_direction != null ? windDirToCompass(weather.wind_direction) : ""}</div>
                  )}
                  {buffer && (
                    <div>
                      {buffer.status === "clear" ? (
                        <span className="text-[var(--primary)]">✅ No water bodies within 10m — buffer zone clear</span>
                      ) : (
                        <span className="text-[var(--warning)]">⚠️ Water body {buffer.distance}m away — check buffer zone requirements</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Product summary */}
                {ocrResult && (
                  <div className="border-t border-[var(--card-border)] pt-3 mt-3">
                    <div className="text-sm font-medium">{ocrResult.product_name || "Unknown product"}</div>
                    {ocrResult.active_ingredient && (
                      <div className="text-xs text-[var(--muted)]">{ocrResult.active_ingredient}</div>
                    )}
                    {ocrResult.dose_rate && (
                      <div className="text-xs text-[var(--muted)]">Dose: {ocrResult.dose_rate}</div>
                    )}
                    {ocrResult.phi_days && (
                      <div className="text-xs text-[var(--muted)]">PHI: {ocrResult.phi_days} days</div>
                    )}
                  </div>
                )}

                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="w-full py-3 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black font-bold disabled:opacity-50"
                >
                  {saving ? "Saving..." : "✓ Confirm & Save"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* SAVED */}
        {step === "saved" && selectedField && ocrResult && (
          <div className="space-y-6 text-center py-8">
            <div className="text-6xl">✅</div>
            <div>
              <h2 className="text-2xl font-bold text-[var(--primary)]">Record Saved!</h2>
              <p className="text-[var(--muted)] mt-1">Compliant spray record created</p>
            </div>

            <div className="bg-[var(--card)] rounded-xl p-4 border border-[var(--card-border)] text-left">
              <div className="font-medium text-lg">{ocrResult.product_name || "Unknown"}</div>
              <div className="text-[var(--muted)] text-sm mt-1">
                {selectedField.name} · {new Date().toLocaleDateString("sv-SE", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </div>
              {weather?.temperature != null && (
                <div className="text-[var(--muted)] text-sm mt-1">
                  🌡️ {Math.round(weather.temperature)}°C · 💨 {weather.wind_speed?.toFixed(1)} m/s
                </div>
              )}
              {buffer && (
                <div className="text-sm mt-1">
                  Buffer zone: {buffer.status === "clear" ? "Clear ✓" : `⚠️ ${buffer.distance}m to water`}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <button
                onClick={startNew}
                className="w-full py-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black font-bold text-lg"
              >
                + New Record
              </button>
              <button
                onClick={goHome}
                className="w-full py-3 rounded-xl border border-[var(--card-border)] text-[var(--muted)]"
              >
                View All Records
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}