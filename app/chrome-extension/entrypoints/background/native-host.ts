// app/chrome-extension/entrypoints/background/native-host.ts
import { v4 as uuidv4 } from 'uuid'; // [추가] requestId 생성을 위해 임포트
import { NativeMessageType, TOOL_NAMES } from 'chrome-mcp-shared';
import { CHROME_WS_PORT, NATIVE_HOST } from '~/common/constants';
import { handleCallTool, ToolCallParam } from '~/entrypoints/background/tools';
import { ToolResult } from '~/common/tool-handler';

const WS_URL = `ws://127.0.0.1:${CHROME_WS_PORT}/ws/chrome`;
const RECONNECT_DELAY_MS = 1000;
const PING_INTERVAL_MS = 25 * 1000; // 25초
let pingIntervalId: NodeJS.Timeout | null = null;

export const NATIVE_HOST_NAME = NATIVE_HOST.NAME;

const NATIVE_TOOL_NAMES = new Set([
  TOOL_NAMES.BROWSER.KEYBOARD
  // 만약 다른 툴 (예: FILE_UPLOAD)도 OS 권한이 필요하다면 여기에 추가
  // TOOL_NAMES.BROWSER.FILE_UPLOAD, 
]);


let ws: WebSocket | null = null;
const pendingServerRequests: Map<
  string,
  { resolve: (value: any) => void; reject: (reason?: any) => void; timeoutId: NodeJS.Timeout }
> = new Map();

export function disconnectNativeHostListener() {
  if (ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) {
    ws?.close();
  }
}
/**
 * WebSocket 연결 및 리스너 초기화 함수
 */
export function initNativeHostListener(idToken: string) {
  if (ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) {
    return;
  }

  console.log(`[WS] Connecting to WebSocket server at ${WS_URL}...`);

  try {
    ws = new WebSocket(`${WS_URL}?token=${idToken}`);

    ws.onopen = () => {
      console.log('[WS] WebSocket connection established.');
      // TODO: 인증 토큰 전송 로직

      // Ping 인터벌 시작
      if (pingIntervalId) clearInterval(pingIntervalId);
      pingIntervalId = setInterval(() => {
        sendWebSocketMessage({ type: 'ping' });
      }, PING_INTERVAL_MS);
    };

    ws.onmessage = (event) => {
      try {
        // onWebSocketMessage가 async로 변경되었으므로 호출 방식을 맞춥니다.
        onWebSocketMessage(JSON.parse(event.data)).catch((e) => {
          console.error('[WS] Error handling message:', e);
        });
      } catch (e) {
        console.error('[WS] Failed to parse WebSocket message:', e, event.data);
      }
    };

    ws.onclose = (event) => {
      console.warn(`[WS] WebSocket disconnected: ${event.code} ${event.reason}.`);
      ws = null;
      // Ping 인터벌 중지
      if (pingIntervalId) clearInterval(pingIntervalId);
      pingIntervalId = null;
      // 보류 중인 요청 거부
      rejectAllPendingServerRequests('WebSocket disconnected');
      // 재연결 시도
      console.log(`[WS] Retrying connection in ${RECONNECT_DELAY_MS}ms...`);
      setTimeout(() => {
        initNativeHostListener(idToken);
      }, RECONNECT_DELAY_MS);
    };

    ws.onerror = (error) => {
      console.error('[WS] WebSocket error:', error);
      // onclose가 자동으로 호출됨
    };
  } catch (error) {
    console.error('[WS] WebSocket connection failed to initiate:', error);
    setTimeout(() => {
      initNativeHostListener(idToken);
    }, RECONNECT_DELAY_MS);
  }
}
/**
 * [수정] WebSocket을 통해 서버로 메시지를 전송하는 함수
 * (이 파일 내부에서만 사용)
 */
function sendWebSocketMessage(message: any) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    console.error('[WS] Cannot send message: WebSocket is not connected.');
    return;
  }
  try {
    ws.send(JSON.stringify(message));
  } catch (error) {
    console.error('[WS] Failed to send WebSocket message:', error);
  }
}

/**
 * [수정] WebSocket 메시지 리스너
 */
async function onWebSocketMessage(message: any) {
  if (!message || typeof message !== 'object') {
    console.error('[WS] Received invalid message:', message);
    return;
  }

  // [추가] 서버로부터 온 응답 처리 (responseToRequestId 확인)
  // if (message.responseToRequestId) {
  //   const pending = pendingServerRequests.get(message.responseToRequestId);
  //   if (pending) {
  //     clearTimeout(pending.timeoutId);
  //     if (message.error) {
  //       pending.reject(new Error(message.error));
  //     } else {
  //       pending.resolve(message.payload); // 서버 응답의 payload 전달
  //     }
  //     pendingServerRequests.delete(message.responseToRequestId);
  //   }
  //   return;
  // }

  if (message.type === 'ping') {
    sendWebSocketMessage({ type: 'pong' });
    return;
  }
  // [추가] 서버로부터 Pong 받으면 로그 (선택 사항)
  if (message.type === 'pong') {
    console.log('[WS] Pong received from server.');
    return;
  }

  // [수정] 서버의 CALL_TOOL 요청 처리
  if (message.type === NativeMessageType.CALL_TOOL && message.requestId) {
    const toolParam: ToolCallParam = message.payload; // { name, args }
    const requestId: string = message.requestId;

    // 'tools/index.ts'의 handleCallTool 함수 호출
    const result: ToolResult = await handleCallTool(toolParam);

    // 'native-host'의 역할: 받은 결과를 WebSocket을 통해 서버로 다시 전송
    sendWebSocketMessage({
      responseToRequestId: requestId,
      payload: {
        status: result.isError ? 'error' : 'success',
        data: result, // result는 { content: [...], isError: ... } 형식
      },
      error: result.isError ? result.content[0].text : undefined,
    });
  }
  // TODO: 파일 업로드 등 다른 요청/응답 패턴이 필요하면 여기에 추가
}

/**
 * [추가] 서버로 요청을 보내고 응답을 기다리는 함수 (팝업 리스너가 사용)
 */
function sendRequestToServerAndWait(type: string, payload: any, timeoutMs = 5000): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return reject(new Error('[WS] WebSocket is not connected.'));
    }

    const requestId = uuidv4();
    const timeoutId = setTimeout(() => {
      pendingServerRequests.delete(requestId);
      reject(new Error(`[WS] Request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    pendingServerRequests.set(requestId, { resolve, reject, timeoutId });

    sendWebSocketMessage({
      type: type,
      payload: payload,
      responseToRequestId: requestId, // 이 requestId로 응답을 추적
    });
  });
}

/**
 * [추가] 보류 중인 모든 서버 요청 거부 함수
 */
function rejectAllPendingServerRequests(reason: string) {
  pendingServerRequests.forEach((pending) => {
    clearTimeout(pending.timeoutId);
    pending.reject(new Error(reason));
  });
  pendingServerRequests.clear();
}

// --- 팝업 메시지 리스너 ---
// [핵심 추가] 이 부분을 native-host.ts 파일 내부에 추가합니다.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'ping-websocket') {
    console.log('[Background] Received ping request from popup.');

    // 위에서 만든 sendRequestToServerAndWait 함수 사용
    sendRequestToServerAndWait('ping', {}, 5000) // 5초 타임아웃
      .then((responsePayload) => {
        // 성공 시 서버 응답의 payload가 옴
        console.log('[Background] Received pong payload from server:', responsePayload);
        sendResponse({ success: true, payload: responsePayload });
      })
      .catch((error) => {
        console.error('[Background] Ping to server failed:', error);
        sendResponse({ success: false, error: error.message });
      });
    // 비동기 응답을 위해 true 반환
    return true;
  }
  // 다른 메시지 타입 처리 (필요시 추가)
});
