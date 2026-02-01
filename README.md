# @qantesm/axiflow

hybrid ai orchestration layer for the browser. run models locally when possible, fallback to cloud when needed.

## what it does

axiflow automatically routes your ai requests between local webgpu inference and cloud apis. simple tasks run on the user's device (free, private, fast), complex tasks go to openai/anthropic/ollama.

```javascript
import { AxiFlow } from '@qantesm/axiflow';

const ai = new AxiFlow({
  localModel: 'phi-3-mini',
  cloudProvider: 'openai',
  cloudApiKey: process.env.OPENAI_KEY,
});

// simple stuff runs locally (free)
await ai.generate('whats the capital of france');

// complex stuff goes to cloud
await ai.generate('plan a detailed 2-week europe trip with budget breakdown');
```

## install

```bash
npm install @qantesm/axiflow
```

## features

- **automatic routing** - analyzes prompt complexity, picks the best engine
- **local-first** - runs on device when possible, saves money
- **graceful failover** - cloud down? tries local. local struggling? goes to cloud
- **streaming** - token-by-token output for both local and cloud
- **analytics** - tracks how much you've saved with local inference

## quick start

```javascript
import { AxiFlow } from '@qantesm/axiflow';

const ai = new AxiFlow({
  // local settings
  localModel: 'phi-3-mini',      // or 'llama-3.2-1b', 'gemma-2b'
  localRuntime: 'webllm',        // 'webllm' or 'transformers'
  enableLocal: true,

  // cloud settings  
  cloudProvider: 'openai',       // 'openai', 'anthropic', 'ollama', 'custom'
  cloudApiKey: 'sk-...',
  cloudModel: 'gpt-4o-mini',

  // routing
  routingStrategy: 'auto',       // 'local-first', 'cloud-first', 'cost-optimized', 'auto'
  complexityThreshold: 60,       // 0-100, above this goes to cloud
});

// initialize (downloads model if needed)
await ai.init();

// generate
const result = await ai.generate('explain quantum computing');
console.log(result.text);
console.log(result.source);     // 'local' or 'cloud'
console.log(result.latencyMs);
console.log(result.costUsd);    // 0 for local

// streaming
for await (const chunk of ai.generateStream('write a poem')) {
  process.stdout.write(chunk.text);
}

// chat
const response = await ai.chat([
  { role: 'system', content: 'you are a helpful assistant' },
  { role: 'user', content: 'hi there' }
]);
```

## routing strategies

| strategy | behavior |
|----------|----------|
| `auto` | smart routing based on complexity, hardware, and availability |
| `local-first` | always try local first, cloud as fallback |
| `cloud-first` | prefer cloud, local for simple tasks only |
| `cost-optimized` | minimize api costs, local whenever possible |

## per-request options

```javascript
await ai.generate('prompt', {
  forceLocal: true,      // skip routing, go straight to local
  forceCloud: true,      // skip routing, go straight to cloud
  maxTokens: 1024,
  temperature: 0.7,
  stream: true,
  systemPrompt: 'you are a pirate',
});
```

## hardware detection

axiflow checks what your device can handle:

```javascript
const hw = await ai.getHardwareProfile();
console.log(hw.webgpuSupported);  // true/false
console.log(hw.gpuTier);          // 'low', 'medium', 'high', 'ultra'
console.log(hw.vramMB);           // estimated vram in mb
console.log(hw.deviceScore);      // 0-100 overall score
console.log(hw.canRunLocal);      // true if local inference is viable
```

## analytics

see how much you're saving:

```javascript
const stats = ai.getAnalytics();
console.log(stats.localRequests);       // number of local runs
console.log(stats.cloudRequests);       // number of cloud runs  
console.log(stats.totalSavedUsd);       // money saved by running locally
console.log(stats.totalLatencySavedMs); // time saved
```

## events

```javascript
ai.on('routing', (decision) => {
  console.log(`going to ${decision.target}: ${decision.reason}`);
});

ai.on('progress', (event) => {
  console.log(`${event.phase}: ${event.progress}%`);
});

ai.on('analytics', (stats) => {
  console.log(`saved $${stats.totalSavedUsd} so far`);
});
```

## cloud providers

### openai
```javascript
new AxiFlow({
  cloudProvider: 'openai',
  cloudApiKey: 'sk-...',
  cloudModel: 'gpt-4o-mini',  // or gpt-4o, gpt-3.5-turbo
});
```

### anthropic
```javascript
new AxiFlow({
  cloudProvider: 'anthropic',
  cloudApiKey: 'sk-ant-...',
  cloudModel: 'claude-3-haiku-20240307',
});
```

### ollama (local server)
```javascript
new AxiFlow({
  cloudProvider: 'ollama',
  cloudEndpoint: 'http://localhost:11434/api',
  cloudModel: 'llama3.2',
});
```

### custom endpoint
```javascript
new AxiFlow({
  cloudProvider: 'custom',
  cloudEndpoint: 'https://your-api.com/v1',
  cloudApiKey: 'your-key',
});
```

## supported local models

| model | size | good for |
|-------|------|----------|
| phi-3-mini | 2.3GB | general chat, qa |
| llama-3.2-1b | 1.2GB | fast responses |
| gemma-2b | 2.5GB | balanced |
| qwen-1.5b | 1.8GB | multilingual |

## browser requirements

- chrome 113+ or edge 113+ (webgpu support)
- at least 4gb gpu memory recommended
- indexeddb for model caching

## demo

```bash
npm run dev
```

opens the demo page with a flight booking assistant showing hybrid routing in action.

## license

BSL 1.1 - free for non-competing use, converts to Apache 2.0 in 2030.

## author

Muhammet Ali Büyük  
github.com/qanteSm
