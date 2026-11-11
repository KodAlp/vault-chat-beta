import { chatWithFallback } from './providers/registry';
import type { ChatMessage } from './providers/types';

/** The model calls every generator (quiz, cards, report, mind map, slides) makes the same way. */

const QUERY_EXTRACT_BUDGET_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 10_000;

/**
 * Hard ceiling on ONE generation, shared across the first attempt and every
 * retry — not a per-call limit, so the retries cannot multiply it.
 *
 * Ollama's own timeouts do not help here: idleMs only fires when tokens STOP
 * arriving, and a model that degenerates into repetition keeps emitting them.
 * A real run was observed spending 28 minutes inside a single call and
 * holding Ollama hostage the whole time — no other generation, and no chat,
 * could run. 12 minutes is deliberately generous (healthy runs land between
 * 90s and ~10 minutes); the point is that the run ends, not that it ends
 * quickly.
 */
export const GENERATION_BUDGET_MS = 12 * 60_000;

/**
 * retrieve() embeds the query text directly — an instructional sentence like
 * "... üzerine kısa bir test hazırla" measurably degrades the embedding match
 * versus a clean topical phrase. Strip the instruction framing via a quick
 * model call before retrieving.
 *
 * temperature:0 is load-bearing, not cosmetic: with the model's default
 * sampling the same user prompt extracts a different query on each call, and
 * so sometimes finds nothing and sometimes finds good matches.
 */
export function topicalQueryExtractor(taskType: string, systemPrompt: string) {
	return async (prompt: string, model: string, provider?: string): Promise<string> => {
		const messages: ChatMessage[] = [
			{ role: 'system', content: systemPrompt },
			{ role: 'user', content: prompt }
		];
		let text = '';
		// Bounded like the main call: this only has to produce a one-line search
		// query, so anything longer than a minute means it is not going to.
		const signal = AbortSignal.timeout(QUERY_EXTRACT_BUDGET_MS);
		for await (const event of chatWithFallback(
			taskType,
			{ model, messages, think: false, temperature: 0 },
			signal,
			provider
		)) {
			if (event.type === 'text') text += event.text;
		}
		return text.trim() || prompt;
	};
}

/**
 * Ollama's own firstTokenMs budget covers a cold model load + a large
 * JSON-schema-constrained decode (up to 300s, see providers.json) — long
 * enough that a silent "generating" spinner reads as hung even when the
 * request is healthy. `onTick` fires on a fixed wall-clock interval
 * (independent of whether any bytes have actually arrived yet) so the caller
 * can surface a live "still working" signal.
 */
export function modelCaller(taskType: string) {
	return async (
		model: string,
		systemPrompt: string,
		userPrompt: string,
		format: object,
		provider: string | undefined,
		signal: AbortSignal,
		onTick?: (elapsedMs: number) => void,
		maxOutputTokens?: number
	): Promise<string> => {
		const messages: ChatMessage[] = [
			{ role: 'system', content: systemPrompt },
			{ role: 'user', content: userPrompt }
		];
		let text = '';
		const startedAt = Date.now();
		const timer = onTick ? setInterval(() => onTick(Date.now() - startedAt), HEARTBEAT_INTERVAL_MS) : undefined;
		try {
			for await (const event of chatWithFallback(
				taskType,
				{ model, messages, think: false, format, temperature: 0.3, ...(maxOutputTokens !== undefined && { maxOutputTokens }) },
				signal,
				provider
			)) {
				if (event.type === 'text') text += event.text;
			}
		} finally {
			if (timer) clearInterval(timer);
		}
		return text;
	};
}
