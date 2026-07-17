import { NextRequest, NextResponse } from "next/server";
import {
  classifyPendingMessages,
  fetchRawMessages,
  getConfiguredTeamAndChannel,
} from "@/lib/teams-sync";

export const maxDuration = 300;

function isAuthorized(request: NextRequest): boolean {
  const expected = process.env.TEAMS_SYNC_SECRET;
  const fromHeader = request.headers.get("x-sync-secret");
  const fromQuery = request.nextUrl.searchParams.get("secret");
  return Boolean(expected) && (fromHeader === expected || fromQuery === expected);
}

// Endpoint ini untuk penjadwalan OTOMATIS opsional (cron eksternal) — di
// sini kedua langkah (tarik + klasifikasi) dijalankan berurutan dalam satu
// panggilan, karena cron tidak butuh visibilitas per-langkah seperti UI.
// Trigger utama sehari-hari tetap dua tombol terpisah di dashboard
// (fetchMessagesAction & classifyPendingAction di sync-actions.ts).
async function handle(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { teamId, channelId } = getConfiguredTeamAndChannel();
  if (!teamId || !channelId) {
    return NextResponse.json(
      { error: "MS_TEAM_ID/MS_CHANNEL_ID belum diisi di environment variables." },
      { status: 400 },
    );
  }

  const fetchResult = await fetchRawMessages(teamId, channelId);
  const classifyResult = await classifyPendingMessages(channelId);

  return NextResponse.json({ fetch: fetchResult, classify: classifyResult });
}

export async function POST(request: NextRequest) {
  return handle(request);
}

export async function GET(request: NextRequest) {
  return handle(request);
}
