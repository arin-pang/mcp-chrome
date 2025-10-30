import { createErrorResponse, ToolResult } from '~/common/tool-handler'; // [수정] ToolResult 임포트
import { ERROR_MESSAGES } from '~/common/constants';
import * as browserTools from './browser';

const tools = { ...browserTools };
const toolsMap = new Map(Object.values(tools).map((tool) => [tool.name, tool]));

/**
 * Tool call parameter interface
 */
export interface ToolCallParam { // <-- [수정] native-host.ts에서 쓸 수 있게 export
  name: string;
  args: any;
}

/**
 * Handle tool execution
 */
export const handleCallTool = async (param: ToolCallParam): Promise<ToolResult> => { // [수정] 반환 타입 명시
  const tool = toolsMap.get(param.name);
  if (!tool) {
    return createErrorResponse(`Tool ${param.name} not found`);
  }

  try {
    // [수정] execute가 ToolResult를 반환한다고 가정
    const result: ToolResult = await tool.execute(param.args);
    return result;
  } catch (error) {
    console.error(`Tool execution failed for ${param.name}:`, error);
    return createErrorResponse(
      error instanceof Error ? error.message : ERROR_MESSAGES.TOOL_EXECUTION_FAILED,
    );
  }
};