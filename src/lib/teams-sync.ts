import { createAdminClient } from "@/lib/supabase/admin";
import { getGraphToken } from "@/lib/microsoft-graph/auth";
import { fetchChannelMessagesDelta, stripHtml } from "@/lib/microsoft-graph/client";
import { classifyReport } from "@/lib/ai/classify-report";

// Batas jumlah panggilan LLM per klik "Proses dengan AI", supaya satu klik
// tidak tiba-tiba memproses ribuan pesan lama (mis. saat pertama kali
// dipasang di channel yang sudah punya banyak histori). Sisa pesan yang
// belum diproses tetap ada di teams_raw_messages, tinggal klik lagi.
const MAX_AI_CLASSIFICATIONS_PER_SYNC = Number(
  process.env.MAX_AI_CLASSIFICATIONS_PER_SYNC ?? 30,
);

// Team & channel dikonfigurasi lewat environment variable saja
// (MS_TEAM_ID/MS_CHANNEL_ID) — tidak ada langkah setup lain sebelum bisa
// mulai sync.
export function getConfiguredTeamAndChannel(): {
  teamId: string | null;
  channelId: string | null;
} {
  return {
    teamId: process.env.MS_TEAM_ID ?? null,
    channelId: process.env.MS_CHANNEL_ID ?? null,
  };
}

export type FetchRawMessagesResult = {
  fetched: number;
  newRaw: number;
};

// Langkah 1: tarik pesan dari Microsoft Teams dan simpan APA ADANYA ke
// teams_raw_messages. Tidak ada panggilan LLM di sini sama sekali — murni
// pemindahan data, jadi cepat dan tidak berbiaya. Klasifikasi dilakukan
// terpisah lewat classifyPendingMessages().
export async function fetchRawMessages(
  teamId: string,
  channelId: string,
): Promise<FetchRawMessagesResult> {
  const admin = createAdminClient();
  const token = await getGraphToken();

  const { data: syncState } = await admin
    .from("teams_sync_state")
    .select("delta_link")
    .eq("channel_id", channelId)
    .maybeSingle();

  const { messages, deltaLink } = await fetchChannelMessagesDelta(
    token,
    teamId,
    channelId,
    syncState?.delta_link,
  );

  const liveMessages = messages.filter((m) => !m.deletedDateTime);

  let newRaw = 0;
  for (const message of liveMessages) {
    const text = stripHtml(message.body?.content ?? "");
    if (!text) continue;

    // teams_message_id unik — insert pesan yang sudah pernah tersimpan
    // akan gagal (bukan exception, cuma `error` terisi) dan dilewati.
    const { error } = await admin.from("teams_raw_messages").insert({
      teams_message_id: message.id,
      channel_id: channelId,
      reply_to_id: message.replyToId ?? null,
      author_name: message.from?.user?.displayName ?? null,
      author_teams_user_id: message.from?.user?.id ?? null,
      message_text: text,
      message_created_at: message.createdDateTime,
    });

    if (!error) newRaw++;
  }

  if (deltaLink) {
    await admin.from("teams_sync_state").upsert({
      channel_id: channelId,
      delta_link: deltaLink,
      last_synced_at: new Date().toISOString(),
    });
  }

  return { fetched: liveMessages.length, newRaw };
}

export type ClassifyPendingResult = {
  classified: number;
  created: number;
  responsesRecorded: number;
  pendingRemaining: number;
};

// Langkah 2: proses pesan mentah yang masih menunggu (processed_at null).
// Balasan dicocokkan ke laporan yang sudah ada (murah, tanpa LLM); pesan
// utama diklasifikasi lewat LLM sampai batas MAX_AI_CLASSIFICATIONS_PER_SYNC
// per panggilan.
export async function classifyPendingMessages(channelId: string): Promise<ClassifyPendingResult> {
  const admin = createAdminClient();

  const { data: teamMembers } = await admin
    .from("support_team_members")
    .select("teams_user_id");
  const teamMemberIds = new Set((teamMembers ?? []).map((m) => m.teams_user_id));

  const { data: pendingReplies } = await admin
    .from("teams_raw_messages")
    .select("id, reply_to_id, author_teams_user_id, message_created_at")
    .eq("channel_id", channelId)
    .not("reply_to_id", "is", null)
    .is("processed_at", null);

  let responsesRecorded = 0;
  for (const reply of pendingReplies ?? []) {
    const responderId = reply.author_teams_user_id;

    if (responderId && teamMemberIds.has(responderId)) {
      const { data: report } = await admin
        .from("bug_reports")
        .select("id, reported_at, responded_at")
        .eq("teams_message_id", reply.reply_to_id)
        .maybeSingle();

      if (report && !report.responded_at) {
        const responseTimeSeconds = Math.max(
          0,
          Math.round(
            (new Date(reply.message_created_at).getTime() -
              new Date(report.reported_at).getTime()) /
              1000,
          ),
        );

        const { error } = await admin
          .from("bug_reports")
          .update({
            responded_at: reply.message_created_at,
            responder_teams_user_id: responderId,
            response_time_seconds: responseTimeSeconds,
          })
          .eq("id", report.id);

        if (!error) responsesRecorded++;
      }
    }

    await admin
      .from("teams_raw_messages")
      .update({ processed_at: new Date().toISOString() })
      .eq("id", reply.id);
  }

  const { data: pendingRoots } = await admin
    .from("teams_raw_messages")
    .select("id, teams_message_id, author_name, message_text, message_created_at")
    .eq("channel_id", channelId)
    .is("reply_to_id", null)
    .is("processed_at", null)
    .order("message_created_at", { ascending: true })
    .limit(MAX_AI_CLASSIFICATIONS_PER_SYNC);

  let classified = 0;
  let created = 0;

  for (const raw of pendingRoots ?? []) {
    const classification = await classifyReport(raw.message_text);
    classified++;

    if (classification.isBugReport) {
      const { error } = await admin.from("bug_reports").insert({
        teams_message_id: raw.teams_message_id,
        raw_message_id: raw.id,
        channel_id: channelId,
        author_name: raw.author_name,
        message_text: raw.message_text,
        reported_at: raw.message_created_at,
        is_bug_report: true,
        category: classification.category,
        summary: classification.summary,
      });
      if (!error) created++;
    }

    await admin
      .from("teams_raw_messages")
      .update({ processed_at: new Date().toISOString() })
      .eq("id", raw.id);
  }

  const { count: pendingRemaining } = await admin
    .from("teams_raw_messages")
    .select("id", { count: "exact", head: true })
    .eq("channel_id", channelId)
    .is("reply_to_id", null)
    .is("processed_at", null);

  return {
    classified,
    created,
    responsesRecorded,
    pendingRemaining: pendingRemaining ?? 0,
  };
}
