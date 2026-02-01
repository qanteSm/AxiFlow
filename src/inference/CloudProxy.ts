// cloud inference proxy
// handles openai, anthropic, ollama and custom endpoints

import type {
    StreamChunk,
    GenerateOptions,
    CloudProvider,
    ChatMessage
} from '../types';

interface CloudConfig {
    provider: CloudProvider;
    apiKey?: string;
    model?: string;
    endpoint?: string;
    maxRetries?: number;
}

// default models for each provider
const DEFAULT_MODELS: Record<CloudProvider, string> = {
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-haiku-20240307',
    google: 'gemini-1.5-flash',
    ollama: 'llama3.2',
    custom: 'default',
};

export class CloudProxy {
    private config: Required<Omit<CloudConfig, 'apiKey'>> & { apiKey?: string };

    constructor(config: CloudConfig) {
        this.config = {
            provider: config.provider,
            apiKey: config.apiKey,
            model: config.model || DEFAULT_MODELS[config.provider],
            endpoint: config.endpoint || this.getDefaultEndpoint(config.provider),
            maxRetries: config.maxRetries || 3,
        };
    }

    private getDefaultEndpoint(provider: CloudProvider): string {
        switch (provider) {
            case 'openai':
                return 'https://api.openai.com/v1';
            case 'anthropic':
                return 'https://api.anthropic.com/v1';
            case 'google':
                return 'https://generativelanguage.googleapis.com/v1beta';
            case 'ollama':
                return 'http://localhost:11434/api';
            case 'custom':
                return '';
        }
    }

    // single completion
    async generate(
        prompt: string,
        options?: GenerateOptions
    ): Promise<string> {
        const messages: ChatMessage[] = [];

        if (options?.systemPrompt) {
            messages.push({ role: 'system', content: options.systemPrompt });
        }
        messages.push({ role: 'user', content: prompt });

        return this.chat(messages, options);
    }

    async chat(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): Promise<string> {
        switch (this.config.provider) {
            case 'openai':
                return this.openaiChat(messages, options);
            case 'anthropic':
                return this.anthropicChat(messages, options);
            case 'google':
                return this.googleChat(messages, options);
            case 'ollama':
                return this.ollamaChat(messages, options);
            case 'custom':
                return this.customChat(messages, options);
        }
    }

    // streaming generation
    async *generateStream(
        prompt: string,
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        const messages: ChatMessage[] = [];

        if (options?.systemPrompt) {
            messages.push({ role: 'system', content: options.systemPrompt });
        }
        messages.push({ role: 'user', content: prompt });

        yield* this.chatStream(messages, options);
    }

    async *chatStream(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        switch (this.config.provider) {
            case 'openai':
                yield* this.openaiStream(messages, options);
                break;
            case 'anthropic':
                yield* this.anthropicStream(messages, options);
                break;
            case 'google':
                yield* this.googleStream(messages, options);
                break;
            case 'ollama':
                yield* this.ollamaStream(messages, options);
                break;
            case 'custom':
                yield* this.customStream(messages, options);
                break;
        }
    }

    // openai implementation
    private async openaiChat(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): Promise<string> {
        const response = await this.fetchWithRetry(`${this.config.endpoint}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.config.apiKey}`,
            },
            body: JSON.stringify({
                model: this.config.model,
                messages: messages.map(m => ({ role: m.role, content: m.content })),
                max_tokens: options?.maxTokens || 1024,
                temperature: options?.temperature || 0.7,
            }),
        });

        const data = await response.json();
        return data.choices?.[0]?.message?.content || '';
    }

    private async *openaiStream(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        const response = await this.fetchWithRetry(`${this.config.endpoint}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.config.apiKey}`,
            },
            body: JSON.stringify({
                model: this.config.model,
                messages: messages.map(m => ({ role: m.role, content: m.content })),
                max_tokens: options?.maxTokens || 1024,
                temperature: options?.temperature || 0.7,
                stream: true,
            }),
        });

        yield* this.parseSSEStream(response, 'openai');
    }

    // anthropic implementation
    private async anthropicChat(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): Promise<string> {
        // anthropic uses separate system param
        const systemMsg = messages.find(m => m.role === 'system');
        const chatMsgs = messages.filter(m => m.role !== 'system');

        const response = await this.fetchWithRetry(`${this.config.endpoint}/messages`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': this.config.apiKey || '',
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: this.config.model,
                system: systemMsg?.content,
                messages: chatMsgs.map(m => ({ role: m.role, content: m.content })),
                max_tokens: options?.maxTokens || 1024,
            }),
        });

        const data = await response.json();
        return data.content?.[0]?.text || '';
    }

    private async *anthropicStream(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        const systemMsg = messages.find(m => m.role === 'system');
        const chatMsgs = messages.filter(m => m.role !== 'system');

        const response = await this.fetchWithRetry(`${this.config.endpoint}/messages`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': this.config.apiKey || '',
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: this.config.model,
                system: systemMsg?.content,
                messages: chatMsgs.map(m => ({ role: m.role, content: m.content })),
                max_tokens: options?.maxTokens || 1024,
                stream: true,
            }),
        });

        yield* this.parseSSEStream(response, 'anthropic');
    }

    // google ai (gemini) implementation
    private async googleChat(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): Promise<string> {
        // convert messages to google format
        const systemMsg = messages.find(m => m.role === 'system');
        const chatMsgs = messages.filter(m => m.role !== 'system');

        const contents = chatMsgs.map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.content }],
        }));

        const url = `${this.config.endpoint}/models/${this.config.model}:generateContent?key=${this.config.apiKey}`;

        const response = await this.fetchWithRetry(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents,
                systemInstruction: systemMsg ? { parts: [{ text: systemMsg.content }] } : undefined,
                generationConfig: {
                    maxOutputTokens: options?.maxTokens || 1024,
                    temperature: options?.temperature || 0.7,
                },
            }),
        });

        const data = await response.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    private async *googleStream(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        const systemMsg = messages.find(m => m.role === 'system');
        const chatMsgs = messages.filter(m => m.role !== 'system');

        const contents = chatMsgs.map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.content }],
        }));

        const url = `${this.config.endpoint}/models/${this.config.model}:streamGenerateContent?key=${this.config.apiKey}&alt=sse`;

        const response = await this.fetchWithRetry(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents,
                systemInstruction: systemMsg ? { parts: [{ text: systemMsg.content }] } : undefined,
                generationConfig: {
                    maxOutputTokens: options?.maxTokens || 1024,
                    temperature: options?.temperature || 0.7,
                },
            }),
        });

        const reader = response.body?.getReader();
        if (!reader) return;

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (!line.startsWith('data:')) continue;
                const data = line.slice(5).trim();
                if (!data) continue;

                try {
                    const json = JSON.parse(data);
                    const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    if (text) {
                        yield { text, done: false, source: 'cloud' };
                    }
                } catch {
                    // ignore parse errors
                }
            }
        }

        yield { text: '', done: true, source: 'cloud' };
    }

    // ollama implementation
    private async ollamaChat(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): Promise<string> {
        const response = await this.fetchWithRetry(`${this.config.endpoint}/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: this.config.model,
                messages: messages.map(m => ({ role: m.role, content: m.content })),
                stream: false,
                options: {
                    num_predict: options?.maxTokens || 1024,
                    temperature: options?.temperature || 0.7,
                },
            }),
        });

        const data = await response.json();
        return data.message?.content || '';
    }

    private async *ollamaStream(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        const response = await this.fetchWithRetry(`${this.config.endpoint}/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: this.config.model,
                messages: messages.map(m => ({ role: m.role, content: m.content })),
                stream: true,
                options: {
                    num_predict: options?.maxTokens || 1024,
                    temperature: options?.temperature || 0.7,
                },
            }),
        });

        const reader = response.body?.getReader();
        if (!reader) return;

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    const data = JSON.parse(line);
                    if (data.message?.content) {
                        yield {
                            text: data.message.content,
                            done: data.done || false,
                            source: 'cloud',
                        };
                    }
                    if (data.done) {
                        yield { text: '', done: true, source: 'cloud' };
                    }
                } catch {
                    // ignore parse errors
                }
            }
        }
    }

    // custom endpoint (openai compatible)
    private async customChat(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): Promise<string> {
        return this.openaiChat(messages, options);
    }

    private async *customStream(
        messages: ChatMessage[],
        options?: GenerateOptions
    ): AsyncGenerator<StreamChunk> {
        yield* this.openaiStream(messages, options);
    }

    // parse server-sent events stream
    private async *parseSSEStream(
        response: Response,
        provider: 'openai' | 'anthropic'
    ): AsyncGenerator<StreamChunk> {
        const reader = response.body?.getReader();
        if (!reader) return;

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (!line.startsWith('data:')) continue;

                const data = line.slice(5).trim();
                if (data === '[DONE]') {
                    yield { text: '', done: true, source: 'cloud' };
                    return;
                }

                try {
                    const json = JSON.parse(data);
                    let text = '';

                    if (provider === 'openai') {
                        text = json.choices?.[0]?.delta?.content || '';
                    } else if (provider === 'anthropic') {
                        if (json.type === 'content_block_delta') {
                            text = json.delta?.text || '';
                        }
                    }

                    if (text) {
                        yield { text, done: false, source: 'cloud' };
                    }
                } catch {
                    // ignore parse errors
                }
            }
        }

        yield { text: '', done: true, source: 'cloud' };
    }

    // fetch with retry logic
    private async fetchWithRetry(
        url: string,
        init: RequestInit,
        attempt: number = 1
    ): Promise<Response> {
        try {
            const response = await fetch(url, init);

            if (response.status === 429) {
                // rate limited - wait and retry
                if (attempt < this.config.maxRetries) {
                    const waitMs = Math.pow(2, attempt) * 1000;
                    await new Promise(r => setTimeout(r, waitMs));
                    return this.fetchWithRetry(url, init, attempt + 1);
                }
            }

            if (!response.ok) {
                throw new Error(`api error: ${response.status} ${response.statusText}`);
            }

            return response;
        } catch (err) {
            if (attempt < this.config.maxRetries) {
                const waitMs = Math.pow(2, attempt) * 500;
                await new Promise(r => setTimeout(r, waitMs));
                return this.fetchWithRetry(url, init, attempt + 1);
            }
            throw err;
        }
    }

    // update config
    setModel(model: string): void {
        this.config.model = model;
    }

    setApiKey(key: string): void {
        this.config.apiKey = key;
    }
}
