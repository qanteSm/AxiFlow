// axiflow main entry point
// re-exports everything public

export { AxiFlow } from './core/AxiFlow';
export { HardwareAnalyzer, hardwareAnalyzer } from './hardware/HardwareAnalyzer';
export { ModelCache } from './cache/ModelCache';
export { ModelLoader, KNOWN_MODELS } from './loader/ModelLoader';
export { SmartRouter } from './router/SmartRouter';
export { TaskAnalyzer } from './router/TaskAnalyzer';
export { CloudProxy } from './inference/CloudProxy';
export { createLocalEngine, WebLLMEngine } from './inference/LocalEngine';

// re-export all types
export type {
    AxiFlowConfig,
    GenerateOptions,
    GenerateResult,
    ChatMessage,
    StreamChunk,
    ProgressEvent,
    RoutingDecision,
    RoutingStrategy,
    CloudProvider,
    HardwareProfile,
    GPUTier,
    CachedModel,
    Quantization,
    LocalRuntime,
    HybridAnalytics,
} from './types';

export { AxiFlowError, ErrorCodes } from './types';
