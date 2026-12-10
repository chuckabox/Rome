// `npm run mcp`: Rome's MCP server over stdio, for an agent on your own machine (see the README for the config).
// Locally it also gets run_cypher, so an agent can ask openings.rl its own questions.
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { romeServer } from "./mcp.js";

await romeServer({ withCypher: true }).connect(new StdioServerTransport());
