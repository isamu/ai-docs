/**
 * MulmoScript Agent - Simple plugin-based AI agent
 */

import Anthropic from "@anthropic-ai/sdk";
import * as readline from "readline";
import { readFile } from "fs/promises";
import path from "path";
import type { Plugin } from "./plugins/mulmo";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const MODEL = "claude-sonnet-4-5-20250929";
const MAX_ITERATIONS = 25;

type Message = Anthropic.MessageParam;

// ============================================================
// Plugin Loading
// ============================================================

interface Config {
  plugin: string;
}

async function loadConfig(): Promise<Config> {
  const configPath = path.join(process.cwd(), "config.json");
  const content = await readFile(configPath, "utf-8");
  return JSON.parse(content);
}

async function loadPlugin(name: string): Promise<Plugin> {
  const pluginPath = `./plugins/${name}.ts`;
  const module = await import(pluginPath);
  return module.default || module[`${name}Plugin`];
}

// ============================================================
// User Input
// ============================================================

async function getUserInput(prompt: string = "You"): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(`\n${prompt}: `, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

// ============================================================
// Claude API
// ============================================================

async function callClaude(
  messages: Message[],
  plugin: Plugin
): Promise<Anthropic.Message> {
  console.log("\n🤖 Response:");

  const stream = anthropic.messages.stream({
    model: MODEL,
    max_tokens: 4096,
    system: plugin.systemPrompt,
    messages: messages,
    tools: plugin.tools,
  });

  stream.on("text", (text) => {
    process.stdout.write(text);
  });

  stream.on("contentBlock", (block) => {
    if (block.type === "tool_use") {
      console.log(`\n🔧 Tool: ${block.name}`);
    }
  });

  const response = await stream.finalMessage();
  console.log();

  return response;
}

// ============================================================
// Response Processing
// ============================================================

async function processResponse(
  response: Anthropic.Message,
  messages: Message[],
  plugin: Plugin
): Promise<boolean> {
  messages.push({
    role: "assistant",
    content: response.content,
  });

  if (response.stop_reason === "end_turn") {
    return false;
  }

  const toolUses = response.content.filter(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
  );

  if (toolUses.length === 0) {
    return false;
  }

  const toolResults: Anthropic.ToolResultBlockParam[] = [];
  let isCompleted = false;

  for (const toolUse of toolUses) {
    console.log(`   Input: ${JSON.stringify(toolUse.input)}`);

    if (toolUse.name === "attempt_completion") {
      const result = (toolUse.input as { result: string }).result;
      console.log("\n✅ Task completed:", result);
      toolResults.push({
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: "Completion acknowledged",
      });
      isCompleted = true;
    } else {
      const result = await plugin.executeTool(
        toolUse.name,
        toolUse.input as Record<string, unknown>
      );
      console.log(`   Result: ${result.slice(0, 200)}${result.length > 200 ? "..." : ""}`);
      toolResults.push({
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: result,
      });
    }
  }

  if (toolResults.length > 0) {
    messages.push({
      role: "user",
      content: toolResults,
    });
  }

  return !isCompleted;
}

// ============================================================
// Main Loop
// ============================================================

async function main() {
  console.log("=".repeat(60));
  console.log("MulmoScript Agent");
  console.log("=".repeat(60));

  try {
    const config = await loadConfig();
    const plugin = await loadPlugin(config.plugin);

    console.log(`\nPlugin: ${plugin.name}`);
    console.log("\nProvide a URL to create a MulmoScript from web content,");
    console.log("or describe the video you want to create.");
    console.log("\nType 'exit' or 'quit' to end the session.");

    const messages: Message[] = [];

    while (true) {
      const input = await getUserInput();

      if (!input.trim() || input.toLowerCase() === "exit" || input.toLowerCase() === "quit") {
        console.log("\n👋 Goodbye!");
        break;
      }

      messages.push({
        role: "user",
        content: input,
      });

      let shouldContinue = true;
      let iterationCount = 0;

      while (shouldContinue && iterationCount < MAX_ITERATIONS) {
        iterationCount++;
        const response = await callClaude(messages, plugin);
        shouldContinue = await processResponse(response, messages, plugin);
      }

      if (iterationCount >= MAX_ITERATIONS) {
        console.log("\n⚠️ Max iterations reached");
      }
    }

    console.log("\n" + "=".repeat(60));
    console.log("Session ended");
    console.log("=".repeat(60));
  } catch (error) {
    console.error("\n❌ Error:", error);
    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

main();
