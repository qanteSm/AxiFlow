// local inference engine
// wraps webllm or transformers.js for running models in browser

import type {
    StreamChunk,
    GenerateOptions,
    ProgressEvent,
    LocalRuntime
} from '../types';

// abstract interface so we can swap implementations
export interface LocalInferenceEngine {
    load(modelId: string, onProgress?: (e: ProgressEvent) => void): Promise<void>;
    generate(prompt: string, options?: GenerateOptions): Promise<string>;
    generateStream(prompt: string, options?: GenerateOptions): AsyncGenerator<StreamChunk>;
    isLoaded(): boolean;
    unload(): Promise<void>;
}

// webllm implementation
export class WebLLMEngine implements LocalInferenceEngine {
    private engine: any = null; // webllm CreateMLCEngine return type
    private _modelId: string = '';
    private loaded: boolean = false;

    async load(
        modelId: string,
        onProgress?: (e: ProgressEvent) => void
    ): Promise<void> {
        // webllm would be dynamically imported at runtime
        // for now we use mock engine as webllm isnt in deps

        onProgress?.({
            phase: 'initializing',
            progress: 0,
            message: 'loading local model...',
        });

        // todo: when webllm is added as optional dep, dynamically import it here
        // const { CreateMLCEngine } = await import('@anthropic-ai/sdk');

        // for now use mock engine
        console.info('local engine: using mock (webllm not installed)');
        this._modelId = modelId;
        this.loaded = true;

        onProgress?.({
            phase: 'ready',
            progress: 100,
            message: 'mock engine ready',
        });
    }

    async generate(prompt: string, options?: GenerateOptions): Promise<string> {
        if (!this.loaded) {
            throw new Error('model not loaded');
        }

        // if we have real webllm engine
        if (this.engine?.chat?.completions) {
            const response = await this.engine.chat.completions.create({
                messages: [
                    { role: 'system', content: options?.systemPrompt || 'you are a helpful assistant' },
                    { role: 'user', content: prompt },
                ],
                max_tokens: options?.maxTokens || 512,
                temperature: options?.temperature || 0.7,
            });

            return response.choices[0]?.message?.content || '';
        }

        // mock response for dev
        await this.simulateDelay(500);
        return `[local mock response for: "${prompt.slice(0, 50)}..."]`;
    }

    async *generateStream(
        prompt: string,
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        if (!this.loaded) {
            throw new Error('model not loaded');
        }

        // real webllm streaming
        if (this.engine?.chat?.completions) {
            const stream = await this.engine.chat.completions.create({
                messages: [
                    { role: 'system', content: options?.systemPrompt || 'you are a helpful assistant' },
                    { role: 'user', content: prompt },
                ],
                max_tokens: options?.maxTokens || 512,
                temperature: options?.temperature || 0.7,
                stream: true,
            });

            for await (const chunk of stream) {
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
        const mockResponse = `this is a mock local response for your query about "${prompt.slice(0, 30)}". in production this would be real inference.`;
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

    async unload(): Promise<void> {
        if (this.engine?.unload) {
            await this.engine.unload();
        }
        this.engine = null;
        this.loaded = false;
        this._modelId = '';
    }

    getModelId(): string {
        return this._modelId;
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
            console.warn('transformers runtime not yet implemented, using webllm');
            return new WebLLMEngine();
        default:
            return new WebLLMEngine();
    }
}
