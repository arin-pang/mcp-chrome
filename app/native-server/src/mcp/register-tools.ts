import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  CallToolRequest,
  CallToolResult,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { NativeMessageType, TOOL_SCHEMAS } from 'chrome-mcp-shared';
import chromeBridgeServer from '../bridge';

export const setupTools = (server: Server) => {
  // List tools handler
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOL_SCHEMAS }));

  // Call tool handler
  // https://github.com/modelcontextprotocol/typescript-sdk/pull/158
  server.setRequestHandler(CallToolRequestSchema, async (request: CallToolRequest, {sessionId: sid}) =>
    handleToolCall(sid || '', request.params.name, request.params.arguments || {}),
  );
};

const handleToolCall = async (sid: string, name: string, args: any): Promise<CallToolResult> => {
  try {
    // chromeBridgeServer로 sid를 전달합니다.
    const response = await chromeBridgeServer.sendRequestToExtensionAndWait(
      sid, 
      {
        name,
        args,
      },
      NativeMessageType.CALL_TOOL,
      30000, // 30초 타임아웃
    );
    if (response.status === 'success') {
      return response.data;
    } else {
      return {
        content: [
          {
            type: 'text',
            text: `Error calling tool: ${response.error}`,
          },
        ],
        isError: true,
      };
    }
  } catch (error: any) {
    return {
      content: [
        {
          type: 'text',
          text: `Error calling tool: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
};