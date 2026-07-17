"use client";

import { useActionState } from "react";
import {
  classifyPendingAction,
  fetchMessagesAction,
  type ClassifyState,
  type FetchState,
} from "@/app/dashboard/sync-actions";

const fetchInitialState: FetchState = { result: null, error: null };
const classifyInitialState: ClassifyState = { result: null, error: null };

type TeamsSyncPanelProps = {
  pendingCount: number;
};

export default function TeamsSyncPanel({ pendingCount }: TeamsSyncPanelProps) {
  const [fetchState, fetchAction, fetchPending] = useActionState(
    fetchMessagesAction,
    fetchInitialState,
  );
  const [classifyState, classifyFormAction, classifyPending] = useActionState(
    classifyPendingAction,
    classifyInitialState,
  );

  const latestPendingCount = classifyState.result?.pendingRemaining ?? pendingCount;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="rounded-lg border border-black/10 bg-white p-5">
        <p className="mb-1 text-sm font-medium text-gray-900">1. Tarik dari Teams</p>
        <p className="mb-3 text-xs text-gray-500">
          Ambil pesan baru dari Microsoft Teams dan simpan apa adanya. Tidak
          memanggil AI, jadi bebas biaya dan aman diklik kapan saja.
        </p>
        <form action={fetchAction}>
          <button
            type="submit"
            disabled={fetchPending}
            className="rounded-md bg-[var(--brand-primary)] px-3 py-1.5 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)] disabled:opacity-60"
          >
            {fetchPending ? "Menarik pesan..." : "Tarik dari Teams"}
          </button>
        </form>
        {fetchState.error && <p className="mt-2 text-xs text-red-600">{fetchState.error}</p>}
        {fetchState.result && (
          <p className="mt-2 text-xs text-gray-500">
            {fetchState.result.fetched} pesan diperiksa, {fetchState.result.newRaw} pesan baru
            disimpan.
          </p>
        )}
      </div>

      <div className="rounded-lg border border-black/10 bg-white p-5">
        <p className="mb-1 text-sm font-medium text-gray-900">2. Proses dengan AI</p>
        <p className="mb-3 text-xs text-gray-500">
          Klasifikasikan pesan mentah yang masih menunggu jadi laporan bug —
          ini yang memanggil LLM (dibatasi per klik).
        </p>
        <form action={classifyFormAction}>
          <button
            type="submit"
            disabled={classifyPending}
            className="rounded-md bg-[var(--brand-primary)] px-3 py-1.5 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)] disabled:opacity-60"
          >
            {classifyPending ? "Memproses..." : "Proses dengan AI"}
          </button>
        </form>
        {classifyState.error && (
          <p className="mt-2 text-xs text-red-600">{classifyState.error}</p>
        )}
        {classifyState.result && (
          <p className="mt-2 text-xs text-gray-500">
            {classifyState.result.classified} pesan diklasifikasi,{" "}
            {classifyState.result.created} laporan baru, {classifyState.result.responsesRecorded}{" "}
            respons tercatat.
          </p>
        )}
        <p className="mt-2 text-xs font-medium text-[var(--brand-primary)]">
          {latestPendingCount > 0
            ? `${latestPendingCount} pesan masih menunggu diklasifikasi.`
            : "Semua pesan sudah diproses."}
        </p>
      </div>
    </div>
  );
}
