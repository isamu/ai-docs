# MulmoScript Agent

A simple, plugin-based AI agent for creating MulmoScript video scripts.

## Features

- **URL Input**: Provide a URL to crawl content and generate a MulmoScript
- **Direct Input**: Describe your video and get a MulmoScript directly
- **Plugin System**: Easily switch between different purposes via config.json

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Configure API key

```bash
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY
```

### 3. Run

```bash
npm start
```

## Usage

### From URL

```
You: https://example.com/interesting-article

🔧 Tool: crawl_page
🔧 Tool: create_mulmo_script

✅ Task completed: Created a 7-beat MulmoScript from the article
```

### From Description

```
You: Create a video about the solar system for kids

🤖 Response: I'll create a fun, educational video script...
🔧 Tool: create_mulmo_script

✅ Task completed: Created "Exploring the Solar System" script
```

## Plugin System

The agent uses a plugin architecture. Plugins are defined in `plugins/` directory.

### Switching Plugins

Edit `config.json`:

```json
{
  "plugin": "mulmo"
}
```

### Creating a New Plugin

1. Create `plugins/your-plugin.ts`:

```typescript
import type { Plugin } from "./mulmo";

export const yourPlugin: Plugin = {
  name: "your-plugin",
  systemPrompt: "Your system prompt...",
  tools: [/* your tool definitions */],
  executeTool: async (name, input) => {
    // Handle tool execution
  },
};

export default yourPlugin;
```

2. Update `config.json`:

```json
{
  "plugin": "your-plugin"
}
```

## Directory Structure

```
mulmocast/
├── src/
│   ├── agent.ts          # Main entry point
│   └── plugins/
│       └── mulmo.ts      # MulmoScript plugin
├── config.json           # Plugin configuration
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```

## Output

Generated MulmoScripts are saved to `workspace/` directory:

```
workspace/
└── my_video_1704067200.mulmo.json
```

## Dependencies

- `@anthropic-ai/sdk` - Claude API
- `puppeteer` - Web crawling
- `@mozilla/readability` - Content extraction
- `jsdom` - DOM parsing
- `mulmocast` - MulmoScript validation

## License

MIT
