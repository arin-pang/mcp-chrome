import { disconnectNativeHostListener, initNativeHostListener } from './native-host';
import {
  initSemanticSimilarityListener,
  initializeSemanticEngineIfCached,
} from './semantic-similarity';
import { initStorageManagerListener } from './storage-manager';
import { cleanupModelCache } from '@/utils/semantic-similarity-engine';

const KEEP_ALIVE_ALARM = 'keepAlive';

/**
 * idToken 값을 확인하고, 조건에 따라 네이티브 호스트 리스너를
 * 초기화하거나 (미래를 위해) 종료 로직을 처리합니다.
 * @param token - chrome.storage.local에서 가져온 idToken 값
 */
const checkAndInitNativeHost = (token: string) => {
  const hasValidToken = typeof token === 'string' && token.length > 0;

  if (hasValidToken) {
    // 1. 유효한 토큰이 있고, 아직 리스너가 초기화되지 않았다면 실행
    console.log('Background: Valid idToken found. Initializing Native Host Listener...');
    initNativeHostListener(token);
  } else if (!hasValidToken) {
    // 2. 토큰이 없어졌고 (로그아웃 등), 이전에 리스너가 초기화되었다면
    console.log('Background: idToken removed. Native Host Listener should be terminated.');
    disconnectNativeHostListener();
  }
};

/**
 * Background script entry point
 * Initializes all background services and listeners
 */

export default defineBackground(() => {
  // Initialize core services
  // initNativeHostListener();
// --- [추가] 1. 백그라운드 스크립트 시작 시 idToken 상태 즉시 확인 ---
  chrome.storage.local.get('idToken', (result) => {
    checkAndInitNativeHost(result.idToken);
  });

  // --- [추가] 2. idToken 변경 사항을 지속적으로 감지 (로그인/로그아웃) ---
  chrome.storage.onChanged.addListener((changes, areaName) => {
    // 'local' 스토리지에서 'idToken' 키가 변경되었을 때만 반응
    if (areaName === 'local' && changes.idToken) {
        console.log('Background: idToken storage changed, re-evaluating native host connection.');
        // changes.idToken.newValue (새 값)를 기준으로 함수 호출
        checkAndInitNativeHost(changes.idToken.newValue);
    }
  });

  initSemanticSimilarityListener();
  initStorageManagerListener();

  // Conditionally initialize semantic similarity engine if model cache exists
  initializeSemanticEngineIfCached()
    .then((initialized) => {
      if (initialized) {
        console.log('Background: Semantic similarity engine initialized from cache');
      } else {
        console.log(
          'Background: Semantic similarity engine initialization skipped (no cache found)',
        );
      }
    })
    .catch((error) => {
      console.warn('Background: Failed to conditionally initialize semantic engine:', error);
    });

  // Initial cleanup on startup
  cleanupModelCache().catch((error) => {
    console.warn('Background: Initial cache cleanup failed:', error);
  });

  // 알람 생성 (1분 미만 간격, 예: 30초)
  chrome.alarms.create(KEEP_ALIVE_ALARM, { periodInMinutes: 0.5 });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === KEEP_ALIVE_ALARM) {
      console.log('[KeepAlive] Alarm triggered.');
      // 필요하다면 여기서 WebSocket 연결 상태 확인 및 재연결 시도
      // webSocketBridge.connect(); // native-host.ts의 인스턴스를 가져와야 함
    }
  });

  chrome.action.onClicked.addListener((tab) => {
    // 현재 창(window)에서 사이드 패널을 엽니다.
    // tab.windowId를 사용해야 해당 창에서 열립니다.
    if (tab.windowId) {
      chrome.sidePanel.open({ windowId: tab.windowId });
    }
  });
});
