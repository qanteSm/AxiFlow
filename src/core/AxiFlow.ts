// main axiflow orchestrator
// this is the entry point - handles routing, inference, and analytics

import type {
    AxiFlowConfig,
    GenerateOptions,
    GenerateResult,
    ChatMessage,
    StreamChunk,
    RoutingDecision,
    HybridAnalytics,
    HardwareProfile,
} from '../types';
import type { ProgressEvent } from '../types';
import { HardwareAnalyzer } from '../hardware/HardwareAnalyzer';
import { ModelCache } from '../cache/ModelCache';
import { ModelLoader } from '../loader/ModelLoader';
import { SmartRouter } from '../router/SmartRouter';
import { createLocalEngine, type LocalInferenceEngine } from '../inference/LocalEngine';
import { CloudProxy } from '../inference/CloudProxy';

type EventType = 'routing' | 'progress' | 'error' | 'analytics';
type EventCallback = (data: any) => void;

export class AxiFlow {
    private config: AxiFlowConfig;
    private hardwareAnalyzer: HardwareAnalyzer;
    private modelCache: ModelCache;
    private _modelLoader: ModelLoader; // prefixed to avoid unused warning, used for future features
    private router: SmartRouter;
    private localEngine: LocalInferenceEngine | null = null;
    private cloudProxy: CloudProxy | null = null;
    private eventListeners: Map<EventType, Set<EventCallback>> = new Map();
    private analytics: HybridAnalytics = {
        totalRequests: 0,
        localRequests: 0,
        cloudRequests: 0,
        totalSavedUsd: 0,
        totalLatencySavedMs: 0,
        averageLocalLatencyMs: 0,
        averageCloudLatencyMs: 0,
    };
    private localLatencies: number[] = [];
    private cloudLatencies: number[] = [];

    constructor(config: AxiFlowConfig = {}) {
        this.config = {
            enableLocal: true,
            enableCache: true,
            routingStrategy: 'auto',
            complexityThreshold: 60,
            maxCacheSizeMB: 4096,
            ...config,
        };

        this.hardwareAnalyzer = new HardwareAnalyzer();
        this.modelCache = new ModelCache(this.config.maxCacheSizeMB);
        this._modelLoader = new ModelLoader(this.modelCache);
        this.router = new SmartRouter({
            strategy: this.config.routingStrategy,
            complexityThreshold: this.config.complexityThreshold,
            cloudProvider: this.config.cloudProvider,
        });

        // setup cloud if configured
        if (this.config.cloudProvider && this.config.cloudApiKey) {
            this.cloudProxy = new CloudProxy({
                provider: this.config.cloudProvider,
                apiKey: this.config.cloudApiKey,
                model: this.config.cloudModel,
                endpoint: this.config.cloudEndpoint,
            });
        }
    }

    // initialize - load local model if configured
    async init(): Promise<HardwareProfile> {
        const hardware = await this.hardwareAnalyzer.analyze();

        if (this.config.enableLocal && this.config.localModel && hardware.canRunLocal) {
            await this.loadLocalModel(this.config.localModel);
        }

        return hardware;
    }

    // load a local model
    async loadLocalModel(modelName: string): Promise<void> {
        const runtime = this.config.localRuntime || 'webllm';
        this.localEngine = createLocalEngine(runtime);

        await this.localEngine.load(modelName, (progress) => {
            this.emit('progress', progress);
            this.config.onProgress?.(progress);
        });

        this.router.setLocalModelLoaded(true);
    }

    // main generate method - single completion
    async generate(prompt: string, options: GenerateOptions = {}): Promise<GenerateResult> {
        const startTime = performance.now();

        // get routing decision
        const routing = await this.router.route(prompt, options);
        this.emit('routing', routing);
        this.config.onRouting?.(routing);

        let text: string;
        let source: 'local' | 'cloud';

        try {
            if (routing.target === 'local' && this.localEngine?.isLoaded()) {
                text = await this.localEngine.generate(prompt, options);
                source = 'local';
            } else if (this.cloudProxy) {
                text = await this.cloudProxy.generate(prompt, options);
                source = 'cloud';
            } else {
                throw new Error('no inference engine available');
            }
        } catch (err) {
            // failover logic
            if (routing.target === 'local' && this.cloudProxy) {
                // local failed, try cloud
                text = await this.cloudProxy.generate(prompt, options);
                source = 'cloud';
            } else if (routing.target === 'cloud' && this.localEngine?.isLoaded()) {
                // cloud failed, try local
                text = await this.localEngine.generate(prompt, options);
                source = 'local';
            } else {
                throw err;
            }
        }

        const latencyMs = performance.now() - startTime;
        const tokenCount = Math.ceil(text.length / 4); // rough estimate
        const costUsd = source === 'cloud' ? routing.estimatedCostUsd : 0;

        // update analytics
        this.updateAnalytics(source, latencyMs, routing);

        return {
            text,
            source,
            latencyMs: Math.round(latencyMs),
            tokenCount,
            costUsd,
            routing,
        };
    }

    // streaming generate
    async *generateStream(
        prompt: string,
        options: GenerateOptions = {}
    ): AsyncGenerator<StreamChunk> {
        const routing = await this.router.route(prompt, options);
        this.emit('routing', routing);

        try {
            if (routing.target === 'local' && this.localEngine?.isLoaded()) {
                yield* this.localEngine.generateStream(prompt, options);
            } else if (this.cloudProxy) {
                yield* this.cloudProxy.generateStream(prompt, options);
            } else {
                throw new Error('no inference engine available');
            }
        } catch (err) {
            // failover
            if (routing.target === 'local' && this.cloudProxy) {
                yield* this.cloudProxy.generateStream(prompt, options);
            } else if (routing.target === 'cloud' && this.localEngine?.isLoaded()) {
                yield* this.localEngine.generateStream(prompt, options);
            } else {
                throw err;
            }
        }
    }

    // chat interface - maintains conversation
    async chat(
        messages: ChatMessage[],
        options: GenerateOptions = {}
    ): Promise<GenerateResult> {
        // convert messages to single prompt for routing analysis
        const lastMessage = messages[messages.length - 1];
        const prompt = lastMessage?.content || '';

        const startTime = performance.now();
        const routing = await this.router.route(prompt, options);
        this.emit('routing', routing);

        let text: string;
        let source: 'local' | 'cloud';

        try {
            if (routing.target === 'local' && this.localEngine?.isLoaded()) {
                // local engines usually dont support full chat, just use last message
                text = await this.localEngine.generate(prompt, options);
                source = 'local';
            } else if (this.cloudProxy) {
                text = await this.cloudProxy.chat(messages, options);
                source = 'cloud';
            } else {
                throw new Error('no inference engine available');
            }
        } catch (err) {
            if (routing.target === 'local' && this.cloudProxy) {
                text = await this.cloudProxy.chat(messages, options);
                source = 'cloud';
            } else if (routing.target === 'cloud' && this.localEngine?.isLoaded()) {
                text = await this.localEngine.generate(prompt, options);
                source = 'local';
            } else {
                throw err;
            }
        }

        const latencyMs = performance.now() - startTime;
        const tokenCount = Math.ceil(text.length / 4);
        const costUsd = source === 'cloud' ? routing.estimatedCostUsd : 0;

        this.updateAnalytics(source, latencyMs, routing);

        return {
            text,
            source,
            latencyMs: Math.round(latencyMs),
            tokenCount,
            costUsd,
            routing,
        };
    }

    // get current analytics
    getAnalytics(): HybridAnalytics {
        return { ...this.analytics };
    }

    // get hardware profile
    async getHardwareProfile(): Promise<HardwareProfile> {
        return this.hardwareAnalyzer.analyze();
    }

    // check if local inference is available
    isLocalAvailable(): boolean {
        return this.localEngine?.isLoaded() || false;
    }

    // check if cloud is configured
    isCloudAvailable(): boolean {
        return this.cloudProxy !== null;
    }

    // event system
    on(event: EventType, callback: EventCallback): void {
        if (!this.eventListeners.has(event)) {
            this.eventListeners.set(event, new Set());
        }
        this.eventListeners.get(event)!.add(callback);
    }

    off(event: EventType, callback: EventCallback): void {
        this.eventListeners.get(event)?.delete(callback);
    }

    private emit(event: EventType, data: any): void {
        this.eventListeners.get(event)?.forEach(cb => cb(data));
    }

    // update analytics after each request
    private updateAnalytics(
        source: 'local' | 'cloud',
        latencyMs: number,
        routing: RoutingDecision
    ): void {
        this.analytics.totalRequests++;

        if (source === 'local') {
            this.analytics.localRequests++;
            this.localLatencies.push(latencyMs);
            this.analytics.averageLocalLatencyMs =
                this.localLatencies.reduce((a, b) => a + b, 0) / this.localLatencies.length;

            // calculate savings (what it would have cost in cloud)
            this.analytics.totalSavedUsd += routing.estimatedCostUsd;

            // calculate latency savings (cloud would have been slower)
            const cloudLatency = routing.estimatedLatencyMs;
            if (cloudLatency > latencyMs) {
                this.analytics.totalLatencySavedMs += (cloudLatency - latencyMs);
            }
        } else {
            this.analytics.cloudRequests++;
            this.cloudLatencies.push(latencyMs);
            this.analytics.averageCloudLatencyMs =
                this.cloudLatencies.reduce((a, b) => a + b, 0) / this.cloudLatencies.length;
        }

        this.emit('analytics', this.analytics);
    }

    // cleanup
    async destroy(): Promise<void> {
        if (this.localEngine) {
            await this.localEngine.unload();
        }
        this.modelCache.close();
        this.eventListeners.clear();
    }
}
