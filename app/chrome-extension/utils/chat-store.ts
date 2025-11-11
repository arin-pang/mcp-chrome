import { generateId } from 'ai';
import { UIMessage } from 'ai';
import Bowser from 'bowser';

const CHAT_KEY_PREFIX = 'chat'
const THREAD_LIST_KEY = 'thread_list';

export type Thread = {
  id: string;
  title?: string | null;
};

/**
 * chat ID에 해당하는 chrome.storage.local 키를 반환합니다.
 * 'chat_' 접두사를 사용하여 다른 데이터와 충돌하지 않게 합니다.
 */
function getChatKey(id: string): string {
  return `${CHAT_KEY_PREFIX}_${id}`;
}


/**
 * ID를 기반으로 채팅 기록(UIMessage 배열)을 불러옵니다.
 */
export async function loadChat(id: string): Promise<UIMessage[]> {
  const key = getChatKey(id);

  // storage에서 키에 해당하는 데이터를 가져옵니다.
  const result = await chrome.storage.local.get(key);

  // 데이터가 존재하면 result[key]에 값이 담겨옵니다. (예: result.chat_abc123)
  // 데이터가 없으면 result[key]는 undefined이며, 이때 빈 배열을 반환합니다.
  // fs와 달리 JSON.parse가 필요 없습니다.
  return (result[key] as UIMessage[]) || [];
}

/**
 * (필수) 채팅 메시지를 저장하는 함수
 * 원본 코드에는 없었지만, 채팅을 업데이트하려면 이 함수가 필요합니다.
 */
export async function saveChat({
  chatId,
  messages,
}: {
  chatId: string;
  messages: UIMessage[];
}): Promise<void> {
  const key = getChatKey(chatId);

  // fs와 달리 JSON.stringify가 필요 없습니다.
  // messages 객체(배열)를 직접 저장합니다.
  await chrome.storage.local.set({ [key]: messages });
}

// --- 3. 스레드 목록 관리 API (신규 추가 및 수정) ---

/**
 * (추가) 저장된 모든 스레드 목록(Thread[])을 불러옵니다.
 */
export async function loadThreadList(): Promise<Thread[]> {
  const result = await chrome.storage.local.get(THREAD_LIST_KEY);
  // 저장된 목록이 없으면 빈 배열을 반환합니다.
  return (result[THREAD_LIST_KEY] as Thread[]) || [];
}

/**
 * (추가) 스레드 목록 전체를 chrome.storage에 저장하는 내부 헬퍼 함수
 */
async function saveThreadList(threads: Thread[]): Promise<void> {
  await chrome.storage.local.set({ [THREAD_LIST_KEY]: threads });
}

/**
 * (수정) 새 채팅을 생성하고, 메시지 배열과 *스레드 목록*을 모두 업데이트합니다.
 */
export async function createChat(): Promise<string> {
  const id = generateId();
  const key = getChatKey(id);

  // 1. (기존) 빈 메시지 배열 저장
  await chrome.storage.local.set({ [key]: [] });

  // 2. (추가) 스레드 목록에 새 스레드 추가
  const currentThreads = await loadThreadList();
  const newThread: Thread = { id, title: null }; // 새 스레드는 기본 제목 없음

  // 새 스레드를 목록의 맨 위에 추가합니다.
  await saveThreadList([newThread, ...currentThreads]);

  return id;
}

/**
 * (수정) 채팅 메시지 기록과 *스레드 목록 항목*을 모두 삭제합니다.
 */
export async function deleteChat(id: string): Promise<Thread[]> {
  // 1. (기존) 메시지 기록 삭제
  const key = getChatKey(id);
  await chrome.storage.local.remove(key);

  // 2. (추가) 스레드 목록에서 해당 ID 제거
  const currentThreads = await loadThreadList();
  const filteredThreads = currentThreads.filter((thread) => thread.id !== id);
  await saveThreadList(filteredThreads);

  return filteredThreads;
}

/**
 * (추가) 스레드 목록에서 특정 스레드의 제목을 수정합니다.
 */
export async function updateThreadTitle(
  id: string,
  newTitle: string,
): Promise<Thread[]> {
  const currentThreads = await loadThreadList();

  const updatedThreads = currentThreads.map((thread) =>
    thread.id === id ? { ...thread, title: newTitle } : thread,
  );

  await saveThreadList(updatedThreads);

  return updatedThreads;
}


interface BrowserInfo {
  osName: string | undefined;
  osVersion: string | undefined;
  browserName: string | undefined;
  browserVersion: string | undefined;
}

/**
 * User-Agent 문자열에서 OS, 브라우저 이름, 브라우저 버전을 추출합니다.
 * @param userAgentString (예: request.headers['user-agent'])
 * @returns 
 */
export function parseUserAgent(userAgentString: string): BrowserInfo {
  // 1. User-Agent 문자열을 파서에 전달합니다.
  const result = Bowser.parse(userAgentString);

  // 2. 필요한 정보만 추출하여 반환합니다.
  return {
    osName: result.os.name,           // 예: "Windows"
    osVersion: result.os.version,       // 예: "10"
    browserName: result.browser.name,   // 예: "Chrome"
    browserVersion: result.browser.version, // 예: "125.0.0.0"
  };
}