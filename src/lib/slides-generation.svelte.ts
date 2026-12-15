import type { SlidesGenerationEvent, SlidesGenerationRequest } from './types';
import { createGenerationStore, type GenerationStatus } from './generation-store.svelte';

export type SlidesGenerationStatus = GenerationStatus<SlidesGenerationEvent>;

const store = createGenerationStore<SlidesGenerationRequest, SlidesGenerationEvent>('/api/generate/slides');

export const slidesGeneration = store.state;
export const startSlidesGeneration = store.start;
export const dismissSlidesGeneration = store.dismiss;
export const cancelSlidesGeneration = store.cancel;
