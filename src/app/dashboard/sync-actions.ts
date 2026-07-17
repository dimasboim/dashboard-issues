"use server";

import OpenAI from "openai";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  classifyPendingMessages,
  fetchRawMessages,
  getConfiguredTeamAndChannel,
  type ClassifyPendingResult,
  type FetchRawMessagesResult,
} from "@/lib/teams-sync";

async function requireLoggedInUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export type FetchState = {
  result: FetchRawMessagesResult | null;
  error: string | null;
};

// Langkah 1 — tombol "Tarik dari Teams". Hanya memindahkan data mentah,
// tidak memanggil LLM, jadi aman diklik kapan pun tanpa biaya.
export async function fetchMessagesAction(
  _prevState: FetchState,
  _formData: FormData,
): Promise<FetchState> {
  const user = await requireLoggedInUser();
  if (!user) {
    return { result: null, error: "Sesi berakhir, silakan login ulang." };
  }

  const { teamId, channelId } = getConfiguredTeamAndChannel();
  if (!teamId || !channelId) {
    return {
      result: null,
      error: "MS_TEAM_ID/MS_CHANNEL_ID belum diisi di environment variables.",
    };
  }

  try {
    const result = await fetchRawMessages(teamId, channelId);
    revalidatePath("/dashboard");
    return { result, error: null };
  } catch (error) {
    return {
      result: null,
      error: error instanceof Error ? error.message : "Gagal menarik pesan, coba lagi.",
    };
  }
}

export type ClassifyState = {
  result: ClassifyPendingResult | null;
  error: string | null;
};

// Langkah 2 — tombol "Proses dengan AI". Memanggil LLM untuk pesan mentah
// yang masih menunggu (dibatasi MAX_AI_CLASSIFICATIONS_PER_SYNC per klik).
export async function classifyPendingAction(
  _prevState: ClassifyState,
  _formData: FormData,
): Promise<ClassifyState> {
  const user = await requireLoggedInUser();
  if (!user) {
    return { result: null, error: "Sesi berakhir, silakan login ulang." };
  }

  const { channelId } = getConfiguredTeamAndChannel();
  if (!channelId) {
    return {
      result: null,
      error: "MS_CHANNEL_ID belum diisi di environment variables.",
    };
  }

  try {
    const result = await classifyPendingMessages(channelId);
    revalidatePath("/dashboard");
    return { result, error: null };
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError) {
      return {
        result: null,
        error:
          "LLM_API_KEY tidak valid. Cek ulang nilainya di .env.local (dan restart dev server setelah mengubahnya).",
      };
    }
    if (error instanceof OpenAI.APIError) {
      return {
        result: null,
        error: `LLM endpoint bermasalah (${error.status}): ${error.message}`,
      };
    }
    return {
      result: null,
      error: error instanceof Error ? error.message : "Klasifikasi gagal, coba lagi.",
    };
  }
}
