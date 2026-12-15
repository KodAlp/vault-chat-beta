import type { MindMapGenerationEvent, MindMapGenerationRequest } from './types';
import { createGenerationStore, type GenerationStatus } from './generation-store.svelte';

export type MindMapGenerationStatus = GenerationStatus<MindMapGenerationEvent>;

const store = createGenerationStore<MindMapGenerationRequest, MindMapGenerationEvent>('/api/generate/mindmap');

export const mindmapGeneration = store.state;
export const startMindMapGeneration = store.start;
export const dismissMindMapGeneration = store.dismiss;
export const cancelMindMapGeneration = store.cancel;
