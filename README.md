MCP Notes Server


A local Hybrid Notes MCP server that allows AI assistants (like Claude or any MCP-compatible client) to interact with your personal notes safely.
Supports reading, writing, deleting, and searching notes in a secure, sandboxed environment.

📝 Features
Resources (Read-only)

notes://list – List all available notes

Can be extended to read individual notes

Tools (Write operations)

write_note – Create or update a note

delete_note – Delete an existing note

search_notes – Search text across all notes

Prompts

manage_notes – Predefined helper for AI to guide note management

Security

Only .txt and .md files allowed

Directory traversal prevented

All files restricted to a configurable notes folder

Notes are stored by default in Documents/notes (or you can pass a custom path)

⚡ Installation
# Clone the repo
git clone https://github.com/yourusername/mcp-notes-server.git
cd mcp-notes-server

# Install dependencies
npm install

🛠️ Build
# Compile TypeScript to JavaScript
npm run build

🚀 Running the Server Locally
# Start the MCP server
npm start


By default, notes are stored in:

C:\Users\<YourUser>\Documents\notes


Or pass a custom directory as an argument:

npm start "D:\my-notes"


You should see:

Notes directory: C:\Users\<YourUser>\Documents\notes
Hybrid Notes MCP server running
Resources: List notes, read note contents
Tools: Write notes, delete notes, search notes

📝 Using with an MCP Client (e.g., Claude Desktop)

Open Claude Desktop → Settings → Developer → MCP

Add a new server pointing to:

Command: node
Arguments: C:/Users/<YourUser>/mcp-notes-server/build/index.js


Restart Claude Desktop

Test available tools:

write_note
delete_note
search_notes
notes://list
