import type { ReportGenerationEvent, ReportGenerationRequest } from './types';
import { createGenerationStore, type GenerationStatus } from './generation-store.svelte';

export type ReportGenerationStatus = GenerationStatus<ReportGenerationEvent>;

const store = createGenerationStore<ReportGenerationRequest, ReportGenerationEvent>('/api/generate/report');

export const reportGeneration = store.state;
export const startReportGeneration = store.start;
export const dismissReportGeneration = store.dismiss;
export const cancelReportGeneration = store.cancel;
