import OpenAI from "openai";

// LLM sendiri (bukan Claude/Anthropic), diakses lewat endpoint yang
// kompatibel dengan format OpenAI chat completions. LLM_BASE_URL harus
// menunjuk ke prefix yang diikuti "/chat/completions" oleh SDK ini
// (contoh umum: "https://host-kamu.com/v1").
const client = new OpenAI({
  apiKey: process.env.LLM_API_KEY,
  baseURL: process.env.LLM_BASE_URL,
});

const MODEL = process.env.LLM_MODEL || "gpt-5.4.0";

export type ClassificationResult = {
  isBugReport: boolean;
  category: string;
  summary: string;
};

const SYSTEM_PROMPT =
  "Kamu adalah pengklasifikasi laporan bug/isu dari channel Teams. " +
  "Balas HANYA dengan objek JSON valid tanpa markdown, tanpa penjelasan " +
  "tambahan, persis dengan bentuk berikut:\n" +
  '{"is_bug_report": boolean, "category": string, "summary": string}\n\n' +
  "is_bug_report: true kalau pesan melaporkan bug, error, atau permintaan " +
  "perbaikan/fitur yang spesifik dan perlu ditindaklanjuti; false untuk " +
  "obrolan biasa, pertanyaan yang sudah terjawab, atau hal tidak relevan.\n" +
  "category: slug singkat (2-4 kata, huruf kecil, dipisah tanda hubung) " +
  "yang mengidentifikasi isu yang mendasarinya, dipakai untuk " +
  "mengelompokkan laporan dari isu berulang yang sama, contoh: " +
  "'login-timeout', 'export-pdf-error'. Pakai slug yang konsisten untuk " +
  "isu yang sama meski kalimat pelapornya berbeda-beda.\n" +
  "summary: satu kalimat ringkas dalam Bahasa Indonesia.";

// Ambil objek JSON pertama dari teks respons — jaga-jaga kalau model
// membungkusnya dengan ```json ... ``` atau menambahkan teks lain di luar
// instruksi, karena tidak semua endpoint LLM kompatibel mendukung mode
// JSON terstruktur secara ketat.
function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    return text.slice(start, end + 1);
  }
  return text;
}

export async function classifyReport(messageText: string): Promise<ClassificationResult> {
  const response = await client.chat.completions.create({
    model: MODEL,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Klasifikasikan pesan berikut:\n\n"""${messageText}"""`,
      },
    ],
  });

  const raw = response.choices[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(extractJsonObject(raw)) as {
    is_bug_report?: boolean;
    category?: string;
    summary?: string;
  };

  return {
    isBugReport: Boolean(parsed.is_bug_report),
    category: parsed.category?.trim() || "uncategorized",
    summary: parsed.summary?.trim() ?? "",
  };
}
