import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userFromRequest } from "@/lib/auth";
import { createMcpServer } from "@/lib/mcp";

// Stateless: a fresh server + transport per request, so nothing leaks between users or requests.
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return Response.json({ error: "missing or invalid token" }, {
    status: 401, headers: { "WWW-Authenticate": 'Bearer realm="twiggy"' },
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createMcpServer(user).connect(transport);
  return transport.handleRequest(req);
}
