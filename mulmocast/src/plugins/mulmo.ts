/**
 * Mulmo Plugin - MulmoScript creation
 */

import Anthropic from "@anthropic-ai/sdk";
import puppeteer from "puppeteer";
import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { writeFile } from "fs/promises";
import path from "path";
import { MulmoScriptMethods, type MulmoScript, type MulmoBeat } from "mulmocast";

const WORKSPACE_DIR = path.join(process.cwd(), "workspace");

// ============================================================
// Plugin Interface
// ============================================================

export interface Plugin {
  name: string;
  systemPrompt: string;
  tools: Anthropic.Tool[];
  executeTool: (name: string, input: Record<string, unknown>) => Promise<string>;
}

// ============================================================
// Tool Implementations
// ============================================================

/**
 * Crawl a page using Puppeteer and extract content with Readability
 */
async function crawlPage(url: string): Promise<string> {
  let browser;
  try {
    browser = await puppeteer.launch({
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    });

    const page = await browser.newPage();
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    await page.goto(url, { waitUntil: "networkidle2", timeout: 45000 });

    const html = await page.content();
    const doc = new JSDOM(html, { url });
    const reader = new Readability(doc.window.document);
    const article = reader.parse();

    if (!article) {
      return `URL: ${url}\n\nFailed to extract content from the page.`;
    }

    // Normalize whitespace
    const textContent = article.textContent
      .replace(/\s+/g, " ")
      .replace(/\n\s*\n/g, "\n\n")
      .trim();

    return `URL: ${url}
Title: ${article.title}
${article.byline ? `Author: ${article.byline}` : ""}
${article.excerpt ? `Excerpt: ${article.excerpt}` : ""}

Content:
${textContent.slice(0, 30000)}${textContent.length > 30000 ? "\n...(truncated)" : ""}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error crawling ${url}: ${message}`;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

/**
 * Create and save a MulmoScript
 */
async function createMulmoScript(input: {
  title: string;
  beats: Array<{
    text: string;
    speaker?: string;
    imagePrompt?: string;
    moviePrompt?: string;
  }>;
  description?: string;
  aspectRatio?: "16:9" | "9:16" | "1:1" | "4:3";
}): Promise<string> {
  try {
    const beats: MulmoBeat[] = input.beats.map((beat) => ({
      text: beat.text,
      speaker: beat.speaker,
      imagePrompt: beat.imagePrompt,
      moviePrompt: beat.moviePrompt,
    }));

    const canvasSizes: Record<string, { width: number; height: number }> = {
      "16:9": { width: 1920, height: 1080 },
      "9:16": { width: 1080, height: 1920 },
      "1:1": { width: 1080, height: 1080 },
      "4:3": { width: 1440, height: 1080 },
    };

    const aspectRatio = input.aspectRatio ?? "16:9";
    const canvasSize = canvasSizes[aspectRatio];

    const speakerIds = new Set(beats.map((b) => b.speaker ?? "Presenter"));
    const speakers: Record<string, { voiceId: string; isDefault?: boolean }> = {};
    speakerIds.forEach((speakerId) => {
      speakers[speakerId] = {
        voiceId: speakerId === "Presenter" ? "ja-JP-Wavenet-B" : "ja-JP-Wavenet-A",
        isDefault: speakerId === "Presenter" ? true : undefined,
      };
    });

    const scriptData = {
      $mulmocast: { version: "1.1" as const },
      title: input.title,
      description: input.description,
      lang: "ja",
      canvasSize,
      speechParams: { speakers },
      beats,
    };

    const script: MulmoScript = MulmoScriptMethods.validate(scriptData);

    // Generate filename (alphanumeric only)
    const slug = script.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 50) || "mulmo_script";
    const filename = `${slug}_${Date.now()}.mulmo.json`;
    const filepath = path.join(WORKSPACE_DIR, filename);

    // Ensure workspace exists
    const { mkdir } = await import("fs/promises");
    await mkdir(WORKSPACE_DIR, { recursive: true });

    await writeFile(filepath, JSON.stringify(script, null, 2), "utf-8");

    const beatSummary = script.beats
      .map((b, i) => `  ${i + 1}. [${b.speaker ?? "Presenter"}] ${(b.text ?? "").slice(0, 40)}...`)
      .join("\n");

    return `MulmoScript created successfully!

File: ${filename}
Path: ${filepath}

Summary:
- Title: ${script.title}
- Beats: ${script.beats.length}
- Canvas: ${canvasSize.width}x${canvasSize.height} (${aspectRatio})
- Language: ${script.lang}

Beats:
${beatSummary}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error creating MulmoScript: ${message}`;
  }
}

// ============================================================
// Tool Definitions
// ============================================================

const tools: Anthropic.Tool[] = [
  {
    name: "crawl_page",
    description:
      "Crawl a web page and extract its main content. Use this when the user provides a URL. Returns the page title, author, excerpt, and main text content.",
    input_schema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The URL to crawl",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "create_mulmo_script",
    description: `Create a MulmoScript from beats. Each beat represents one narration scene.

- text: Narration text (required)
- speaker: Speaker ID (default: "Presenter")
- imagePrompt: Image generation prompt (English recommended)
- moviePrompt: Video generation prompt (English recommended)

Note: imagePrompt and moviePrompt are mutually exclusive.`,
    input_schema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Script title",
        },
        beats: {
          type: "array",
          description: "Array of beats (scenes)",
          items: {
            type: "object",
            properties: {
              text: { type: "string", description: "Narration text" },
              speaker: { type: "string", description: "Speaker ID (default: Presenter)" },
              imagePrompt: { type: "string", description: "Image generation prompt" },
              moviePrompt: { type: "string", description: "Video generation prompt" },
            },
            required: ["text"],
          },
        },
        description: {
          type: "string",
          description: "Script description (optional)",
        },
        aspectRatio: {
          type: "string",
          enum: ["16:9", "9:16", "1:1", "4:3"],
          description: "Aspect ratio (default: 16:9)",
        },
      },
      required: ["title", "beats"],
    },
  },
  {
    name: "attempt_completion",
    description: "Call this when the task is complete. Report the final result.",
    input_schema: {
      type: "object",
      properties: {
        result: {
          type: "string",
          description: "The final result or completion message",
        },
      },
      required: ["result"],
    },
  },
];

// ============================================================
// Plugin Export
// ============================================================

export const mulmoPlugin: Plugin = {
  name: "mulmo",

  systemPrompt: `You are a MulmoScript creation expert.

## What is MulmoScript?
- A JSON format for video scripts
- Each "beat" represents one narration scene
- Beats contain text (narration), speaker, and image/movie prompts

## Your Workflow
1. If the user provides a URL:
   - Use crawl_page to fetch the content
   - Summarize the content
   - Create a MulmoScript based on the content

2. If the user provides a topic or description:
   - Optionally ask clarifying questions about:
     - Target audience
     - Desired length/number of beats
     - Style/tone preferences
   - Create a MulmoScript directly

3. Use create_mulmo_script to generate the final script
4. Use attempt_completion to report the result

## Guidelines for Beats
- Each beat should be 1-3 sentences (20-50 words for natural speech)
- imagePrompt should be descriptive (in English)
- Keep speaker consistent unless dialogue is needed
- 5-10 beats is typical for a short video`,

  tools,

  executeTool: async (name: string, input: Record<string, unknown>): Promise<string> => {
    switch (name) {
      case "crawl_page":
        return await crawlPage(input.url as string);

      case "create_mulmo_script":
        return await createMulmoScript({
          title: input.title as string,
          beats: input.beats as Array<{
            text: string;
            speaker?: string;
            imagePrompt?: string;
            moviePrompt?: string;
          }>,
          description: input.description as string | undefined,
          aspectRatio: input.aspectRatio as "16:9" | "9:16" | "1:1" | "4:3" | undefined,
        });

      case "attempt_completion":
        // Handled in agent.ts
        return "Completion acknowledged";

      default:
        return `Error: Unknown tool '${name}'`;
    }
  },
};

export default mulmoPlugin;
