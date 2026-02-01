// axiflow type definitions
// all the interfaces and types used across the library

export type CloudProvider = 'openai' | 'anthropic' | 'google' | 'ollama' | 'custom';
export type RoutingStrategy = 'local-first' | 'cloud-first' | 'cost-optimized' | 'privacy' | 'speed' | 'quality' | 'auto';
export type GPUTier = 'low' | 'medium' | 'high' | 'ultra';
export type Quantization = '4bit' | '8bit' | 'fp16' | 'fp32';
export type LocalRuntime = 'webllm' | 'transformers';

// main config when creating axiflow instance
export interface AxiFlowConfig {
    // local inference settings
    localModel?: string;
    localRuntime?: LocalRuntime;
    enableLocal?: boolean;

    // cloud settings
    cloudProvider?: CloudProvider;
    cloudApiKey?: string;
    cloudModel?: string;
    cloudEndpoint?: string; // for ollama or custom endpoints

    // routing behavior
    routingStrategy?: RoutingStrategy;
    complexityThreshold?: number; // 0-100, above this goes to cloud

    // cache settings
    maxCacheSizeMB?: number;
    enableCache?: boolean;

    // callbacks
    onRouting?: (decision: RoutingDecision) => void;
    onProgress?: (progress: ProgressEvent) => void;
    onError?: (error: Error) => void;
}

// options you can pass per generate() call
export interface GenerateOptions {
    complexity?: 'low' | 'medium' | 'high' | 'auto';
    forceLocal?: boolean;
    forceCloud?: boolean;
    maxTokens?: number;
    temperature?: number;
    stream?: boolean;
    systemPrompt?: string;
}

// chat message format
export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
    timestamp?: number;
}

// what the router decides
export interface RoutingDecision {
    target: 'local' | 'cloud';
    reason: string;
    provider?: CloudProvider;
    estimatedLatencyMs: number;
    estimatedCostUsd: number;
    complexityScore: number;
}

// hardware detection results
export interface HardwareProfile {
    webgpuSupported: boolean;
    gpuTier: GPUTier;
    gpuName: string;
    vramMB: number;
    cpuCores: number;
    systemMemoryGB: number;
    deviceScore: number; // 0-100 overall score
    canRunLocal: boolean;
}

// cached model info stored in indexeddb
export interface CachedModel {
    id: string;
    name: string;
    sizeBytes: number;
    shards: string[]; // blob urls or keys
    lastUsed: number; // timestamp
    quantization: Quantization;
    runtime: LocalRuntime;
}

// download/load progress
export interface ProgressEvent {
    phase: 'downloading' | 'loading' | 'initializing' | 'ready';
    progress: number; // 0-100
    message: string;
    bytesLoaded?: number;
    bytesTotal?: number;
}

// streaming chunk from inference
export interface StreamChunk {
    text: string;
    done: boolean;
    source: 'local' | 'cloud';
    tokenCount?: number;
}

// generate() return type
export interface GenerateResult {
    text: string;
    source: 'local' | 'cloud';
    latencyMs: number;
    tokenCount: number;
    costUsd: number;
    routing: RoutingDecision;
}

// analytics data for demo
export interface HybridAnalytics {
    totalRequests: number;
    localRequests: number;
    cloudRequests: number;
    totalSavedUsd: number;
    totalLatencySavedMs: number;
    averageLocalLatencyMs: number;
    averageCloudLatencyMs: number;
}

// error types
export class AxiFlowError extends Error {
    constructor(
        message: string,
        public code: string,
        public recoverable: boolean = false
    ) {
        super(message);
        this.name = 'AxiFlowError';
    }
}

// common error codes
export const ErrorCodes = {
    WEBGPU_NOT_SUPPORTED: 'WEBGPU_NOT_SUPPORTED',
    MODEL_NOT_FOUND: 'MODEL_NOT_FOUND',
    MODEL_LOAD_FAILED: 'MODEL_LOAD_FAILED',
    CLOUD_API_ERROR: 'CLOUD_API_ERROR',
    CLOUD_RATE_LIMITED: 'CLOUD_RATE_LIMITED',
    NETWORK_ERROR: 'NETWORK_ERROR',
    CACHE_FULL: 'CACHE_FULL',
    INVALID_CONFIG: 'INVALID_CONFIG',
} as const;
