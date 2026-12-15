import type { DistributiveOmit } from './distributive-omit';
import { runGenerationStream } from './generation-stream';
import { readResponseError, localizeError } from './server-error';

/** What every generation endpoint streams; the five event unions differ only in their `done` fields. */
type GenerationEvent =
	| { type: 'progress'; stage: string; elapsedMs?: number }
	| { type: 'done' }
	| { type: 'error'; message: string; narrowScope?: boolean; code?: string; params?: Record<string, string | number> };

type Entry = { id: string; vaultId?: string };

/** One toast entry. The `done` variant carries the endpoint's own `done` fields (quizId, deckId, ...). */
export type GenerationStatus<E extends GenerationEvent> =
	| (Entry & { phase: 'generating'; stage: string; elapsedMs?: number })
	| (Entry & { phase: 'done' } & Omit<Extract<E, { type: 'done' }>, 'type'>)
	| (Entry & { phase: 'error'; message: string; narrowScope?: boolean; embeddingMismatch?: boolean });

/**
 * The store behind each of the five generation types (quiz, cards, report,
 * mind map, slides).
 *
 * Module-level $state, not component-local — generation must survive the
 * dialog that started it being closed (and the user navigating elsewhere)
 * rather than blocking the screen for the 20s-2min a real generation takes.
 *
 * An array of entries, not a single `status` slot: with a single slot a
 * second generation starting before the first one's "done" toast was
 * dismissed silently overwrote it, erasing the only pointer to that first
 * result from the UI. Each entry carries its own client-generated `id`; an
 * idle generation simply isn't in the array.
 *
 * `state` is a const object on purpose: Svelte 5 forbids exporting a `let`
 * $state binding that gets reassigned. Consumers read `state.items`.
 */
export function createGenerationStore<B extends { vault?: string }, E extends GenerationEvent>(url: string) {
	type Status = GenerationStatus<E>;
	const state = $state<{ items: Status[] }>({ items: [] });

	/** One AbortController per in-flight generation, keyed by its entry's id. */
	const controllers = new Map<string, AbortController>();

	async function start(body: B): Promise<void> {
		const id = crypto.randomUUID();

		// A stale error/done entry for this same vault must not stick around
		// once a new generation starts — retrying after a failure used to leave
		// the old error toast and the new "generating" toast stacked on top of
		// each other. An active 'generating' entry is left alone.
		state.items = state.items.filter((s) => s.phase === 'generating' || s.vaultId !== body.vault);

		function setStatus(status: DistributiveOmit<Status, 'id' | 'vaultId'>) {
			const next = { id, vaultId: body.vault, ...status } as Status;
			const idx = state.items.findIndex((s) => s.id === id);
			if (idx === -1) state.items.push(next);
			else state.items[idx] = next;
		}

		setStatus({ phase: 'generating', stage: 'retrieving' });

		const controller = new AbortController();
		controllers.set(id, controller);

		const result = await runGenerationStream<GenerationEvent>(url, body, controller, (event) => {
			if (event.type === 'progress') {
				setStatus({ phase: 'generating', stage: event.stage, elapsedMs: event.elapsedMs });
			} else if (event.type === 'done') {
				const { type: _type, ...done } = event;
				setStatus({ phase: 'done', ...done } as DistributiveOmit<Status, 'id' | 'vaultId'>);
			} else if (event.type === 'error') {
				setStatus({ phase: 'error', message: localizeError(event), narrowScope: event.narrowScope, embeddingMismatch: event.code === 'EMBEDDING_MISMATCH' });
			}
		});

		controllers.delete(id);

		if (result.kind === 'bad-response') {
			setStatus({ phase: 'error', message: await readResponseError(result.response) });
		} else if (result.kind === 'fetch-error') {
			setStatus({
				phase: 'error',
				message: localizeError({ message: result.err instanceof Error ? result.err.message : undefined })
			});
		} else if (result.kind === 'stalled') {
			setStatus({ phase: 'error', message: localizeError({ code: 'GEN_STALLED' }) });
		} else if (result.kind === 'incomplete') {
			setStatus({ phase: 'error', message: localizeError({ code: 'GEN_STREAM_ENDED' }) });
		}
		// 'cancelled': cancel() already removed the entry — a user-initiated
		// cancel must never surface as an error. 'ok': the stream's own terminal
		// 'done'/'error' event already set the final status above.
	}

	function dismiss(id: string): void {
		const idx = state.items.findIndex((s) => s.id === id);
		if (idx !== -1) state.items.splice(idx, 1);
	}

	/** Aborts the fetch/stream and removes the toast immediately, rather than
	 * waiting for the stream loop to unwind and report back. */
	function cancel(id: string): void {
		controllers.get(id)?.abort();
		controllers.delete(id);
		dismiss(id);
	}

	return { state, start, dismiss, cancel };
}
