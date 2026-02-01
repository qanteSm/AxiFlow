// local inference engine with webllm
// runs llm models directly in browser using webgpu

import type {
    StreamChunk,
    GenerateOptions,
    ProgressEvent,
    LocalRuntime
} from '../types';

// internal type for webllm engine instance
interface MLCEngineInstance {
    chat: {
        completions: {
            create: (options: any) => Promise<any>;
        };
    };
    unload: () => Promise<void>;
}

// abstract interface so we can swap implementations
export interface LocalInferenceEngine {
    load(modelId: string, onProgress?: (e: ProgressEvent) => void): Promise<void>;
    generate(prompt: string, options?: GenerateOptions): Promise<string>;
    generateStream(prompt: string, options?: GenerateOptions): AsyncGenerator<StreamChunk>;
    isLoaded(): boolean;
    unload(): Promise<void>;
    getModelId(): string;
}

// model mapping for webllm - maps friendly names to webllm model ids
const MODEL_MAP: Record<string, string> = {
    'phi-3-mini': 'Phi-3-mini-4k-instruct-q4f16_1-MLC',
    'phi-3.5-mini': 'Phi-3.5-mini-instruct-q4f16_1-MLC',
    'llama-3.2-1b': 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    'llama-3.2-3b': 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
    'gemma-2b': 'gemma-2b-it-q4f16_1-MLC',
    'qwen-1.5b': 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    'qwen-3b': 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    'smollm-1.7b': 'SmolLM2-1.7B-Instruct-q4f16_1-MLC',
};

// webllm implementation - real local inference
export class WebLLMEngine implements LocalInferenceEngine {
    private engine: MLCEngineInstance | null = null;
    private _modelId: string = '';
    private loaded: boolean = false;
    private useMock: boolean = false;

    async load(
        modelId: string,
        onProgress?: (e: ProgressEvent) => void
    ): Promise<void> {
        onProgress?.({
            phase: 'initializing',
            progress: 0,
            message: 'initializing webllm...',
        });

        // resolve model name to webllm id
        const webllmModelId = MODEL_MAP[modelId] || modelId;

        try {
            // dynamically import webllm - keeps bundle small for those who dont use it
            const webllm = await import('@mlc-ai/web-llm');

            onProgress?.({
                phase: 'downloading',
                progress: 5,
                message: `loading ${webllmModelId}...`,
            });

            // create the engine with progress callback
            this.engine = await webllm.CreateMLCEngine(webllmModelId, {
                initProgressCallback: (progress: { progress: number; text: string }) => {
                    const pct = Math.round(progress.progress * 100);
                    onProgress?.({
                        phase: pct < 100 ? 'downloading' : 'loading',
                        progress: pct,
                        message: progress.text,
                    });
                },
            }) as unknown as MLCEngineInstance;

            this._modelId = webllmModelId;
            this.loaded = true;
            this.useMock = false;

            onProgress?.({
                phase: 'ready',
                progress: 100,
                message: 'model ready',
            });

            console.info(`[axiflow] loaded ${webllmModelId} via webllm`);
        } catch (err) {
            console.warn('[axiflow] webllm load failed, using mock:', err);

            // fallback to mock for development/testing
            this._modelId = modelId;
            this.loaded = true;
            this.useMock = true;

            onProgress?.({
                phase: 'ready',
                progress: 100,
                message: 'using mock engine (webllm failed)',
            });
        }
    }

    async generate(prompt: string, options?: GenerateOptions): Promise<string> {
        if (!this.loaded) {
            throw new Error('model not loaded');
        }

        // real webllm inference
        if (!this.useMock && this.engine?.chat?.completions) {
            const response = await this.engine.chat.completions.create({
                messages: [
                    { role: 'system', content: options?.systemPrompt || 'you are a helpful assistant' },
                    { role: 'user', content: prompt },
                ],
                max_tokens: options?.maxTokens || 512,
                temperature: options?.temperature ?? 0.7,
                stream: false,
            });

            return response.choices[0]?.message?.content || '';
        }

        // mock response for dev
        await this.simulateDelay(800);
        return `[mock local response] ${prompt.slice(0, 100)}...`;
    }

    async *generateStream(
        prompt: string,
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        if (!this.loaded) {
            throw new Error('model not loaded');
        }

        // real webllm streaming
        if (!this.useMock && this.engine?.chat?.completions) {
            const stream = await this.engine.chat.completions.create({
                messages: [
                    { role: 'system', content: options?.systemPrompt || 'you are a helpful assistant' },
                    { role: 'user', content: prompt },
                ],
                max_tokens: options?.maxTokens || 512,
                temperature: options?.temperature ?? 0.7,
                stream: true,
            });

            for await (const chunk of stream as AsyncIterable<any>) {
                const text = chunk.choices[0]?.delta?.content || '';
                if (text) {
                    yield {
                        text,
                        done: false,
                        source: 'local',
                    };
                }
            }

            yield { text: '', done: true, source: 'local' };
            return;
        }

        // mock streaming for dev
        const mockResponse = `this is a mock local response for: "${prompt.slice(0, 50)}". in production this runs on webgpu.`;
        const words = mockResponse.split(' ');

        for (const word of words) {
            await this.simulateDelay(50);
            yield {
                text: word + ' ',
                done: false,
                source: 'local',
            };
        }

        yield { text: '', done: true, source: 'local' };
    }

    isLoaded(): boolean {
        return this.loaded;
    }

    getModelId(): string {
        return this._modelId;
    }

    async unload(): Promise<void> {
        if (this.engine && !this.useMock) {
            try {
                await this.engine.unload();
            } catch {
                // ignore unload errors
            }
        }
        this.engine = null;
        this.loaded = false;
        this._modelId = '';
    }

    private simulateDelay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// factory to create the right engine
export function createLocalEngine(runtime: LocalRuntime): LocalInferenceEngine {
    switch (runtime) {
        case 'webllm':
            return new WebLLMEngine();
        case 'transformers':
            // todo: implement transformers.js engine
            console.warn('[axiflow] transformers runtime not implemented, using webllm');
            return new WebLLMEngine();
        default:
            return new WebLLMEngine();
    }
}

// available models for local inference
export const AVAILABLE_LOCAL_MODELS = Object.keys(MODEL_MAP);
