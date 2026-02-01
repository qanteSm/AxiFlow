# @qantesm/axiflow

unified ai gateway for the web. one api, multiple providers, automatic failover.

## the problem

building with ai? you're choosing between:
- **openai** (fastest, expensive)
- **anthropic** (smartest, rate limits)
- **google gemini** (cheap, variable quality)
- **local models** (free, setup pain)

and then you need fallback logic, error handling, streaming, retry... for each one.

## the solution

```javascript
import { AxiFlow } from '@qantesm/axiflow';

const ai = new AxiFlow({
  providers: ['openai', 'anthropic', 'google'],
  openaiKey: '...',
  anthropicKey: '...',
  googleKey: '...',
});

// just call generate. axiflow handles the rest.
const result = await ai.generate('explain quantum computing');
// → uses cheapest provider for simple queries
// → upgrades to claude for complex reasoning
// → falls back to google if others fail
```

## why axiflow?

| feature | without axiflow | with axiflow |
|---------|-----------------|--------------|
| multi-provider | write glue code for each | one unified api |
| failover | manual try/catch chains | automatic |
| cost optimization | pick a provider and pray | smart routing |
| privacy mode | build separate flow | toggle on/off |
| offline support | not possible | local inference backup |

## install

```bash
npm install @qantesm/axiflow
```

## quick start

```javascript
import { AxiFlow } from '@qantesm/axiflow';

const ai = new AxiFlow({
  // cloud providers (use any combination)
  cloudProvider: 'openai',       // primary
  cloudApiKey: 'sk-...',
  
  // fallback providers
  fallbackProviders: [
    { provider: 'anthropic', apiKey: 'sk-ant-...' },
    { provider: 'google', apiKey: 'AI...' },
  ],
  
  // optional local inference (downloads on first use)
  enableLocal: true,
  localModel: 'phi-3-mini',
  
  // routing strategy
  routingStrategy: 'cost-optimized', // or 'speed', 'quality', 'privacy'
});

await ai.init();

// simple usage
const response = await ai.generate('hello world');

// streaming
for await (const chunk of ai.generateStream('write a poem')) {
  process.stdout.write(chunk.text);
}

// chat
const reply = await ai.chat([
  { role: 'user', content: 'explain react hooks' }
]);
```

## routing strategies

| strategy | behavior |
|----------|----------|
| `speed` | lowest latency provider first |
| `cost-optimized` | cheapest option that can handle the task |
| `quality` | best model for the task complexity |
| `privacy` | local only, never sends data to cloud |

## smart routing

axiflow analyzes each request and picks the best provider:

```
"what's 2+2?" → local (free, instant)
"summarize this article" → openai gpt-4o-mini (cheap, fast)
"debug this complex algorithm" → claude (best at reasoning)
"translate to japanese" → gemini (multilingual strength)
```

## privacy mode

when you need data to never leave the device:

```javascript
// per-request privacy
await ai.generate('sensitive medical data...', { 
  forceLocal: true 
});

// or global privacy mode
const ai = new AxiFlow({
  routingStrategy: 'privacy',
  localModel: 'phi-3-mini',
});
```

## failover chain

if a provider fails, axiflow automatically tries the next:

```
openai (rate limited) → anthropic (success) ✓
openai (down) → anthropic (down) → google (success) ✓
all cloud down → local model (success) ✓
```

## supported providers

| provider | models | best for |
|----------|--------|----------|
| openai | gpt-4o, gpt-4o-mini | speed, general |
| anthropic | claude-3.5, claude-3 | reasoning, code |
| google | gemini-pro, gemini-flash | cost, multimodal |
| ollama | any local model | self-hosted |
| local | phi-3, llama-3, gemma | offline, privacy |

## background preloading

don't make users wait. preload in the background:

```javascript
const ai = new AxiFlow({
  enableLocal: true,
  localModel: 'phi-3-mini',
  preloadInBackground: true, // downloads while user browses
});

// by the time they need AI, model is ready
```

## enterprise features

**for companies that can't send data to the cloud:**

- 🔒 **on-device inference** - data never leaves the browser
- 📊 **audit logging** - track every request and routing decision  
- 🔄 **graceful degradation** - works offline
- 💰 **cost analytics** - see exactly what you're spending

## analytics

```javascript
const stats = ai.getAnalytics();
console.log(stats.totalRequests);      // 1000
console.log(stats.localRequests);      // 300 (saved $0.30)
console.log(stats.cloudRequests);      // 700
console.log(stats.totalSavedUsd);      // $0.30
console.log(stats.averageLatencyMs);   // 180ms
```

## demo

```bash
npm run dev
# opens demo page at localhost:5173
```

## license

BSL 1.1 → Apache 2.0 in 2030

## author

muhammet ali büyük  
github.com/qanteSm
