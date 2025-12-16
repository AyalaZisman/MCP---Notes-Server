#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as fs from "fs/promises";
import * as path from "path";

// Notes directory configuration
const HOME_DIR =
  process.env.HOME ||
  process.env.USERPROFILE ||
  process.cwd();

const NOTES_DIR =
  process.argv[2] ||
  path.join(HOME_DIR, "Documents", "notes");

// Ensure notes directory exists
async function ensureNotesDir() {
  try {
    await fs.mkdir(NOTES_DIR, { recursive: true });
    console.error(`Notes directory: ${NOTES_DIR}`);
  } catch (error) {
    console.error(`Failed to create notes directory: ${error}`);
    process.exit(1);
  }
}

// Zod schema for secure filename validation
const FilenameSchema = z
  .string()
  .regex(
    /^[a-zA-Z0-9\-_ .]+\.(txt|md)$/,
    "Filename must end with .txt or .md and contain only safe characters"
  )
  .refine(
    (name) => !name.includes("..") && !name.includes("/") && !name.includes("\\"),
    "Filename cannot contain directory traversal characters"
  );

// Get full path for a note
function getNotePath(filename: string): string {
  FilenameSchema.parse(filename);
  return path.join(NOTES_DIR, filename);
}

// List all note files
async function listNotes(): Promise<string[]> {
  try {
    const files = await fs.readdir(NOTES_DIR);
    return files
      .filter((file) => file.endsWith(".txt") || file.endsWith(".md"))
      .sort();
  } catch (error) {
    throw new Error(`Failed to list notes: ${error}`);
  }
}

// Read a note file
async function readNote(filename: string): Promise<string> {
  const filePath = getNotePath(filename);
  try {
    return await fs.readFile(filePath, "utf-8");
  } catch (error: any) {
    if (error.code === "ENOENT") {
      throw new Error(`Note not found: ${filename}`);
    }
    throw new Error(`Failed to read note: ${error.message}`);
  }
}

// Write a note file
async function writeNote(filename: string, content: string): Promise<void> {
  const filePath = getNotePath(filename);
  try {
    await fs.writeFile(filePath, content, "utf-8");
  } catch (error: any) {
    throw new Error(`Failed to write note: ${error.message}`);
  }
}

// Delete a note file
async function deleteNote(filename: string): Promise<void> {
  const filePath = getNotePath(filename);
  try {
    await fs.unlink(filePath);
  } catch (error: any) {
    if (error.code === "ENOENT") {
      throw new Error(`Note not found: ${filename}`);
    }
    throw new Error(`Failed to delete note: ${error.message}`);
  }
}

// Create MCP server
const server = new McpServer({
  name: "notes-hybrid-server",
  version: "1.0.0",
});

// ============================================================================
// RESOURCES - For reading notes (passive context, LLM can access automatically)
// ============================================================================

// Resource 1: List all available notes (static URI)
server.registerResource(
  "notes-list",
  "notes://list",
  {
    title: "Available Notes",
    description: "List of all note files in the notes directory",
    mimeType: "application/json",
  },
  async (uri) => {
    const notes = await listNotes();

    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              notes: notes,
              count: notes.length,
              directory: NOTES_DIR,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// ============================================================================
// PROMPTS - Predefined templates to help users interact with notes
// ============================================================================

// Prompt: Note management helper
server.registerPrompt(
  "manage_notes",
  {
    title: "Note Management Assistant",
    description: "Get help managing your notes with common tasks and workflows",
  },
  async () => {
    const notes = await listNotes();
    const noteCount = notes.length;
    
    return {
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `I need help managing my notes. I currently have ${noteCount} notes in my collection${noteCount > 0 ? `: ${notes.slice(0, 5).join(', ')}${noteCount > 5 ? '...' : ''}` : ''}. 

Please help me with:
1. Reviewing and organizing my existing notes
2. Creating new notes for important topics
3. Finding specific information across my notes
4. Suggesting improvements to my note-taking workflow

What would you like to help me with first?`
          }
        }
      ]
    };
  }
);

// ============================================================================
// TOOLS - For write operations (active, require user approval)
// ============================================================================

// Tool 1: Write/Create a note
server.registerTool(
  "write_note",
  {
    description:
      "Create a new note or update an existing one. This is a write operation that requires user approval.",
    inputSchema: {
      name: FilenameSchema.describe(
        "The filename for the note (e.g., 'todo.txt', 'ideas.md')"
      ),
      content: z
        .string()
        .min(1)
        .describe("The content to write to the note file"),
    },
  },
  async ({ name, content }) => {
    await writeNote(name, content);

    return {
      content: [
        {
          type: "text",
          text: `✓ Successfully wrote to ${name}\n\nLocation: ${getNotePath(
            name
          )}\nSize: ${content.length} characters`,
        },
      ],
    };
  }
);
// Tool 2: Delete a note
server.registerTool(
  
  "delete_note",
  {
    description:
      "Delete an existing note file. This is a destructive operation and requires user approval.",
    inputSchema: {
      name: FilenameSchema.describe(
        "The filename of the note to delete (e.g., 'todo.txt', 'ideas.md')"
      ),
    },
  },
  async ({ name }) => {

    await deleteNote(name);

    return {
      
      content: [
        {
          type: "text",
          text: `🗑️ Successfully deleted note: ${name}`,
        },
      ],
    };
  }
);


// Tool 3: Search notes
server.registerTool(
  "search_notes",
  {
    description:
      "Search for text across all notes. Returns matching lines from each note.",
    inputSchema: {
      query: z
        .string()
        .min(1)
        .describe("The text to search for (case-insensitive)"),
    },
  },
  async ({ query }) => {
    const notes = await listNotes();
    const results: Array<{ file: string; matches: string[] }> = [];

    for (const note of notes) {
      const content = await readNote(note);
      const lines = content.split("\n");
      const matches = lines.filter((line) =>
        line.toLowerCase().includes(query.toLowerCase())
      );

      if (matches.length > 0) {
        results.push({ file: note, matches });
      }
    }

    if (results.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: `No matches found for "${query}"`,
          },
        ],
      };
    }

    const output = results
      .map((r) => `${r.file}:\n${r.matches.map((m) => `  ${m}`).join("\n")}`)
      .join("\n\n");

    return {
      content: [
        {
          type: "text",
          text: `Search results for "${query}":\n\n${output}`,
        },
      ],
    };
  }
);

// Start the server
async function main() {
  await ensureNotesDir();

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error("Hybrid Notes MCP server running");
  console.error(`Managing notes in: ${NOTES_DIR}`);
  console.error("Resources: List notes, read note contents");
  console.error("Tools: Write notes, delete notes, search notes");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
