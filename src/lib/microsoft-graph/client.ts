const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

export type GraphMessage = {
  id: string;
  from?: { user?: { id?: string; displayName?: string } | null } | null;
  createdDateTime: string;
  body?: { content?: string } | null;
  replyToId?: string | null;
  deletedDateTime?: string | null;
};

async function graphGet(url: string, token: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    throw new Error(`Graph request gagal (${url}): ${res.status} ${await res.text()}`);
  }
  return res.json();
}

async function fetchMessageReplies(
  token: string,
  teamId: string,
  channelId: string,
  messageId: string,
): Promise<GraphMessage[]> {
  const replies: GraphMessage[] = [];
  let next: string | undefined =
    `${GRAPH_BASE}/teams/${teamId}/channels/${channelId}/messages/${messageId}/replies?$top=50`;

  while (next) {
    const data = await graphGet(next, token);
    replies.push(...((data.value ?? []) as GraphMessage[]));
    next = data["@odata.nextLink"];
  }

  return replies;
}

// Menarik pesan dari sebuah channel. Delta query TIDAK selalu mem-backfill
// histori lama — panggilan pertamanya bisa jadi cuma titik awal "mulai dari
// sekarang", sehingga pesan yang sudah ada sebelum sync pertama tidak akan
// pernah muncul lewat delta saja. Supaya histori lama tetap kebawa: kalau
// belum ada `deltaLink` tersimpan (sync pertama untuk channel ini), pesan
// utama ditarik lewat listing biasa (yang pasti mengembalikan semua pesan
// saat ini) + balasannya ditarik per pesan, baru setelah itu delta endpoint
// dipanggil sekali untuk membuat deltaLink sebagai titik awal sync
// berikutnya. Kalau `deltaLink` sudah ada, langsung pakai delta seperti
// biasa (mengambil pesan baru/berubah sejak sync terakhir, termasuk balasan
// baru inline).
export async function fetchChannelMessagesDelta(
  token: string,
  teamId: string,
  channelId: string,
  deltaLink?: string | null,
): Promise<{ messages: GraphMessage[]; deltaLink?: string }> {
  const messages: GraphMessage[] = [];

  if (!deltaLink) {
    let listNext: string | undefined =
      `${GRAPH_BASE}/teams/${teamId}/channels/${channelId}/messages?$top=50`;

    while (listNext) {
      const data = await graphGet(listNext, token);
      const rootMessages = (data.value ?? []) as GraphMessage[];
      messages.push(...rootMessages);

      for (const root of rootMessages) {
        const replies = await fetchMessageReplies(token, teamId, channelId, root.id);
        messages.push(...replies);
      }

      listNext = data["@odata.nextLink"];
    }
  }

  let next: string | undefined =
    deltaLink ?? `${GRAPH_BASE}/teams/${teamId}/channels/${channelId}/messages/delta`;
  const seenIds = new Set(messages.map((m) => m.id));
  let newDeltaLink: string | undefined;

  while (next) {
    const data = await graphGet(next, token);
    for (const message of (data.value ?? []) as GraphMessage[]) {
      if (!seenIds.has(message.id)) {
        seenIds.add(message.id);
        messages.push(message);
      }
    }
    next = data["@odata.nextLink"];
    if (data["@odata.deltaLink"]) newDeltaLink = data["@odata.deltaLink"];
  }

  return { messages, deltaLink: newDeltaLink };
}

// Body pesan Teams datang sebagai HTML — cukup dibersihkan untuk keperluan
// klasifikasi, tidak perlu parser HTML penuh.
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
