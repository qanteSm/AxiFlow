// smart router - decides whether to run locally or in cloud
// takes into account hardware, task complexity, user preferences

import type {
    RoutingDecision,
    RoutingStrategy,
    HardwareProfile,
    GenerateOptions,
    CloudProvider
} from '../types';
import { TaskAnalyzer, type TaskAnalysis } from './TaskAnalyzer';
import { HardwareAnalyzer } from '../hardware/HardwareAnalyzer';

interface RouterConfig {
    strategy: RoutingStrategy;
    complexityThreshold: number;
    cloudProvider?: CloudProvider;
    localModelLoaded: boolean;
}

// rough cost estimates per 1k tokens (in usd)
const CLOUD_COSTS: Record<CloudProvider, { input: number; output: number }> = {
    openai: { input: 0.0015, output: 0.002 },
    anthropic: { input: 0.003, output: 0.015 },
    google: { input: 0.000125, output: 0.000375 }, // gemini flash pricing
    ollama: { input: 0, output: 0 }, // self hosted
    custom: { input: 0.001, output: 0.001 },
};

// rough latency estimates in ms
const LATENCY_ESTIMATES = {
    local: { min: 100, perToken: 20 },
    cloud: { min: 500, perToken: 5 },
};

export class SmartRouter {
    private taskAnalyzer: TaskAnalyzer;
    private hardwareAnalyzer: HardwareAnalyzer;
    private config: RouterConfig;

    constructor(config: Partial<RouterConfig> = {}) {
        this.taskAnalyzer = new TaskAnalyzer();
        this.hardwareAnalyzer = new HardwareAnalyzer();
        this.config = {
            strategy: config.strategy || 'auto',
            complexityThreshold: config.complexityThreshold || 60,
            cloudProvider: config.cloudProvider || 'openai',
            localModelLoaded: config.localModelLoaded || false,
        };
    }

    // main routing decision
    async route(
        prompt: string,
        options: GenerateOptions = {}
    ): Promise<RoutingDecision> {
        // forced routing overrides everything
        if (options.forceLocal) {
            return this.makeDecision('local', 'forced by options', prompt);
        }
        if (options.forceCloud) {
            return this.makeDecision('cloud', 'forced by options', prompt);
        }

        // analyze the task
        const analysis = this.taskAnalyzer.analyze(prompt);

        // check hardware capabilities
        const hardware = await this.hardwareAnalyzer.analyze();

        // apply strategy
        switch (this.config.strategy) {
            case 'local-first':
                return this.localFirstStrategy(analysis, hardware, prompt);
            case 'cloud-first':
                return this.cloudFirstStrategy(analysis, prompt);
            case 'cost-optimized':
                return this.costOptimizedStrategy(analysis, hardware, prompt);
            case 'auto':
            default:
                return this.autoStrategy(analysis, hardware, options, prompt);
        }
    }

    // try local first, fallback to cloud
    private async localFirstStrategy(
        analysis: TaskAnalysis,
        hardware: HardwareProfile,
        prompt: string
    ): Promise<RoutingDecision> {
        // can we even run locally?
        if (!hardware.canRunLocal) {
            return this.makeDecision('cloud', 'device cant run local inference', prompt);
        }

        if (!this.config.localModelLoaded) {
            return this.makeDecision('cloud', 'no local model loaded', prompt);
        }

        // check if task is too complex for local
        if (analysis.complexity > 85) {
            return this.makeDecision('cloud', 'task too complex for local model', prompt);
        }

        return this.makeDecision('local', 'local-first strategy', prompt);
    }

    // use cloud for everything, only fallback to local if cloud fails
    private cloudFirstStrategy(
        analysis: TaskAnalysis,
        prompt: string
    ): RoutingDecision {
        // for very simple tasks, local might be faster
        if (analysis.complexity < 20 && this.config.localModelLoaded) {
            return this.makeDecision('local', 'task simple enough for local', prompt);
        }

        return this.makeDecision('cloud', 'cloud-first strategy', prompt);
    }

    // minimize costs
    private async costOptimizedStrategy(
        analysis: TaskAnalysis,
        hardware: HardwareProfile,
        prompt: string
    ): Promise<RoutingDecision> {
        // local is always cheaper (free)
        if (hardware.canRunLocal && this.config.localModelLoaded) {
            // but not if its gonna take forever
            if (analysis.complexity <= 70) {
                return this.makeDecision('local', 'cost optimized - local is free', prompt);
            }
        }

        return this.makeDecision('cloud', 'task requires cloud for reasonable speed', prompt);
    }

    // smart auto routing
    private async autoStrategy(
        analysis: TaskAnalysis,
        hardware: HardwareProfile,
        options: GenerateOptions,
        prompt: string
    ): Promise<RoutingDecision> {
        // check explicit complexity hint from options
        if (options.complexity) {
            const complexityMap = { low: 20, medium: 50, high: 80 };
            if (options.complexity !== 'auto') {
                const hintedComplexity = complexityMap[options.complexity];
                if (hintedComplexity <= this.config.complexityThreshold) {
                    if (hardware.canRunLocal && this.config.localModelLoaded) {
                        return this.makeDecision('local', `complexity hint: ${options.complexity}`, prompt);
                    }
                } else {
                    return this.makeDecision('cloud', `complexity hint: ${options.complexity}`, prompt);
                }
            }
        }

        // no local capability? cloud it is
        if (!hardware.canRunLocal || !this.config.localModelLoaded) {
            return this.makeDecision('cloud', 'local inference not available', prompt);
        }

        // use complexity threshold
        if (analysis.complexity > this.config.complexityThreshold) {
            return this.makeDecision('cloud', `complexity ${analysis.complexity} exceeds threshold`, prompt);
        }

        // gpu tier check - weak gpus struggle with bigger context
        if (hardware.gpuTier === 'low' && analysis.estimatedTokens > 200) {
            return this.makeDecision('cloud', 'low tier gpu with long prompt', prompt);
        }

        return this.makeDecision('local', 'within local capabilities', prompt);
    }

    // helper to create routing decision object
    private makeDecision(
        target: 'local' | 'cloud',
        reason: string,
        prompt: string
    ): RoutingDecision {
        const analysis = this.taskAnalyzer.analyze(prompt);
        const outputTokens = this.estimateOutputTokens(analysis);

        const latency = target === 'local'
            ? LATENCY_ESTIMATES.local.min + (outputTokens * LATENCY_ESTIMATES.local.perToken)
            : LATENCY_ESTIMATES.cloud.min + (outputTokens * LATENCY_ESTIMATES.cloud.perToken);

        const provider = this.config.cloudProvider || 'openai';
        const costs = CLOUD_COSTS[provider];
        const cost = target === 'cloud'
            ? ((analysis.estimatedTokens / 1000) * costs.input) + ((outputTokens / 1000) * costs.output)
            : 0;

        return {
            target,
            reason,
            provider: target === 'cloud' ? provider : undefined,
            estimatedLatencyMs: Math.round(latency),
            estimatedCostUsd: Math.round(cost * 10000) / 10000, // 4 decimal places
            complexityScore: analysis.complexity,
        };
    }

    // rough estimate of output tokens
    private estimateOutputTokens(analysis: TaskAnalysis): number {
        const baseOutputs: Record<string, number> = {
            'simple-qa': 50,
            'summarization': 100,
            'translation': analysis.estimatedTokens * 1.2, // similar length
            'chat': 80,
            'coding': 200,
            'creative': 300,
            'analysis': 250,
            'planning': 400,
            'unknown': 100,
        };

        return Math.round(baseOutputs[analysis.taskType] || 100);
    }

    // update config
    updateConfig(updates: Partial<RouterConfig>): void {
        Object.assign(this.config, updates);
    }

    // mark that local model is ready
    setLocalModelLoaded(loaded: boolean): void {
        this.config.localModelLoaded = loaded;
    }
}
