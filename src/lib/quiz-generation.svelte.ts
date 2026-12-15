import type { QuizGenerationEvent, QuizGenerationRequest } from './types';
import { createGenerationStore, type GenerationStatus } from './generation-store.svelte';

export type QuizGenerationStatus = GenerationStatus<QuizGenerationEvent>;

const store = createGenerationStore<QuizGenerationRequest, QuizGenerationEvent>('/api/generate/quiz');

export const quizGeneration = store.state;
export const startQuizGeneration = store.start;
export const dismissQuizGeneration = store.dismiss;
export const cancelQuizGeneration = store.cancel;
