import type { CardGenerationEvent, CardGenerationRequest } from './types';
import { createGenerationStore, type GenerationStatus } from './generation-store.svelte';

export type CardGenerationStatus = GenerationStatus<CardGenerationEvent>;

const store = createGenerationStore<CardGenerationRequest, CardGenerationEvent>('/api/generate/cards');

export const cardGeneration = store.state;
export const startCardGeneration = store.start;
export const dismissCardGeneration = store.dismiss;
export const cancelCardGeneration = store.cancel;
